// A quantidade digitada no cadastro do produto.

import { quantidadeInicial } from "./estoqueProduto";

test("campo em branco não liga o controle de quantidade", () => {
  expect(quantidadeInicial("")).toBe(null);
  expect(quantidadeInicial("   ")).toBe(null);
  expect(quantidadeInicial(undefined)).toBe(null);
  expect(quantidadeInicial(null)).toBe(null);
});

test("zero escrito é diferente de campo em branco", () => {
  expect(quantidadeInicial("0")).toBe(0);
});

test("só inteiro não negativo", () => {
  expect(quantidadeInicial("20")).toBe(20);
  expect(quantidadeInicial("3,7")).toBe(3);
  expect(quantidadeInicial("3.7")).toBe(3);
  expect(quantidadeInicial("-2")).toBe(0);
  expect(quantidadeInicial("abc")).toBe(0);
  expect(quantidadeInicial(12)).toBe(12);
});
