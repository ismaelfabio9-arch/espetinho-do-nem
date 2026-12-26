// Tela de Cozinha: as regras que não podem quebrar sem alguém perceber.
//
// A tela é o único jeito de a cozinha saber o que fazer numa loja sem impressora lá dentro. Se ela
// esconder um prato, a comida não sai; se mostrar bebida, vira lixo na primeira noite cheia; se
// mostrar preço, a cozinha vê dinheiro que não deveria ver. Cada teste aqui é um desses casos.

jest.mock("../../firebase", () => ({ db: {} }));
jest.mock("../../loja", () => ({ L: () => ["lojas", "teste"], MULTI: false, getLoja: () => "teste" }));
jest.mock("../../utils/registro", () => ({ registrar: jest.fn() }));
jest.mock("../../utils/sons", () => ({
  liberarSomNoPrimeiroToque: jest.fn(),
  ligarSons: jest.fn(),
  sonsLigados: () => true,
  tocarSom: jest.fn(),
}));

// Cada coleção/documento devolve o que o teste pôs em DADOS, na hora em que a tela escuta.
const DADOS = { pedidos: [], mesas: [], produtos: [], cozinha: null };
const gravados = [];

jest.mock("../../firestore", () => ({
  collection: (_db, ...p) => ({ tipo: "col", nome: p[p.length - 1] }),
  doc: (_db, ...p) => ({ tipo: "doc", nome: p[p.length - 1], id: p[p.length - 1] }),
  onSnapshot: (ref, ok) => {
    if (ref.tipo === "col") ok({ docs: (DADOS[ref.nome] || []).map((d) => ({ id: d.id, data: () => d })) });
    else ok({ data: () => DADOS.cozinha });
    return () => {};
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
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import Cozinha from "./Cozinha";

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

  test("mesa que só pediu bebida não vira cartão nenhum", () => {
    DADOS.pedidos = [pedidoMesa("a", 9, [{ id: "p-cerveja", nome: "Heineken", qtd: 2, preco: 12 }])];
    montar();
    expect(screen.queryByText("Mesa 9")).not.toBeInTheDocument();
    expect(screen.getByText(/Nada para fazer agora/)).toBeInTheDocument();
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
