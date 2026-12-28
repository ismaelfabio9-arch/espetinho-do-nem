import { relatorioPorFuncionario, horarioDaMesa, SEM_NOME } from "./porFuncionario";

const venda = (o) => ({ origem: "mesa", mesa: 1, total: 100, formaPagamento: "Dinheiro", ...o });
const de = (nome) => (lista) => lista.find((p) => p.nome === nome);

test("atendeu e recebeu podem ser pessoas diferentes", () => {
  const r = relatorioPorFuncionario([venda({ atendentes: ["João"], fechadaPorNome: "Maria", total: 100 })]);
  expect(de("João")(r).mesas).toHaveLength(1);
  expect(de("João")(r).recebido).toBe(0);
  expect(de("Maria")(r).recebido).toBe(100);
  expect(de("Maria")(r).contas).toBe(1);
});

test("dois na mesma mesa: conta para os dois e marca como dividida", () => {
  const r = relatorioPorFuncionario([venda({ atendentes: ["João", "Ana"], fechadaPorNome: "Ana" })]);
  expect(de("João")(r).divididas).toBe(1);
  expect(de("Ana")(r).divididas).toBe(1);
  expect(de("João")(r).mesas[0].com).toEqual(["Ana"]);
  // o dinheiro é de quem fechou, não dos dois
  expect(de("João")(r).recebido).toBe(0);
  expect(de("Ana")(r).recebido).toBe(100);
});

test("separa por forma de pagamento", () => {
  const r = relatorioPorFuncionario([
    venda({ fechadaPorNome: "Ana", formaPagamento: "Pix", total: 60 }),
    venda({ fechadaPorNome: "Ana", formaPagamento: "Dinheiro", total: 40 }),
    venda({ fechadaPorNome: "Ana", pagamentos: [{ forma: "Crédito", valor: 30 }, { forma: "Dinheiro", valor: 20 }] }),
  ]);
  expect(de("Ana")(r).formas).toEqual({ Pix: 60, Dinheiro: 60, "Crédito": 30 });
  expect(de("Ana")(r).recebido).toBe(150);
  expect(de("Ana")(r).contas).toBe(3);
});

test("venda sem nome aparece como 'sem nome' e nunca some", () => {
  const r = relatorioPorFuncionario([venda({ total: 80 })]);
  expect(de(SEM_NOME)(r).recebido).toBe(80);
});

test("'sem nome' fica por último, mesmo recebendo mais", () => {
  const r = relatorioPorFuncionario([venda({ total: 500 }), venda({ fechadaPorNome: "Ana", total: 10 })]);
  expect(r[r.length - 1].nome).toBe(SEM_NOME);
  expect(r[0].nome).toBe("Ana");
});

test("a soma do relatório bate com a soma das vendas", () => {
  const vendas = [
    venda({ atendentes: ["João"], fechadaPorNome: "João", total: 100 }),
    venda({ atendentes: ["Ana"], fechadaPorNome: "Maria", total: 55.5 }),
    venda({ total: 20 }),
  ];
  const r = relatorioPorFuncionario(vendas);
  const soma = r.reduce((s, p) => s + p.recebido, 0);
  expect(Math.round(soma * 100) / 100).toBe(175.5);
});

test("horário sai como de → até, e aguenta faltar um lado", () => {
  const m = { abertaEm: "2026-12-27T17:20:00", fechadaEm: "2026-12-27T18:05:00" };
  expect(horarioDaMesa(m)).toBe("17:20 → 18:05");
  expect(horarioDaMesa({ fechadaEm: m.fechadaEm })).toBe("18:05");
  expect(horarioDaMesa({})).toBe("");
});

test("lista vazia devolve lista vazia", () => {
  expect(relatorioPorFuncionario(null)).toEqual([]);
});

describe("itens de cada mesa", () => {
  const { itensDaMesa, textoDosItens, relatorioPorFuncionario } = require("./porFuncionario");

  test("junta item repetido pelo nome", () => {
    expect(itensDaMesa({ itens: [{ nome: "Feijoada", qtd: 1 }, { nome: "Feijoada", qtd: 1 }] })).toEqual([{ nome: "Feijoada", qtd: 2 }]);
  });

  test("item sem quantidade conta como um", () => {
    expect(itensDaMesa({ itens: [{ nome: "Água" }] })).toEqual([{ nome: "Água", qtd: 1 }]);
  });

  test("usa o nome base quando o prato foi montado", () => {
    expect(itensDaMesa({ itens: [{ nomeBase: "Feijoada", nome: "Feijoada (sem couve)", qtd: 1 }] })).toEqual([{ nome: "Feijoada", qtd: 1 }]);
  });

  test("a linha pronta", () => {
    expect(textoDosItens({ itens: [{ nome: "Feijoada", qtd: 2 }, { nome: "Batata Frita", qtd: 1 }] })).toBe("2× Feijoada, 1× Batata Frita");
  });

  test("venda sem itens não quebra nem inventa", () => {
    expect(textoDosItens({})).toBe("");
    expect(textoDosItens({ itens: [{ nome: "   " }] })).toBe("");
  });

  test("os itens entram em cada mesa do relatório", () => {
    const r = relatorioPorFuncionario([
      { atendentes: ["Carol"], fechadaPorNome: "Carol", total: 30, titulo: "Mesa 6", itens: [{ nome: "Feijoada", qtd: 1 }] },
    ]);
    expect(r[0].mesas[0].itens).toBe("1× Feijoada");
  });
});

describe("taxa de serviço de cada garçom", () => {
  const { relatorioPorFuncionario, servicoDaVenda } = require("./porFuncionario");
  const venda = { atendentes: ["Carol", "Bn"], fechadaPorNome: "Rafaela", taxaServico: 10, total: 110 };

  test("dividir reparte entre quem atendeu", () => {
    expect(servicoDaVenda(venda, "dividir")).toEqual({ Carol: 5, Bn: 5 });
  });

  test("dividindo centavo quebrado, a soma continua batendo com a taxa cobrada", () => {
    const f = servicoDaVenda({ atendentes: ["A", "B", "C"], taxaServico: 10 }, "dividir");
    expect(Object.values(f).reduce((s, v) => s + v, 0)).toBeCloseTo(10, 2);
    expect(f).toEqual({ A: 3.34, B: 3.33, C: 3.33 });
  });

  test("quem fechou leva tudo", () => {
    expect(servicoDaVenda(venda, "fechou")).toEqual({ Rafaela: 10 });
  });

  test("quem abriu leva tudo: é o primeiro de quem atendeu", () => {
    expect(servicoDaVenda(venda, "abriu")).toEqual({ Carol: 10 });
  });

  test("mesa sem taxa não gera nada para ninguém", () => {
    expect(servicoDaVenda({ atendentes: ["Carol"], taxaServico: 0 }, "dividir")).toEqual({});
  });

  test("sem nome de ninguém, não inventa dono para o dinheiro", () => {
    expect(servicoDaVenda({ taxaServico: 10 }, "dividir")).toEqual({});
  });

  test("dividir cai em quem fechou quando ninguém foi carimbado como atendente", () => {
    expect(servicoDaVenda({ fechadaPorNome: "Rafaela", taxaServico: 10 }, "dividir")).toEqual({ Rafaela: 10 });
  });

  test("o relatório mostra a taxa de cada um", () => {
    const r = relatorioPorFuncionario([venda], "dividir");
    const achar = (n) => r.find((p) => p.nome === n);
    expect(achar("Carol").servico).toBe(5);
    expect(achar("Bn").servico).toBe(5);
    expect(achar("Rafaela").servico).toBe(0);
  });
});

describe("separar pelo aparelho quando ninguém digitou nome", () => {
  const { relatorioPorFuncionario, SEM_NOME, servicoDaVenda } = require("./porFuncionario");
  const aparelhos = { "c1@x": "Aparelho da equipe", "nb@x": "Notebook do caixa" };
  const quem = (c) => aparelhos[c] || "";
  const venda = (conta, total) => ({
    atendentesAparelhos: [conta],
    fechadaPor: conta,
    total,
    pagamentos: [{ forma: "Pix", valor: total }],
  });

  test("dois aparelhos sem nome viram dois blocos, não um monte só", () => {
    const r = relatorioPorFuncionario([venda("c1@x", 100), venda("nb@x", 300)], "dividir", quem);
    expect(r.map((p) => p.nome)).toEqual(["Notebook do caixa", "Aparelho da equipe"]);
    expect(r[0].recebido).toBe(300);
  });

  test("o bloco do aparelho fica marcado como aparelho, não como pessoa", () => {
    expect(relatorioPorFuncionario([venda("c1@x", 100)], "dividir", quem)[0].aparelho).toBe(true);
  });

  test("o nome digitado vence o do aparelho", () => {
    const v = { ...venda("c1@x", 100), atendentes: ["Carol"], fechadaPorNome: "Carol" };
    const r = relatorioPorFuncionario([v], "dividir", quem);
    expect(r.map((p) => p.nome)).toEqual(["Carol"]);
    expect(r[0].aparelho).toBe(false);
  });

  test("aparelho que ninguém sabe o nome ainda cai em sem nome", () => {
    expect(relatorioPorFuncionario([venda("zz@x", 50)], "dividir", quem)[0].nome).toBe(SEM_NOME);
  });

  test("sem resolvedor, continua como era antes", () => {
    expect(relatorioPorFuncionario([venda("c1@x", 50)])[0].nome).toBe(SEM_NOME);
  });

  test("a taxa de serviço também fica com o aparelho", () => {
    const v = { atendentesAparelhos: ["c1@x"], fechadaPor: "c1@x", taxaServico: 10 };
    expect(servicoDaVenda(v, "dividir", quem)).toEqual({ "Aparelho da equipe": 10 });
  });
});

describe("id solto de aparelho não é nome de gente", () => {
  const { relatorioPorFuncionario, SEM_NOME, servicoDaVenda } = require("./porFuncionario");
  const quem = (c) => (c === "nb@x" ? "Notebook do caixa" : c);
  // "k3j9fma2" é o id que o celular sorteia para si: serve para o aviso de pronto voltar ao
  // aparelho certo, e não identifica ninguém.
  const solta = { atendentesAparelhos: ["k3j9fma2"], fechadaPor: "k3j9fma2", total: 50, pagamentos: [{ forma: "Pix", valor: 50 }] };

  test("não vira o nome de um bloco do relatório", () => {
    const r = relatorioPorFuncionario([solta], "dividir", quem);
    expect(r.map((p) => p.nome)).toEqual([SEM_NOME]);
  });

  test("nem dono da taxa de serviço", () => {
    expect(servicoDaVenda({ ...solta, taxaServico: 10 }, "dividir", quem)).toEqual({});
  });

  test("conta de verdade continua virando nome", () => {
    const r = relatorioPorFuncionario([{ ...solta, atendentesAparelhos: ["nb@x"], fechadaPor: "nb@x" }], "dividir", quem);
    expect(r.map((p) => p.nome)).toEqual(["Notebook do caixa"]);
  });
});
