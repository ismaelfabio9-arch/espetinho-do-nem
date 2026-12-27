import { combina, semAcento, textoBuscavel } from "./buscaRegistro";

const quemFez = (r) => r.porNome || "";
const linha = { acao: "Tirou da comanda", texto: "−1× Feijoada", motivo: "Lançado errado", mesa: 6, porNome: "Carol" };

test("procurar pelo nome da pessoa encontra a linha", () => {
  expect(combina(linha, "Carol", quemFez)).toBe(true);
  expect(combina(linha, "carol", quemFez)).toBe(true);
});

test("o nome de outra pessoa não traz essa linha", () => {
  expect(combina(linha, "Rafaela", quemFez)).toBe(false);
});

test("procurar sem acento encontra o que tem acento", () => {
  expect(combina(linha, "feijoada", quemFez)).toBe(true);
  expect(combina(linha, "lancado", quemFez)).toBe(true);
});

test("procurar pela mesa continua funcionando", () => {
  expect(combina(linha, "mesa 6", quemFez)).toBe(true);
});

test("busca vazia traz tudo", () => {
  expect(combina(linha, "   ", quemFez)).toBe(true);
});

test("linha sem nome não quebra a busca", () => {
  expect(() => textoBuscavel({ acao: "Sangria" }, quemFez)).not.toThrow();
  expect(combina({ acao: "Sangria" }, "sangria", quemFez)).toBe(true);
});

test("semAcento tira acento e baixa a caixa", () => {
  expect(semAcento("Ação É Ótimo")).toBe("acao e otimo");
});
