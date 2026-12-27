import { ehDeMesa, porMesa, quemMexeu } from "./registroPorMesa";

const l = (mesa, em, acao, porNome) => ({ mesa, em, acao, porNome });

test("linha sem mesa não entra", () => {
  expect(ehDeMesa({ acao: "Sangria" })).toBe(false);
  expect(ehDeMesa({ mesa: 6 })).toBe(true);
  expect(ehDeMesa({ mesa: "  " })).toBe(false);
});

test("junta as linhas de cada mesa", () => {
  const g = porMesa([l(6, "2026-12-27T20:22", "Tirou"), l(12, "2026-12-27T14:43", "Abriu"), l(6, "2026-12-27T19:00", "Abriu")]);
  expect(g.map((x) => x.mesa)).toEqual(["6", "12"]);
  expect(g[0].linhas).toHaveLength(2);
});

test("a mesa mexida por último vem primeiro", () => {
  const g = porMesa([l(12, "2026-12-27T14:43", "Abriu"), l(6, "2026-12-27T20:22", "Tirou")]);
  expect(g[0].mesa).toBe("6");
});

test("mesa 6 e mesa '6' são a mesma", () => {
  expect(porMesa([l(6, "2026-12-27T10:00", "a"), l("6", "2026-12-27T11:00", "b")])).toHaveLength(1);
});

test("sem linha de mesa nenhuma, lista vazia", () => {
  expect(porMesa([{ acao: "Sangria", em: "2026-12-27T10:00" }])).toEqual([]);
});

test("quem mexeu, sem repetir", () => {
  const g = porMesa([l(6, "2026-12-27T20:22", "Tirou", "Carol"), l(6, "2026-12-27T19:00", "Abriu", "Bn"), l(6, "2026-12-27T18:00", "Abriu", "Carol")]);
  expect(quemMexeu(g[0], (x) => x.porNome)).toEqual(["Carol", "Bn"]);
});

test("quem mexeu ignora linha sem nome", () => {
  const g = porMesa([l(6, "2026-12-27T20:22", "Tirou", ""), l(6, "2026-12-27T19:00", "Abriu", "Bn")]);
  expect(quemMexeu(g[0], (x) => x.porNome)).toEqual(["Bn"]);
});
