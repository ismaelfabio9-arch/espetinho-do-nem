import { quemFezLinha, resolvedor } from "./quem";

const loja = { acessosPorLink: { c123_acesso_iftechpe_com_br: { email: "c123@acesso.iftechpe.com.br", nome: "Bruma Leve · aparelho 3" } } };
const quem = resolvedor(loja, {});

test("o nome digitado vence o nome do aparelho", () => {
  expect(quemFezLinha({ por: "c123@acesso.iftechpe.com.br", porNome: "João" }, quem)).toBe("João");
});

test("linha antiga, sem o carimbo, cai no nome do aparelho", () => {
  expect(quemFezLinha({ por: "c123@acesso.iftechpe.com.br" }, quem)).toBe("Bruma Leve · aparelho 3");
});

test("nome em branco não vence: seria pior que o do aparelho", () => {
  expect(quemFezLinha({ por: "c123@acesso.iftechpe.com.br", porNome: "   " }, quem)).toBe("Bruma Leve · aparelho 3");
});

test("aparelho desconhecido pelo link continua 'Celular sem nome'", () => {
  expect(quemFezLinha({ por: "c999@acesso.iftechpe.com.br" }, quem)).toBe("Celular sem nome");
});

test("sem linha nenhuma não quebra", () => {
  expect(quemFezLinha(null, quem)).toBe("sem nome");
});

describe("nome guardado na loja", () => {
  const { resolvedor } = require("./quem");
  const loja = { acessosPorLink: { c1_acesso_iftechpe_com_br: { email: "c1@acesso.iftechpe.com.br", nome: "Funcionarios · aparelho 3" } } };
  const conta = "c1@acesso.iftechpe.com.br";

  test("o nome digitado pela pessoa vence o nome do link", () => {
    const quem = resolvedor(loja, { c1_acesso_iftechpe_com_br: { nomeDigitado: "Carol" } });
    expect(quem(conta)).toBe("Carol");
  });

  test("o nome que o dono deu vence o digitado: quem manda na loja é ele", () => {
    const quem = resolvedor(loja, { c1_acesso_iftechpe_com_br: { nome: "Caixa", nomeDigitado: "Carol" } });
    expect(quem(conta)).toBe("Caixa");
  });

  test("sem nenhum dos dois, continua o nome do link", () => {
    expect(resolvedor(loja, {})(conta)).toBe("Funcionarios · aparelho 3");
  });
});

describe("nome de quem usa o aparelho", () => {
  const { nomeDeQuemUsa } = require("./quem");
  const link = "Funcionarios · aparelho 3";

  test("o nome do link preenchido sozinho não vira nome de pessoa", () => {
    expect(nomeDeQuemUsa({ nome: link, nomeDoLink: link, nomeDigitado: "Carol" })).toBe("Carol");
  });

  test("sem nome digitado, não inventa: devolve vazio e a tela mostra o aparelho", () => {
    expect(nomeDeQuemUsa({ nome: link, nomeDoLink: link })).toBe("");
  });

  test("nome diferente do link é escolha do dono e vence", () => {
    expect(nomeDeQuemUsa({ nome: "Caixa", nomeDoLink: link, nomeDigitado: "Carol" })).toBe("Caixa");
  });

  test("sem nada guardado, usa o que achou no registro", () => {
    expect(nomeDeQuemUsa({ nome: link, nomeDoLink: link, doRegistro: "Rafaela" })).toBe("Rafaela");
  });

  test("o digitado vence o do registro, que é mais velho", () => {
    expect(nomeDeQuemUsa({ nomeDigitado: "Carol", doRegistro: "Carolzinha" })).toBe("Carol");
  });
});
