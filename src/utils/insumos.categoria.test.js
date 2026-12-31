// Agrupar a lista de ingredientes por categoria sem mudar a tela de quem nunca usou categoria.

import { daFicha, mostrarQtd, porCategoria, procurarInsumos, temCampo, temCategoria, unidadeDe } from "./insumos";

const i = (nome, categoria) => ({ id: nome, nome, ...(categoria === undefined ? {} : { categoria }) });

test("loja que nunca pôs categoria: um grupo só, na mesma ordem de sempre", () => {
  const lista = [i("Arroz"), i("Carne"), i("Pão", "")];
  expect(temCategoria(lista)).toBe(false);
  expect(porCategoria(lista)).toEqual([["", lista]]);
});

test("agrupa por categoria, em ordem alfabética", () => {
  const g = porCategoria([i("Pão brioche", "Pães"), i("Bacon", "Carnes"), i("Hambúrguer", "Carnes")]);
  expect(g.map(([c]) => c)).toEqual(["Carnes", "Pães"]);
  expect(g[0][1].map((x) => x.nome)).toEqual(["Bacon", "Hambúrguer"]);
});

test("sem categoria vai por último, não primeiro", () => {
  const g = porCategoria([i("Papel toalha"), i("Bacon", "Carnes"), i("Óleo", "  ")]);
  expect(g.map(([c]) => c)).toEqual(["Carnes", ""]);
  expect(g[1][1].map((x) => x.nome)).toEqual(["Papel toalha", "Óleo"]);
});

test("espaço a mais não cria um grupo parecido com o outro", () => {
  const g = porCategoria([i("Bacon", "Carnes"), i("Frango", " Carnes ")]);
  expect(g.length).toBe(1);
  expect(g[0][1].length).toBe(2);
});

test("lista vazia não quebra", () => {
  expect(porCategoria([])).toEqual([["", []]]);
  expect(temCategoria(undefined)).toBe(false);
});

test("separa por fabricante quando pedido", () => {
  const lista = [
    { id: "a", nome: "Picolé morango", categoria: "Sorvetes", fabricante: "Milet" },
    { id: "b", nome: "Picolé coco", categoria: "Sorvetes", fabricante: "Dea Gusta" },
    { id: "c", nome: "Pão brioche", categoria: "Pães" },
  ];
  expect(porCategoria(lista, "categoria").map(([c]) => c)).toEqual(["Pães", "Sorvetes"]);
  const porFab = porCategoria(lista, "fabricante");
  expect(porFab.map(([c]) => c)).toEqual(["Dea Gusta", "Milet", ""]);
  expect(porFab[2][1].map((x) => x.nome)).toEqual(["Pão brioche"]);
});

test("ninguém com fabricante: um grupo só, sem botão de trocar", () => {
  const lista = [{ id: "a", nome: "Bacon", categoria: "Carnes" }];
  expect(temCampo(lista, "fabricante")).toBe(false);
  expect(porCategoria(lista, "fabricante")).toEqual([["", lista]]);
});

test("procurar acha sem acento, por categoria e por fabricante", () => {
  const lista = [
    { id: "a", nome: "Café em pó", categoria: "Bebidas" },
    { id: "b", nome: "Picolé Morangoso", categoria: "Sorvetes", fabricante: "Milet" },
    { id: "c", nome: "Pão brioche", categoria: "Pães" },
  ];
  expect(procurarInsumos(lista, "cafe").map((i) => i.id)).toEqual(["a"]);
  expect(procurarInsumos(lista, "CAFÉ").map((i) => i.id)).toEqual(["a"]);
  expect(procurarInsumos(lista, "milet").map((i) => i.id)).toEqual(["b"]);
  expect(procurarInsumos(lista, "sorvete").map((i) => i.id)).toEqual(["b"]);
  expect(procurarInsumos(lista, "morango milet").map((i) => i.id)).toEqual(["b"]);
  expect(procurarInsumos(lista, "xyz")).toEqual([]);
});

test("busca vazia ou só espaço devolve a lista inteira", () => {
  const lista = [{ id: "a", nome: "Bacon" }];
  expect(procurarInsumos(lista, "")).toEqual(lista);
  expect(procurarInsumos(lista, "   ")).toEqual(lista);
  expect(procurarInsumos(undefined, "bacon")).toEqual([]);
});

// Caixa de picolé: 1 unidade comprada tem 20 unidades usadas.
test("conteudo em und: a caixa vira o picolé na ficha", () => {
  const caixa = { unidade: "un", conteudo: 20, conteudoSub: "und" };
  const u = unidadeDe(caixa);
  expect(u.sub).toBe("und");
  expect(u.fator).toBe(20);
  // 1 picolé na ficha = 1/20 de caixa
  expect(daFicha("1", caixa)).toBeCloseTo(0.05, 5);
  expect(daFicha("20", caixa)).toBeCloseTo(1, 5);
  // menos de uma caixa aparece em und, e nao em "un" como a caixa
  expect(mostrarQtd(0.05, caixa)).toBe("1 und");
  expect(mostrarQtd(1.5, caixa)).toBe("1,5 un");
});

test("ml e g continuam como eram", () => {
  expect(unidadeDe({ unidade: "un", conteudo: 900, conteudoSub: "ml" }).sub).toBe("ml");
  expect(unidadeDe({ unidade: "un", conteudo: 1000, conteudoSub: "g" }).sub).toBe("g");
  expect(unidadeDe({ unidade: "un", conteudo: 900 }).sub).toBe("ml");
  expect(unidadeDe({ unidade: "un" }).sub).toBe("un");
});
