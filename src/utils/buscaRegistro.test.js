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

describe("por que essa linha apareceu", () => {
  const { trechosQueCombinam } = require("./buscaRegistro");
  const encerrou = {
    acao: "Encerrou a mesa",
    texto: "Mesa 9: R$ 40,90 · Pix",
    detalhes: ["1× Feijoada · R$ 30,00", "1× Coca-Cola Retornável 1L · R$ 10,90"],
  };

  test("mostra o item escondido que combinou", () => {
    expect(trechosQueCombinam(encerrou, "feijoada")).toEqual(["1× Feijoada · R$ 30,00"]);
  });

  test("quando dá para ver na própria linha, não repete nada", () => {
    expect(trechosQueCombinam({ acao: "Tirou da comanda", texto: "−1× Feijoada", detalhes: ["1× Feijoada"] }, "feijoada")).toEqual([]);
  });

  test("sem busca, não mostra trecho nenhum", () => {
    expect(trechosQueCombinam(encerrou, "")).toEqual([]);
  });

  test("linha sem detalhes não quebra", () => {
    expect(trechosQueCombinam({ acao: "Sangria" }, "feijoada")).toEqual([]);
  });
});
