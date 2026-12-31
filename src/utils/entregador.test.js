import { nomeLimpo, porEntregador, saldoDe, textoSaldo } from "./entregador";

const movs = [
  { nome: "Railson", tipo: "entrega", valor: 8 },
  { nome: "Railson", tipo: "entrega", valor: 8 },
  { nome: "Railson", tipo: "entrega", valor: 8 },
  { nome: "Railson", tipo: "consumo", valor: 32 },
  { nome: "Railson", tipo: "entrega", valor: 32 },
  { nome: "Railson", tipo: "pagamento", valor: 40 },
];

test("o saldo é o que a loja ainda deve", () => {
  // 8+8+8+32 de entrega = 56; menos 32 que ele comeu e 40 que ela pagou = -16
  expect(saldoDe(movs)).toBe(-16);
  expect(saldoDe([{ tipo: "entrega", valor: 8 }, { tipo: "entrega", valor: 8 }])).toBe(16);
  expect(saldoDe([])).toBe(0);
  expect(saldoDe(null)).toBe(0);
});

test("valor negativo ou estragado não inverte o lançamento", () => {
  expect(saldoDe([{ tipo: "entrega", valor: -8 }])).toBe(8);
  expect(saldoDe([{ tipo: "consumo", valor: "abc" }])).toBe(0);
  expect(saldoDe([{ tipo: "inventado", valor: 50 }])).toBe(0);
});

test("centavos não viram dízima", () => {
  expect(saldoDe([{ tipo: "entrega", valor: 0.1 }, { tipo: "entrega", valor: 0.2 }])).toBe(0.3);
});

test("uma linha por pessoa, quem a loja deve mais primeiro", () => {
  const lista = porEntregador([
    { nome: "Railson", tipo: "entrega", valor: 10 },
    { nome: " railson ", tipo: "entrega", valor: 5 },
    { nome: "Jô", tipo: "entrega", valor: 50 },
    { tipo: "entrega", valor: 1 },
  ]);
  expect(lista.map((x) => x.nome)).toEqual(["Jô", "Railson", "Sem nome"]);
  // "Railson" e " railson " são a mesma pessoa: 10 + 5
  expect(lista[1].saldo).toBe(15);
});

test("maiúscula e acento não partem a conta da pessoa em duas", () => {
  const lista = porEntregador([
    { nome: "Jô", tipo: "entrega", valor: 10 },
    { nome: "JO", tipo: "entrega", valor: 10 },
    { nome: "jô", tipo: "consumo", valor: 5 },
  ]);
  expect(lista).toHaveLength(1);
  expect(lista[0].nome).toBe("Jô");
  expect(lista[0].saldo).toBe(15);
});

test("o texto do saldo fala como a dona", () => {
  expect(textoSaldo("Railson", 24)).toEqual({ titulo: "Você deve a Railson", valor: "R$ 24,00", tom: "deve" });
  expect(textoSaldo("Railson", -16).titulo).toBe("Railson deve a você");
  expect(textoSaldo("Railson", 0).valor).toBe("R$ 0,00");
});

test("nome limpo", () => {
  expect(nomeLimpo("  Jo   da   Moto ")).toBe("Jo da Moto");
  expect(nomeLimpo(null)).toBe("");
  expect(nomeLimpo("x".repeat(60))).toHaveLength(40);
});
