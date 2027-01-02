import { ordenarGruposPorCategoria } from "./categorias";

// A dona arrasta as categorias na tela da mesa. O que ela arrastou é o que o garçom e o cliente veem,
// a qualquer hora do dia: a categoria que está dentro do horário dela não pula mais para a frente.
test("a ordem arrastada manda, mesmo na hora do almoço", () => {
  const categorias = [
    { nome: "Bebidas", ordem: 0 },
    { nome: "Almoço", ordem: 1, horario: { de: "00:00", ate: "23:59" } },
    { nome: "Sobremesas", ordem: 2 },
  ];
  const grupos = [{ categoria: "Sobremesas" }, { categoria: "Almoço" }, { categoria: "Bebidas" }];
  expect(ordenarGruposPorCategoria(grupos, categorias).map((g) => g.categoria)).toEqual(["Bebidas", "Almoço", "Sobremesas"]);
});

test("categoria sem ordem fica no fim, em ordem alfabética", () => {
  const categorias = [{ nome: "Bebidas", ordem: 0 }];
  const grupos = [{ categoria: "Zimbro" }, { categoria: "Açaí" }, { categoria: "Bebidas" }];
  expect(ordenarGruposPorCategoria(grupos, categorias).map((g) => g.categoria)).toEqual(["Bebidas", "Açaí", "Zimbro"]);
});

test("dentro da categoria, o produto segue a ordem dele", () => {
  const grupos = [{ categoria: "Bebidas", itens: [{ nome: "Suco", ordem: 1 }, { nome: "Água", ordem: 0 }] }];
  const [g] = ordenarGruposPorCategoria(grupos, [{ nome: "Bebidas", ordem: 0 }]);
  expect(g.itens.map((i) => i.nome)).toEqual(["Água", "Suco"]);
});
