import { descreverVenda, podeCorrigir, correcaoDeForma } from "./vendaSemForma";

const venda = { id: "v1", mesa: 6, total: 41.9, finalizadoEm: "2026-12-27T23:22:00.000Z" };

describe("venda sem forma de pagamento", () => {
  test("a linha diz a mesa e a hora, para a pessoa reconhecer", () => {
    expect(descreverVenda(venda)).toMatch(/^Mesa 6 · \d{2}:\d{2}$/);
  });

  test("pedido sem mesa não vira 'Mesa undefined'", () => {
    expect(descreverVenda({ total: 10 })).toBe("Pedido");
  });

  test("título próprio vence o número da mesa", () => {
    expect(descreverVenda({ titulo: "Balcão · João", mesa: 3 })).toMatch(/^Balcão · João/);
  });

  test("venda que já entrou num dia encerrado não se conserta por aqui", () => {
    expect(podeCorrigir({ mesa: 6 })).toBe(false);
    expect(correcaoDeForma({ mesa: 6 }, "Pix")).toBe(null);
  });

  test("a correção grava a forma e deixa rastro no registro", () => {
    const c = correcaoDeForma(venda, "Pix");
    expect(c.id).toBe("v1");
    expect(c.dados.formaPagamento).toBe("Pix");
    expect(c.registro.area).toBe("dinheiro");
    expect(c.registro.valor).toBe(41.9);
    expect(c.registro.mesa).toBe(6);
    expect(c.registro.texto).toContain("Pix");
  });

  test("sem forma escolhida não grava nada", () => {
    expect(correcaoDeForma(venda, "  ")).toBe(null);
  });
});

describe("quem abriu e quem fechou", () => {
  const { abriuEFechou } = require("./vendaSemForma");
  const quem = (c) => (c === "nb@x" ? "Notebook do caixa" : "");

  test("mostra os dois quando existem", () => {
    expect(abriuEFechou({ abertaPorNome: "Carol", fechadaPorNome: "Bn" })).toBe("Abriu: Carol · Fechou: Bn");
  });

  test("sem nome digitado, resolve pela conta", () => {
    expect(abriuEFechou({ fechadaPor: "nb@x" }, quem)).toBe("Fechou: Notebook do caixa");
  });

  test("id solto do aparelho não vira nome", () => {
    expect(abriuEFechou({ fechadaPor: "k3j9fma2" }, quem)).toBe("");
  });

  test("sem saber de ninguém, não inventa linha vazia", () => {
    expect(abriuEFechou({})).toBe("");
  });

  test("só quem abriu também serve", () => {
    expect(abriuEFechou({ abertaPorNome: "Carol" })).toBe("Abriu: Carol");
  });
});
