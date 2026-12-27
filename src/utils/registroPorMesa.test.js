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

describe("hora e ordem", () => {
  const { horaDe, porMesa } = require("./registroPorMesa");

  test("converte a hora do mundo para a hora do relógio da pessoa", () => {
    const em = "2026-12-27T23:22:00.000Z";
    expect(horaDe(em)).toBe(new Date(em).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }));
  });

  test("em Pernambuco, 23:22 do mundo é 20:22 do relógio", () => {
    expect(horaDe("2026-12-27T23:22:00.000Z", "America/Recife")).toBe("20:22");
  });

  test("era isso que o corte do texto errava: ele mostrava 23:22", () => {
    expect(String("2026-12-27T23:22:00.000Z").slice(11, 16)).toBe("23:22");
  });

  test("data estragada não quebra a tela", () => {
    expect(horaDe("nada")).toBe("");
    expect(horaDe(undefined)).toBe("");
  });

  test("dentro da mesa, a história vem do começo para o fim", () => {
    const g = porMesa([
      { mesa: 9, em: "2026-12-27T20:07", acao: "Encerrou a mesa" },
      { mesa: 9, em: "2026-12-27T17:34", acao: "Abriu a mesa" },
    ]);
    expect(g[0].linhas.map((l) => l.acao)).toEqual(["Abriu a mesa", "Encerrou a mesa"]);
  });

  test("a mesa mexida por último continua em cima", () => {
    const g = porMesa([
      { mesa: 9, em: "2026-12-27T17:00", acao: "a" },
      { mesa: 6, em: "2026-12-27T20:00", acao: "b" },
    ]);
    expect(g.map((x) => x.mesa)).toEqual(["6", "9"]);
  });
});
