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
