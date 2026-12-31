import { procurarInsumos } from "./insumos";

test("ingrediente COM categoria Bebidas aparece ao procurar bebidas", () => {
  const lista = [
    { id: "1", nome: "Coca-Cola lata", categoria: "Bebidas" },
    { id: "2", nome: "Guaraná lata", categoria: "Bebidas" },
    { id: "3", nome: "Pão brioche", categoria: "Pães" },
  ];
  expect(procurarInsumos(lista, "bebidas").map((i) => i.nome)).toEqual(["Coca-Cola lata", "Guaraná lata"]);
  expect(procurarInsumos(lista, "Bebidas").length).toBe(2);
  expect(procurarInsumos(lista, "BEBIDA").length).toBe(2);
});

test("ingrediente SEM categoria não aparece ao procurar bebidas", () => {
  const lista = [
    { id: "1", nome: "Coca-Cola lata" },
    { id: "2", nome: "Guaraná lata", categoria: "" },
  ];
  expect(procurarInsumos(lista, "bebidas")).toEqual([]);
});
