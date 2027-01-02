import { definirLarguraDesteComputador, larguraDesteComputador } from "./ponteLocal";

// Quem está com a impressora no cabo é quem sabe a largura dela. Declarada aqui, ela vale para tudo
// que sai por este computador — inclusive o pedido que veio do celular com a largura da loja.
beforeEach(() => localStorage.clear());

test("sem declarar, não opina: quem manda continua sendo a loja", () => {
  expect(larguraDesteComputador()).toBe("");
});

test("declarada, fica guardada neste computador", () => {
  definirLarguraDesteComputador("80mm");
  expect(larguraDesteComputador()).toBe("80mm");
});

test("desmarcar devolve a decisão para a loja", () => {
  definirLarguraDesteComputador("80mm");
  definirLarguraDesteComputador("");
  expect(larguraDesteComputador()).toBe("");
});

test("valor estranho não passa: vale a loja, não um palpite", () => {
  localStorage.setItem("iftech_largura_impressora", "110mm");
  expect(larguraDesteComputador()).toBe("");
});
