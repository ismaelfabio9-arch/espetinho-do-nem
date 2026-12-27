import { textoDasMudancas, entrouPrato } from "./mudancasComanda";

test("diz o que entrou, somando os toques no mesmo prato", () => {
  expect(textoDasMudancas([{ nome: "Galinha Assada", qtd: 1 }, { nome: "Galinha Assada", qtd: 1 }])).toBe("+2 Galinha Assada");
});

test("junta pratos diferentes, o que entrou antes do que saiu", () => {
  const t = textoDasMudancas([{ nome: "Coca", qtd: -1 }, { nome: "Galinha", qtd: 2 }]);
  expect(t).toBe("+2 Galinha, −1 Coca");
});

test("pôs e tirou a mesma coisa: não avisa nada", () => {
  expect(textoDasMudancas([{ nome: "Coca", qtd: 1 }, { nome: "Coca", qtd: -1 }])).toBe("");
});

test("lista vazia ou lixo não quebra", () => {
  expect(textoDasMudancas([])).toBe("");
  expect(textoDasMudancas(null)).toBe("");
  expect(textoDasMudancas([{ nome: "", qtd: 3 }])).toBe("");
});

test("corta a lista longa para o aviso caber na tela", () => {
  const lista = ["A", "B", "C", "D", "E"].map((nome) => ({ nome, qtd: 1 }));
  expect(textoDasMudancas(lista)).toBe("+1 A, +1 B, +1 C e mais 2");
});

test("entrouPrato separa pedido novo de item retirado", () => {
  expect(entrouPrato([{ nome: "X", qtd: 1 }])).toBe(true);
  expect(entrouPrato([{ nome: "X", qtd: -1 }])).toBe(false);
  expect(entrouPrato([{ nome: "X", qtd: 2 }, { nome: "X", qtd: -2 }])).toBe(false);
});
