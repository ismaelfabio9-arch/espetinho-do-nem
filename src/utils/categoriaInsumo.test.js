// O chute da categoria pelo nome do ingrediente.

import { adivinharCategoria, CATEGORIAS_SUGERIDAS } from "./categoriaInsumo";

test("bebidas da Kit Burger", () => {
  expect(adivinharCategoria("Coca-Cola lata")).toBe("Bebidas");
  expect(adivinharCategoria("Guaraná lata")).toBe("Bebidas");
  expect(adivinharCategoria("Água mineral")).toBe("Bebidas");
  expect(adivinharCategoria("Água com gás")).toBe("Bebidas");
  expect(adivinharCategoria("Suco de morango")).toBe("Bebidas");
});

test("água sanitária é limpeza, não bebida", () => {
  expect(adivinharCategoria("Água sanitária")).toBe("Limpeza");
});

test("queijo e presunto são frios, não carne", () => {
  expect(adivinharCategoria("Queijo mussarela")).toBe("Frios e laticínios");
  expect(adivinharCategoria("Presunto")).toBe("Frios e laticínios");
  expect(adivinharCategoria("Bacon")).toBe("Carnes");
  expect(adivinharCategoria("Hambúrguer 180g")).toBe("Carnes");
});

test("copo de plástico é descartável", () => {
  expect(adivinharCategoria("Copo de plástico 300ml")).toBe("Descartáveis");
  expect(adivinharCategoria("Sacola")).toBe("Descartáveis");
  expect(adivinharCategoria("Papel toalha")).toBe("Descartáveis");
});

test("o resto do que a loja tem", () => {
  expect(adivinharCategoria("Pão brioche")).toBe("Pães e massas");
  expect(adivinharCategoria("Alface")).toBe("Hortifruti");
  expect(adivinharCategoria("Arroz")).toBe("Mercearia");
  expect(adivinharCategoria("Barbecue")).toBe("Mercearia");
});

test("sem palpite fica em branco, para a pessoa escolher", () => {
  expect(adivinharCategoria("Xyz 7")).toBe("");
  expect(adivinharCategoria("")).toBe("");
  expect(adivinharCategoria(null)).toBe("");
  expect(adivinharCategoria(undefined)).toBe("");
});

test("a lista de categorias não tem repetida", () => {
  expect(new Set(CATEGORIAS_SUGERIDAS).size).toBe(CATEGORIAS_SUGERIDAS.length);
});
