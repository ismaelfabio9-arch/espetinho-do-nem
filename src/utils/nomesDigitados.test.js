import { nomesPorConta } from "./nomesDigitados";

const l = (por, porNome, em) => ({ por, porNome, em });

test("liga a conta ao nome digitado", () => {
  expect(nomesPorConta([l("c1@acesso.iftechpe.com.br", "João", "2026-12-27T10:00")]))
    .toEqual({ "c1@acesso.iftechpe.com.br": "João" });
});

test("vale o nome mais recente da conta", () => {
  const m = nomesPorConta([
    l("c1@x", "Joao", "2026-12-27T10:00"),
    l("c1@x", "João da Silva", "2026-12-27T18:00"),
  ]);
  expect(m["c1@x"]).toBe("João da Silva");
});

test("fora de ordem não atrapalha", () => {
  const m = nomesPorConta([l("c1@x", "novo", "2026-12-27T18:00"), l("c1@x", "velho", "2026-12-27T09:00")]);
  expect(m["c1@x"]).toBe("novo");
});

test("linha sem nome não apaga o nome que já se sabia", () => {
  const m = nomesPorConta([l("c1@x", "João", "2026-12-27T10:00"), l("c1@x", "", "2026-12-27T20:00")]);
  expect(m["c1@x"]).toBe("João");
});

test("conta em maiúscula cai na mesma chave", () => {
  const m = nomesPorConta([l("C1@X", "João", "2026-12-27T10:00")]);
  expect(m["c1@x"]).toBe("João");
});

test("lista vazia não quebra", () => {
  expect(nomesPorConta(null)).toEqual({});
});

describe("último uso", () => {
  const { ultimoUsoPorConta } = require("./nomesDigitados");
  test("guarda a hora mais recente de cada conta", () => {
    const u = ultimoUsoPorConta([
      { por: "c1@x", em: "2026-12-27T10:00" },
      { por: "c1@x", em: "2026-12-27T19:00" },
      { por: "c2@x", em: "2026-12-26T12:00" },
    ]);
    expect(u["c1@x"]).toBe("2026-12-27T19:00");
    expect(u["c2@x"]).toBe("2026-12-26T12:00");
  });
  test("conta que nunca mexeu em nada não aparece", () => {
    expect(ultimoUsoPorConta([{ por: "c1@x" }])).toEqual({});
  });
});
