import { nomesDaLoja } from "./nomesDaLoja";

describe("nomes para escolher num aparelho de vários", () => {
  test("junta o nome que cada aparelho contou e o do registro, sem repetir", () => {
    const r = nomesDaLoja({
      aparelhos: { a_1: { email: "a@x", nomeDigitado: "Carol" }, b_1: { email: "b@x", nomeDigitado: "Bn" } },
      doRegistro: { "a@x": "Carol", "c@x": "Rafaela" },
    });
    expect(r).toEqual(["Bn", "Carol", "Rafaela"]);
  });

  test("nome de aparelho não entra: não é gente", () => {
    const r = nomesDaLoja({ aparelhos: { a_1: { email: "a@x", nomeDigitado: "Aparelho da equipe" } } });
    expect(r).toEqual([]);
  });

  test("o nome do link vale quando ninguém digitou nada", () => {
    const r = nomesDaLoja({
      aparelhos: { a_1: { email: "a@x" } },
      loja: { acessosPorLink: { a_1: { nome: "Micaela" } } },
    });
    expect(r).toEqual(["Micaela"]);
  });

  test("em ordem, com acento no lugar certo", () => {
    const r = nomesDaLoja({ doRegistro: { "a@x": "Ângela", "b@x": "Bn", "c@x": "Adriana" } });
    expect(r).toEqual(["Adriana", "Ângela", "Bn"]);
  });

  test("sem nada, devolve lista vazia em vez de quebrar", () => {
    expect(nomesDaLoja()).toEqual([]);
  });
});
