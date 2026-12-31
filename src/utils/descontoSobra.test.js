import { descontoComSobra } from "./descontoSobra";

test("sem desconto antes: abre com o que falta", () => {
  expect(descontoComSobra(null, 0, 22.7)).toEqual({ tipo: "valor", valor: "22,70", motivo: "", erro: "" });
});

test("já tinha desconto em valor: soma, não substitui", () => {
  const j = descontoComSobra({ tipo: "valor", valor: 10, motivo: "cliente antigo" }, 10, 22.7);
  expect(j.valor).toBe("32,70");
  expect(j.motivo).toBe("cliente antigo");
});

test("desconto em porcentagem vira o valor que ele valia, sem sumir", () => {
  // 10% de uma conta de 100 = R$ 10. Mais R$ 22,70 de sobra.
  expect(descontoComSobra({ tipo: "pct", valor: 10 }, 10, 22.7).valor).toBe("32,70");
});

test("centavos não se perdem", () => {
  expect(descontoComSobra(null, 0.1, 0.2).valor).toBe("0,30");
});

test("sobra zero não quebra", () => {
  expect(descontoComSobra(null, 0, 0).valor).toBe("0,00");
});
