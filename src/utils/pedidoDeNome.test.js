import { precisaPerguntarNome } from "./pedidoDeNome";

describe("quando abrir a caixinha do nome", () => {
  test("aparelho que nunca respondeu: pergunta", () => {
    expect(precisaPerguntarNome({ nome: "" })).toBe(true);
    expect(precisaPerguntarNome({ nome: "   " })).toBe(true);
  });

  test("quem já tem nome e ninguém pediu: não incomoda", () => {
    expect(precisaPerguntarNome({ nome: "Carol" })).toBe(false);
  });

  test("o dono pediu depois da resposta: pergunta de novo", () => {
    expect(precisaPerguntarNome({
      nome: "Carol",
      pedirNome: "2026-12-28T10:00:00.000Z",
      respondidoEm: "2026-12-27T10:00:00.000Z",
    })).toBe(true);
  });

  test("já respondeu depois do pedido: não pergunta de novo", () => {
    expect(precisaPerguntarNome({
      nome: "Carol",
      pedirNome: "2026-12-27T10:00:00.000Z",
      respondidoEm: "2026-12-28T10:00:00.000Z",
    })).toBe(false);
  });

  test("tem nome de antes deste controle e o dono pediu: pergunta", () => {
    expect(precisaPerguntarNome({ nome: "Carol", pedirNome: "2026-12-28T10:00:00.000Z" })).toBe(true);
  });

  test("data torta no pedido não faz a caixinha abrir sem parar", () => {
    expect(precisaPerguntarNome({ nome: "Carol", pedirNome: "qualquer coisa" })).toBe(false);
  });
});

test("o pedido vindo do banco é um carimbo, não um texto", () => {
  const carimbo = { toDate: () => new Date("2026-12-28T10:00:00.000Z") };
  expect(precisaPerguntarNome({ nome: "Carol", pedirNome: carimbo, respondidoEm: "2026-12-27T10:00:00.000Z" })).toBe(true);
  expect(precisaPerguntarNome({ nome: "Carol", pedirNome: carimbo, respondidoEm: "2026-12-29T10:00:00.000Z" })).toBe(false);
});

test("carimbo em segundos também serve", () => {
  const emSegundos = { seconds: Math.floor(Date.parse("2026-12-28T10:00:00.000Z") / 1000) };
  expect(precisaPerguntarNome({ nome: "Carol", pedirNome: emSegundos, respondidoEm: "2026-12-27T10:00:00.000Z" })).toBe(true);
});
