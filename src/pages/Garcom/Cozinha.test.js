// Tela de Cozinha: as regras que não podem quebrar sem alguém perceber.
//
// A tela é o único jeito de a cozinha saber o que fazer numa loja sem impressora lá dentro. Se ela
// esconder um prato, a comida não sai; se mostrar bebida, vira lixo na primeira noite cheia; se
// mostrar preço, a cozinha vê dinheiro que não deveria ver. Cada teste aqui é um desses casos.

jest.mock("../../firebase", () => ({ db: {} }));
jest.mock("../../loja", () => ({ L: () => ["lojas", "teste"], MULTI: false, getLoja: () => "teste" }));
jest.mock("../../utils/registro", () => ({ registrar: jest.fn() }));

// A senha da dona: controlada pelo teste. O componente de verdade carrega o login da loja inteiro,
// que não tem como subir aqui; o que importa é se a tela PEDE a senha na hora certa.
const mockSenha = { cfg: {}, liberado: null };
jest.mock("../../utils/senhaDona", () => ({
  useSenhaDona: () => mockSenha.cfg,
  useLiberado: () => mockSenha.liberado,
  bloquear: jest.fn(),
  liberar: jest.fn(),
  conferirSenha: jest.fn(),
  novaSenha: jest.fn(),
  salvarSenhas: jest.fn(),
}));
jest.mock("../../components/SenhaDona", () => ({
  TelaSenha: () => <p>pedindo a senha</p>,
}));
/** Sons que a tela tocou, na ordem. */
const tocados = [];
jest.mock("../../utils/sons", () => ({
  meuAparelho: () => "tablet-da-cozinha",
  liberarSomNoPrimeiroToque: jest.fn(),
  ligarSons: jest.fn(),
  sonsLigados: () => true,
  tocarSom: (nome) => tocados.push(nome),
}));

// Cada coleção/documento devolve o que o teste pôs em DADOS, na hora em que a tela escuta.
const DADOS = { pedidos: [], mesas: [], produtos: [], cozinha: null };
/** Quem está escutando agora. DADOS.avisar() manda tudo de novo, como o banco respondendo depois. */
const ouvintes = [];
DADOS.avisar = () => ouvintes.slice().forEach((f) => f());
const gravados = [];
/** Avisos que a tela mandou (notificacoes). */
const avisados = [];

jest.mock("../../firestore", () => ({
  serverTimestamp: () => "agora",
  addDoc: (ref, dados) => {
    if (ref.nome === "notificacoes") avisados.push(dados);
    return Promise.resolve({ id: "novo" });
  },
  collection: (_db, ...p) => ({ tipo: "col", nome: p[p.length - 1] }),
  doc: (_db, ...p) => ({ tipo: "doc", nome: p[p.length - 1], id: p[p.length - 1] }),
  onSnapshot: (ref, ok) => {
    const mandar = () => {
      if (ref.tipo === "col") ok({ docs: (DADOS[ref.nome] || []).map((d) => ({ id: d.id, data: () => d })) });
      else ok({ data: () => DADOS.cozinha });
    };
    ouvintes.push(mandar);
    mandar();
    return () => {
      const i = ouvintes.indexOf(mandar);
      if (i >= 0) ouvintes.splice(i, 1);
    };
  },
  setDoc: (...a) => {
    gravados.push(a);
    return Promise.resolve();
  },
  updateDoc: (ref, campos) => {
    gravados.push([ref.id, campos]);
    const p = DADOS.pedidos.find((x) => x.id === ref.id);
    if (p) Object.assign(p, campos);
    return Promise.resolve();
  },
}));

import "@testing-library/jest-dom";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import Cozinha from "./Cozinha";
import { salvarCategoriasDaTela } from "../../utils/telaCozinha";
import { ligarModoCozinha } from "../../utils/modoCozinha";

const montar = () => render(<Cozinha />, { wrapper: MemoryRouter });

const PRODUTOS = [
  { id: "p-file", categoria: "Pratos principais" },
  { id: "p-cerveja", categoria: "Cervejas" },
  { id: "p-batata", categoria: "Porções" },
];

const pedidoMesa = (id, mesa, itens, extra = {}) => ({
  id,
  tipo: "mesa",
  mesa,
  status: "aberto",
  salvoEm: new Date(Date.now() - (extra.minutos ?? 1) * 60000).toISOString(),
  itens,
  ...extra,
});

beforeEach(() => {
  DADOS.pedidos = [];
  DADOS.mesas = [];
  DADOS.produtos = PRODUTOS;
  DADOS.cozinha = null;
  gravados.length = 0;
  tocados.length = 0;
  ouvintes.length = 0;
  avisados.length = 0;
  ligarModoCozinha(false);
  mockSenha.cfg = {};
  mockSenha.liberado = null;
});

describe("abrir a tela e o que já saiu", () => {
  test("abrir a tela com a fila cheia não apita", async () => {
    // O banco responde depois da primeira pintura. Isto fazia a tela apitar toda vez que abria.
    DADOS.pedidos = [
      pedidoMesa("a", 7, [{ id: "p-file", nome: "Filé à Parmegiana", qtd: 1, preco: 33.9 }]),
      pedidoMesa("b", 9, [{ id: "p-file", nome: "Filé à Parmegiana", qtd: 2, preco: 33.9 }]),
    ];
    montar();
    await screen.findByText("Mesa 7");
    await act(async () => { DADOS.avisar(); });
    expect(tocados).toEqual([]);
  });

  test("pedido que chega depois de aberta apita uma vez", async () => {
    DADOS.pedidos = [pedidoMesa("a", 7, [{ id: "p-file", nome: "Filé à Parmegiana", qtd: 1, preco: 33.9 }])];
    montar();
    await screen.findByText("Mesa 7");
    DADOS.pedidos = [...DADOS.pedidos, pedidoMesa("b", 9, [{ id: "p-file", nome: "Filé à Parmegiana", qtd: 1, preco: 33.9 }])];
    await act(async () => { DADOS.avisar(); });
    await screen.findByText("Mesa 9");
    expect(tocados).toEqual(["mesa"]);
  });

  test("o que já saiu lista o pronto e devolve para a fila", async () => {
    DADOS.pedidos = [
      pedidoMesa("a", 7, [{ id: "p-file", nome: "Filé à Parmegiana", qtd: 1, preco: 33.9 }], { status: "Pronto" }),
    ];
    montar();
    expect(screen.getByText(/Tudo em dia/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Já saiu/ }));
    expect(screen.getByText("O que já saiu")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Voltar para a fila" }));
    expect(gravados.find((g) => g[0] === "a")[1].status).toBe("aberto");
  });
});

describe("o que a cozinha vê", () => {
  test("mostra o prato da mesa, com a quantidade", () => {
    DADOS.pedidos = [pedidoMesa("a", 7, [{ id: "p-file", nome: "Filé à Parmegiana", qtd: 2, preco: 33.9 }])];
    montar();
    expect(screen.getByText("Mesa 7")).toBeInTheDocument();
    expect(screen.getByText(/2x Filé à Parmegiana/)).toBeInTheDocument();
  });

  test("bebida não aparece: a cozinha não faz cerveja", () => {
    DADOS.pedidos = [
      pedidoMesa("a", 7, [
        { id: "p-file", nome: "Filé à Parmegiana", qtd: 1, preco: 33.9 },
        { id: "p-cerveja", nome: "Heineken", qtd: 3, preco: 12 },
      ]),
    ];
    montar();
    expect(screen.getByText(/Filé à Parmegiana/)).toBeInTheDocument();
    expect(screen.queryByText(/Heineken/)).not.toBeInTheDocument();
  });

  test("mesa que só pediu bebida não vira cartão, mas a tela avisa que escondeu", () => {
    DADOS.pedidos = [pedidoMesa("a", 9, [{ id: "p-cerveja", nome: "Heineken", qtd: 2, preco: 12 }])];
    montar();
    expect(screen.queryByText("Mesa 9")).not.toBeInTheDocument();
    // Antes dizia "Tudo em dia", igualzinho a um dia parado, e a comida não era feita.
    expect(screen.queryByText(/Tudo em dia/)).not.toBeInTheDocument();
    expect(screen.getByText(/1 pedido não aparece aqui/)).toBeInTheDocument();
    expect(screen.getByText(/Nada para fazer nesta praça/)).toBeInTheDocument();
  });

  test("o dono manda na lista: escolhendo só Porções, o prato some e a porção fica", () => {
    DADOS.cozinha = { categorias: ["Porções"] };
    DADOS.pedidos = [
      pedidoMesa("a", 7, [
        { id: "p-file", nome: "Filé à Parmegiana", qtd: 1, preco: 33.9 },
        { id: "p-batata", nome: "Batata frita", qtd: 1, preco: 20 },
      ]),
    ];
    montar();
    expect(screen.getByText(/Batata frita/)).toBeInTheDocument();
    expect(screen.queryByText(/Filé à Parmegiana/)).not.toBeInTheDocument();
  });

  test("item escrito na hora, fora do cardápio, aparece: esconder prato é pior que mostrar demais", () => {
    DADOS.pedidos = [pedidoMesa("a", 7, [{ nome: "Pedido da casa", qtd: 1, preco: 10 }])];
    montar();
    expect(screen.getByText(/Pedido da casa/)).toBeInTheDocument();
  });

  test("não mostra preço nenhum em lugar nenhum", () => {
    DADOS.pedidos = [pedidoMesa("a", 7, [{ id: "p-file", nome: "Filé à Parmegiana", qtd: 2, preco: 33.9 }])];
    const { container } = montar();
    expect(container.textContent).not.toMatch(/R\$|33,90|33\.90|67,80/);
  });

  test("pedido pronto e entregue saem da fila", () => {
    DADOS.pedidos = [
      pedidoMesa("a", 7, [{ id: "p-file", nome: "Filé", qtd: 1, preco: 1 }], { status: "Pronto" }),
      pedidoMesa("b", 8, [{ id: "p-file", nome: "Filé", qtd: 1, preco: 1 }], { status: "Entregue" }),
      pedidoMesa("c", 9, [{ id: "p-file", nome: "Filé", qtd: 1, preco: 1 }]),
    ];
    montar();
    expect(screen.getByText("Mesa 9")).toBeInTheDocument();
    expect(screen.queryByText("Mesa 7")).not.toBeInTheDocument();
    expect(screen.queryByText("Mesa 8")).not.toBeInTheDocument();
  });
});

describe("a fila quando enche", () => {
  const encher = (n) =>
    Array.from({ length: n }, (_, i) =>
      pedidoMesa(`p${i}`, i + 1, [{ id: "p-file", nome: "Filé", qtd: 1, preco: 1 }], { minutos: n - i })
    );

  test("mais velho primeiro", () => {
    DADOS.pedidos = [
      pedidoMesa("novo", 1, [{ id: "p-file", nome: "Filé", qtd: 1, preco: 1 }], { minutos: 2 }),
      pedidoMesa("velho", 2, [{ id: "p-file", nome: "Filé", qtd: 1, preco: 1 }], { minutos: 20 }),
    ];
    montar();
    const mesas = screen.getAllByText(/^Mesa \d+$/).map((e) => e.textContent);
    expect(mesas).toEqual(["Mesa 2", "Mesa 1"]);
  });

  test("passam de seis: os que sobram viram '+N esperando', ninguém precisa rolar", () => {
    DADOS.pedidos = encher(12);
    montar();
    expect(screen.getAllByRole("button", { name: "PRONTO" })).toHaveLength(6);
    expect(screen.getByText("+6")).toBeInTheDocument();
  });

  test("atrasado fica vermelho e o que está chegando lá fica amarelo", () => {
    DADOS.pedidos = [
      pedidoMesa("ok", 1, [{ id: "p-file", nome: "Filé", qtd: 1, preco: 1 }], { minutos: 2 }),
      pedidoMesa("quase", 2, [{ id: "p-file", nome: "Filé", qtd: 1, preco: 1 }], { minutos: 11 }),
      pedidoMesa("tarde", 3, [{ id: "p-file", nome: "Filé", qtd: 1, preco: 1 }], { minutos: 20 }),
    ];
    const { container } = montar();
    const classeDa = (mesa) => screen.getByText(mesa).closest("article").className;
    expect(classeDa("Mesa 1")).toContain("cozinha-ok");
    expect(classeDa("Mesa 2")).toContain("cozinha-atencao");
    expect(classeDa("Mesa 3")).toContain("cozinha-atraso");
    expect(container.querySelectorAll(".cozinha-atraso")).toHaveLength(1);
  });
});

describe("marcar pronto", () => {
  test("um toque põe a mesa inteira em Pronto, inclusive os lançamentos juntos", async () => {
    DADOS.pedidos = [
      pedidoMesa("a1", 7, [{ id: "p-file", nome: "Filé", qtd: 1, preco: 1 }], { minutos: 5 }),
      pedidoMesa("a2", 7, [{ id: "p-batata", nome: "Batata frita", qtd: 1, preco: 1 }], { minutos: 3 }),
    ];
    montar();
    await userEvent.click(screen.getByRole("button", { name: "PRONTO" }));
    await waitFor(() => expect(gravados).toEqual(expect.arrayContaining([["a1", { status: "Pronto" }], ["a2", { status: "Pronto" }]])));
  });

  test("dá para desfazer: volta ao passo em que estava", async () => {
    DADOS.pedidos = [pedidoMesa("a", 7, [{ id: "p-file", nome: "Filé", qtd: 1, preco: 1 }], { status: "Em preparo" })];
    montar();
    await userEvent.click(screen.getByRole("button", { name: "PRONTO" }));
    await userEvent.click(await screen.findByRole("button", { name: "Desfazer" }));
    await waitFor(() => expect(gravados).toEqual(expect.arrayContaining([["a", { status: "Em preparo" }]])));
  });
});

describe("observação e item acrescentado", () => {
  test("a observação sai em destaque, não misturada no meio dos detalhes", () => {
    DADOS.pedidos = [
      pedidoMesa("a", 7, [
        { id: "p-file", nome: "Filé", qtd: 1, preco: 1, montagem: { obs: "sem feijão", escolhas: {}, tirar: [], extras: [], outros: [] } },
      ]),
    ];
    const { container } = montar();
    const destaque = container.querySelector(".cozinha-obs");
    expect(destaque).not.toBeNull();
    expect(destaque.textContent).toMatch(/sem feijão/i);
  });

  test("item que entrou depois da cozinha começar vem marcado", () => {
    DADOS.pedidos = [
      pedidoMesa("a1", 7, [{ id: "p-file", nome: "Filé", qtd: 1, preco: 1 }], { status: "Em preparo", minutos: 9 }),
      pedidoMesa("a2", 7, [{ id: "p-batata", nome: "Batata frita", qtd: 1, preco: 1 }], { status: "aberto", minutos: 1 }),
    ];
    montar();
    const linha = screen.getByText(/Batata frita/).closest(".cozinha-item");
    expect(within(linha).getByText("ITEM NOVO")).toBeInTheDocument();
  });
});

describe("modo cozinha (este aparelho é só da cozinha)", () => {
  const umPedido = () => {
    DADOS.pedidos = [pedidoMesa("a", 7, [{ id: "p-file", nome: "Filé", qtd: 1, preco: 1 }])];
  };

  test("desligado: o botão Sair volta para o sistema", () => {
    umPedido();
    montar();
    expect(screen.getByRole("link", { name: "Sair" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /modo cozinha/i })).not.toBeInTheDocument();
  });

  test("ligado: não tem mais como sair para o sistema", () => {
    ligarModoCozinha(true);
    umPedido();
    montar();
    expect(screen.queryByRole("link", { name: "Sair" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sair do modo cozinha" })).toBeInTheDocument();
  });

  test("ligado e com senha criada: sair pede a senha da dona", async () => {
    ligarModoCozinha(true);
    mockSenha.cfg = { dona: { sal: "x", hash: "y" } };
    umPedido();
    montar();
    await userEvent.click(screen.getByRole("button", { name: "Sair do modo cozinha" }));
    expect(screen.getByText("pedindo a senha")).toBeInTheDocument();
  });

  test("ligado e com senha criada: mexer no que a cozinha faz também pede a senha", async () => {
    ligarModoCozinha(true);
    mockSenha.cfg = { dona: { sal: "x", hash: "y" } };
    umPedido();
    montar();
    await userEvent.click(screen.getByRole("button", { name: "Ajustes" }));
    expect(screen.getByText("pedindo a senha")).toBeInTheDocument();
    expect(screen.queryByText("O que a cozinha faz")).not.toBeInTheDocument();
  });

  test("ligado mas a loja nunca criou senha: não tranca o dono para fora", async () => {
    ligarModoCozinha(true);
    mockSenha.cfg = {};
    umPedido();
    montar();
    await userEvent.click(screen.getByRole("button", { name: "Ajustes" }));
    expect(screen.getByText("O que a cozinha faz")).toBeInTheDocument();
    expect(screen.queryByText("pedindo a senha")).not.toBeInTheDocument();
  });

  test("senha já liberada neste aparelho: não pede de novo", async () => {
    ligarModoCozinha(true);
    mockSenha.cfg = { dona: { sal: "x", hash: "y" } };
    mockSenha.liberado = { quem: "Dona", ate: Date.now() + 60000 };
    umPedido();
    montar();
    await userEvent.click(screen.getByRole("button", { name: "Ajustes" }));
    expect(screen.getByText("O que a cozinha faz")).toBeInTheDocument();
  });
});

describe("avisar quem lançou quando o prato fica pronto", () => {
  test("o aviso vai só para o aparelho que lançou a mesa", async () => {
    DADOS.pedidos = [pedidoMesa("a", 7, [{ id: "p-file", nome: "Filé", qtd: 1, preco: 1 }], { por: "cel-do-joao" })];
    montar();
    await userEvent.click(screen.getByRole("button", { name: "PRONTO" }));
    await waitFor(() => expect(avisados).toHaveLength(1));
    expect(avisados[0]).toMatchObject({ tipo: "pronto", som: "garcom", paras: ["cel-do-joao"] });
    expect(avisados[0].mensagem).toMatch(/Mesa 7/);
  });

  test("dois garçons lançaram na mesma mesa: os dois são avisados", async () => {
    DADOS.pedidos = [
      pedidoMesa("a1", 7, [{ id: "p-file", nome: "Filé", qtd: 1, preco: 1 }], { por: "cel-do-joao", minutos: 6 }),
      pedidoMesa("a2", 7, [{ id: "p-batata", nome: "Batata frita", qtd: 1, preco: 1 }], { por: "cel-da-maria", minutos: 3 }),
    ];
    montar();
    await userEvent.click(screen.getByRole("button", { name: "PRONTO" }));
    await waitFor(() => expect(avisados).toHaveLength(1));
    expect(avisados[0].paras.sort()).toEqual(["cel-da-maria", "cel-do-joao"]);
  });

  test("pedido sem dono (cliente no QR): vai sem destinatário, e aí todo mundo é avisado", async () => {
    DADOS.pedidos = [pedidoMesa("a", 7, [{ id: "p-file", nome: "Filé", qtd: 1, preco: 1 }])];
    montar();
    await userEvent.click(screen.getByRole("button", { name: "PRONTO" }));
    await waitFor(() => expect(avisados).toHaveLength(1));
    expect(avisados[0].paras).toEqual([]);
  });

  test("o aviso não vai antes de o pedido virar Pronto de verdade", async () => {
    DADOS.pedidos = [pedidoMesa("a", 7, [{ id: "p-file", nome: "Filé", qtd: 1, preco: 1 }], { por: "cel-do-joao" })];
    montar();
    expect(avisados).toHaveLength(0);
  });
});

describe("o nome de quem lançou, no cartão da cozinha", () => {
  test("mostra o nome junto da mesa", () => {
    DADOS.pedidos = [pedidoMesa("a", 7, [{ id: "p-file", nome: "Filé", qtd: 1, preco: 1 }], { por: "cel", porNome: "João" })];
    montar();
    expect(screen.getByText("João")).toBeInTheDocument();
  });

  test("dois garçons na mesma mesa: os dois nomes", () => {
    DADOS.pedidos = [
      pedidoMesa("a1", 7, [{ id: "p-file", nome: "Filé", qtd: 1, preco: 1 }], { porNome: "João", minutos: 6 }),
      pedidoMesa("a2", 7, [{ id: "p-batata", nome: "Batata frita", qtd: 1, preco: 1 }], { porNome: "Maria", minutos: 3 }),
    ];
    montar();
    expect(screen.getByText("João · Maria")).toBeInTheDocument();
  });

  test("o mesmo garçom lançando duas vezes não repete o nome", () => {
    DADOS.pedidos = [
      pedidoMesa("a1", 7, [{ id: "p-file", nome: "Filé", qtd: 1, preco: 1 }], { porNome: "João", minutos: 6 }),
      pedidoMesa("a2", 7, [{ id: "p-batata", nome: "Batata frita", qtd: 1, preco: 1 }], { porNome: "João", minutos: 3 }),
    ];
    montar();
    expect(screen.getByText("João")).toBeInTheDocument();
  });

  test("pedido antigo, sem nome: o cartão não mostra linha vazia", () => {
    DADOS.pedidos = [pedidoMesa("a", 7, [{ id: "p-file", nome: "Filé", qtd: 1, preco: 1 }])];
    const { container } = montar();
    expect(container.querySelector(".cozinha-quem")).toBeNull();
  });
});

describe("o garçom tira um item da mesa", () => {
  // Tirar um item não reescreve a mesa: entra um lançamento de "ajuste" com quantidade negativa.
  const ajuste = (id, mesa, itens) => ({
    id,
    tipo: "mesa",
    mesa,
    status: "aberto",
    ajuste: true,
    salvoEm: new Date(Date.now() - 60000).toISOString(),
    itens,
  });

  test("o prato cancelado sai da tela da cozinha", () => {
    DADOS.pedidos = [
      pedidoMesa("a", 4, [
        { id: "p-file", nome: "Filé", qtd: 1, preco: 10 },
        { id: "p-file", nome: "Macarronada", qtd: 1, preco: 10 },
      ]),
      ajuste("a-aj", 4, [{ id: "p-file", nome: "Macarronada", qtd: -1, preco: 10 }]),
    ];
    montar();
    expect(screen.getByText(/Filé/)).toBeInTheDocument();
    expect(screen.queryByText(/Macarronada/)).not.toBeInTheDocument();
  });

  test("tirou tudo: o cartão da mesa some", () => {
    DADOS.pedidos = [
      pedidoMesa("a", 4, [{ id: "p-file", nome: "Filé", qtd: 1, preco: 10 }]),
      ajuste("a-aj", 4, [{ id: "p-file", nome: "Filé", qtd: -1, preco: 10 }]),
    ];
    montar();
    expect(screen.queryByText("Mesa 4")).not.toBeInTheDocument();
  });

  test("tirou 1 de 3: ficam 2", () => {
    DADOS.pedidos = [
      pedidoMesa("a", 4, [{ id: "p-file", nome: "Filé", qtd: 3, preco: 10 }]),
      ajuste("a-aj", 4, [{ id: "p-file", nome: "Filé", qtd: -1, preco: 10 }]),
    ];
    montar();
    expect(screen.getByText("2x Filé")).toBeInTheDocument();
  });
});

describe("praça: cada tela mostra a sua", () => {
  // O cozinheiro da comida e o do bar, cada um no seu aparelho, sem senha e sem mexer na loja.
  beforeEach(() => salvarCategoriasDaTela(null));
  afterEach(() => salvarCategoriasDaTela(null));

  const mesaMista = () => [
    pedidoMesa("a", 2, [
      { id: "p-file", nome: "Filé", qtd: 1, preco: 10 },
      { id: "p-cerva", nome: "Cerveja", qtd: 2, preco: 8 },
    ]),
  ];

  test("sem escolher nada, vale o padrão da loja (bebida fora)", () => {
    DADOS.produtos = [
      { id: "p-file", categoria: "Pratos principais" },
      { id: "p-cerva", categoria: "Bebidas" },
    ];
    DADOS.pedidos = mesaMista();
    montar();
    expect(screen.getByText(/Filé/)).toBeInTheDocument();
    expect(screen.queryByText(/Cerveja/)).not.toBeInTheDocument();
  });

  test("tela do bar: mostra a bebida e esconde o prato", () => {
    salvarCategoriasDaTela(["Bebidas"]);
    DADOS.produtos = [
      { id: "p-file", categoria: "Pratos principais" },
      { id: "p-cerva", categoria: "Bebidas" },
    ];
    DADOS.pedidos = mesaMista();
    montar();
    expect(screen.getByText(/Cerveja/)).toBeInTheDocument();
    expect(screen.queryByText(/Filé/)).not.toBeInTheDocument();
  });

  test("tela da comida: mostra o prato e esconde a bebida", () => {
    salvarCategoriasDaTela(["Pratos principais"]);
    DADOS.produtos = [
      { id: "p-file", categoria: "Pratos principais" },
      { id: "p-cerva", categoria: "Bebidas" },
    ];
    DADOS.pedidos = mesaMista();
    montar();
    expect(screen.getByText(/Filé/)).toBeInTheDocument();
    expect(screen.queryByText(/Cerveja/)).not.toBeInTheDocument();
  });

  test("a praça não precisa de senha: o botão abre direto", async () => {
    mockSenha.cfg = { dona: "1234" };
    DADOS.pedidos = [];
    montar();
    await userEvent.click(screen.getByRole("button", { name: "Tela" }));
    expect(screen.getByText("O que esta tela mostra")).toBeInTheDocument();
    expect(screen.queryByText("Senha da dona")).not.toBeInTheDocument();
  });

  test("mesa que só tinha bebida não vira cartão na tela da comida", () => {
    salvarCategoriasDaTela(["Pratos principais"]);
    DADOS.produtos = [{ id: "p-cerva", categoria: "Bebidas" }];
    DADOS.pedidos = [pedidoMesa("a", 5, [{ id: "p-cerva", nome: "Cerveja", qtd: 2, preco: 8 }])];
    montar();
    expect(screen.queryByText("Mesa 5")).not.toBeInTheDocument();
  });
});

describe("pedido que o cliente faz sozinho", () => {
  // O servidor grava QR e cardápio na mesma coleção dos pedidos da equipe (worker/mesas.ts).
  const doQR = (mesa) => ({
    id: `m${mesa}-abc`, mesa, status: "aberto", tipo: "mesa", origem: "qrcode", lancamentos: 1,
    salvoEm: new Date(Date.now() - 120000).toISOString(),
    itens: [{ produtoId: "p-file", nome: "Galinha Assada", qtd: 2, quantidade: 2, preco: 30, cliente: "Cliente" }],
  });
  const doCardapio = (extra) => ({
    id: "ped-1", tipo: "entrega", modo: "entrega", numero: 41, titulo: "Pedido #41", cliente: "Ana",
    status: "aberto", origem: "online", salvoEm: new Date(Date.now() - 180000).toISOString(),
    itens: [{ produtoId: "p-file", nome: "Cupim Assado", qtd: 1, quantidade: 1, preco: 45 }],
    ...extra,
  });

  test("QR da mesa: cai na cozinha e diz de onde veio", () => {
    DADOS.pedidos = [doQR(3)];
    montar();
    expect(screen.getByText("Mesa 3")).toBeInTheDocument();
    expect(screen.getByText("2x Galinha Assada")).toBeInTheDocument();
    expect(screen.getByText("Pelo QR da mesa")).toBeInTheDocument();
  });

  test("cardápio online: cai na cozinha e diz de onde veio", () => {
    DADOS.pedidos = [doCardapio()];
    montar();
    expect(screen.getByText("1x Cupim Assado")).toBeInTheDocument();
    expect(screen.getByText("Pelo cardápio online")).toBeInTheDocument();
  });

  test("Pix do cardápio ainda não pago NÃO vai para a cozinha", () => {
    DADOS.pedidos = [doCardapio({ status: "aguardando_pagamento", pago: false, pagamentoOnline: true })];
    const { container } = montar();
    expect(container.querySelector(".cozinha-cartao")).toBeNull();
    expect(screen.queryByText(/Cupim Assado/)).not.toBeInTheDocument();
  });

  test("Pix pago entra na fila", () => {
    DADOS.pedidos = [doCardapio({ pago: true, pagamentoOnline: true })];
    montar();
    expect(screen.getByText("1x Cupim Assado")).toBeInTheDocument();
  });

  test("cliente pede pelo QR numa mesa que o garçom já abriu: um cartão só", () => {
    DADOS.pedidos = [
      pedidoMesa("a", 3, [{ id: "p-file", nome: "Filé", qtd: 1, preco: 10 }], { porNome: "João", minutos: 8 }),
      doQR(3),
    ];
    const { container } = montar();
    expect(container.querySelectorAll(".cozinha-cartao")).toHaveLength(1);
    expect(screen.getByText("2x Galinha Assada")).toBeInTheDocument();
    expect(screen.getByText("1x Filé")).toBeInTheDocument();
    // Tem garçom na mesa: o nome dele vale mais que "veio do QR".
    expect(screen.getByText("João")).toBeInTheDocument();
  });
});
