// Contar o estoque por sabor: quais grupos viram sabor e que id cada um ganha.

import { ehEmbalagem, grupoDeSabor, idEstoqueDoItem, idSabor, produtoEsgotado, produtoEsgotadoPorSabor, saborEsgotado, saboresDoProduto, vemParaOCliente } from "./montagem";

const prod = (escolhas) => ({ id: "suco", nome: "Suco 500ml", montagem: { escolhas } });

test("o grupo de escolha única com 2+ opções vira sabor", () => {
  const p = prod([{ nome: "Sabor", opcoes: ["Morango", "Caju"] }]);
  expect(grupoDeSabor(p).nome).toBe("Sabor");
  expect(saboresDoProduto(p).map((s) => s.nome)).toEqual(["Morango", "Caju"]);
});

test("grupo livre, de quantidade ou de vários não vira sabor", () => {
  expect(grupoDeSabor(prod([{ nome: "Adicionais", livre: true, opcoes: ["A", "B"] }]))).toBe(null);
  expect(grupoDeSabor(prod([{ nome: "Quantos", maxDe: "x", opcoes: ["A", "B"] }]))).toBe(null);
  expect(grupoDeSabor(prod([{ nome: "Até 2", max: 2, opcoes: ["A", "B"] }]))).toBe(null);
  expect(grupoDeSabor(prod([{ nome: "Só uma", opcoes: ["A"] }]))).toBe(null);
});

test("produto sem montagem não tem sabor", () => {
  expect(saboresDoProduto({ id: "x", nome: "Pão" })).toEqual([]);
  expect(saboresDoProduto(null)).toEqual([]);
  expect(grupoDeSabor(undefined)).toBe(null);
});

test("o id do sabor não muda com acento, espaço ou maiúscula", () => {
  expect(idSabor("suco", "Maracujá")).toBe("suco__maracuja");
  expect(idSabor("suco", "  MARACUJA ")).toBe("suco__maracuja");
  expect(idSabor("suco", "Coca-Cola lata")).toBe("suco__coca-cola-lata");
});

test("sabor repetido só entra uma vez", () => {
  const p = prod([{ nome: "Sabor", opcoes: ["Morango", "morango", "Caju", ""] }]);
  expect(saboresDoProduto(p).map((s) => s.nome)).toEqual(["Morango", "Caju"]);
});

const suco = { id: "suco", nome: "Suco", montagem: { escolhas: [{ nome: "Sabor", opcoes: ["Morango", "Caju"] }] } };

test("sabor sem linha no estoque continua à venda", () => {
  expect(saborEsgotado({}, "suco", "Morango")).toBe(false);
  expect(saborEsgotado({ suco__morango: { quantidade: 0 } }, "suco", "Morango")).toBe(false);
});

test("sabor controlado e zerado está esgotado", () => {
  const e = { suco__morango: { quantidade: 0, minimo: 0 } };
  expect(saborEsgotado(e, "suco", "Morango")).toBe(true);
  expect(saborEsgotado(e, "suco", "morango")).toBe(true);
  expect(saborEsgotado(e, "suco", "Caju")).toBe(false);
});

test("o produto só some quando todos os sabores são controlados e zeraram", () => {
  expect(produtoEsgotadoPorSabor({ suco__morango: { quantidade: 0, minimo: 0 } }, suco)).toBe(false);
  expect(produtoEsgotadoPorSabor({ suco__morango: { quantidade: 0, minimo: 0 }, suco__caju: { quantidade: 2, minimo: 0 } }, suco)).toBe(false);
  expect(produtoEsgotadoPorSabor({ suco__morango: { quantidade: 0, minimo: 0 }, suco__caju: { quantidade: 0, minimo: 0 } }, suco)).toBe(true);
  expect(produtoEsgotadoPorSabor({}, { id: "pao", nome: "Pão" })).toBe(false);
});

test("a venda baixa a linha do sabor escolhido", () => {
  const item = { produtoId: "suco", qtd: 1, montagem: { escolhas: { Sabor: "Maracujá" } } };
  expect(idEstoqueDoItem(item, suco, true)).toBe("suco__maracuja");
  expect(idEstoqueDoItem(item, suco, false)).toBe("suco");
  expect(idEstoqueDoItem({ produtoId: "suco" }, suco, true)).toBe("suco");
  expect(idEstoqueDoItem({ produtoId: "pao" }, { id: "pao" }, true)).toBe("pao");
  expect(idEstoqueDoItem({}, suco, true)).toBe("");
});

test("escolha em lista (meio a meio) baixa o primeiro sabor", () => {
  const item = { produtoId: "suco", montagem: { escolhas: { Sabor: ["Caju", "Morango"] } } };
  expect(idEstoqueDoItem(item, suco, true)).toBe("suco__caju");
});

// Esgotado: regra normal (só o que a loja controla) e a regra dura da Kit Burger.
test("sem mínimo, a regra normal deixa vender mesmo zerado", () => {
  const estoque = { p1: { quantidade: 0 } };
  expect(produtoEsgotado(estoque, { id: "p1" })).toBe(false);
  expect(produtoEsgotado(estoque, { id: "p1" }, { porQuantidade: true })).toBe(true);
});

test("com mínimo, zerou acabou nas duas regras", () => {
  const estoque = { p1: { quantidade: 0, minimo: 0 } };
  expect(produtoEsgotado(estoque, { id: "p1" })).toBe(true);
  expect(produtoEsgotado(estoque, { id: "p1" }, { porQuantidade: true })).toBe(true);
});

test("com quantidade continua à venda", () => {
  const estoque = { p1: { quantidade: 3 } };
  expect(produtoEsgotado(estoque, { id: "p1" }, { porQuantidade: true })).toBe(false);
  expect(produtoEsgotado({ p1: { quantidade: 3, minimo: 5 } }, { id: "p1" })).toBe(false);
});

test("produto sem estoque nenhum nunca esgota", () => {
  expect(produtoEsgotado({}, { id: "p1" }, { porQuantidade: true })).toBe(false);
  expect(produtoEsgotado(undefined, { id: "p1" }, { porQuantidade: true })).toBe(false);
  expect(produtoEsgotado({}, null, { porQuantidade: true })).toBe(false);
});

test("loja que vende com estoque zerado não esconde nada por contagem", () => {
  const comMinimo = { p1: { quantidade: 0, minimo: 2 } };
  const semMinimo = { p1: { quantidade: 0 } };
  // sem a chave, continua tudo como hoje
  expect(produtoEsgotado(comMinimo, { id: "p1" })).toBe(true);
  expect(produtoEsgotado(semMinimo, { id: "p1" }, { porQuantidade: true })).toBe(true);
  // com a chave, os dois seguem à venda
  expect(produtoEsgotado(comMinimo, { id: "p1" }, { venderZerado: true })).toBe(false);
  expect(produtoEsgotado(semMinimo, { id: "p1" }, { porQuantidade: true, venderZerado: true })).toBe(false);
  // e o sabor zerado também não tira o produto do ar
  const suco = { id: "suco", nome: "Suco", montagem: { escolhas: [{ nome: "Sabor", opcoes: ["Morango", "Cajá"] }] } };
  const zerados = { suco__morango: { quantidade: 0, minimo: 0 }, suco__caja: { quantidade: 0, minimo: 0 } };
  expect(produtoEsgotado(zerados, suco, { porSabor: true })).toBe(true);
  expect(produtoEsgotado(zerados, suco, { porSabor: true, venderZerado: true })).toBe(false);
});

test("embalagem e descartável não são oferecidos ao cliente", () => {
  const m = { vem: ["Arroz", "Feijão", "Embalagem marmita P", "Garfo descartável", "Garfo e faca descartáveis", "Copo descartável", "Bisteca suína"] };
  expect(vemParaOCliente(m)).toEqual(["Arroz", "Feijão", "Bisteca suína"]);
  expect(ehEmbalagem("Embalagem de lanche")).toBe(true);
  expect(ehEmbalagem("Colher descartável")).toBe(true);
  // comida com nome parecido continua aparecendo
  expect(ehEmbalagem("Farofa")).toBe(false);
  expect(ehEmbalagem("Salada crua (alface tomate e cebola)")).toBe(false);
});
