import { contagem } from "./LinhasTaxas";

test("singular e plural, porque 1 pagaram fica feio na tela da dona", () => {
  expect(contagem({ pagaram: 1, naoPagaram: 1 })).toBe("1 pagou · 1 tirou");
  expect(contagem({ pagaram: 3, naoPagaram: 2 })).toBe("3 pagaram · 2 tiraram");
});

test("some o que for zero", () => {
  expect(contagem({ pagaram: 4, naoPagaram: 0, semInfo: 0 })).toBe("4 pagaram");
  expect(contagem({ pagaram: 0, naoPagaram: 2 })).toBe("2 tiraram");
});

test("venda antiga aparece como sem informação", () => {
  expect(contagem({ pagaram: 1, semInfo: 2 })).toBe("1 pagou · 2 sem informação");
});

test("nada é string vazia, não quebra", () => {
  expect(contagem(null)).toBe("");
  expect(contagem({})).toBe("");
});

test("percentual sai com virgula e sem casa inutil", () => {
  const { pctTexto } = require("./LinhasTaxas");
  expect(pctTexto(10)).toBe("10");
  expect(pctTexto(12.5)).toBe("12,5");
});
