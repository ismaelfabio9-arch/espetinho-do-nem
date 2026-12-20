// Trava da comanda da cozinha: impede que uma mudança feita para uma loja mude o
// comportamento das outras sem ninguém escolher na tela.
//
// Em 16/12 o padrão `modoComanda: "perguntar"` entrou em CONFIG_IMPRESSORA_PADRAO. Como esse
// objeto é espalhado POR CIMA do que está gravado na loja, o padrão tapou o campo em branco das
// lojas antigas e toda loja que imprimia sozinha voltou a pedir confirmação a cada pedido.
// Este teste quebra de novo se alguém repetir isso.

jest.mock("../firebase", () => ({ db: {} }));
jest.mock("../firestore", () => ({ doc: () => ({}), onSnapshot: () => () => {} }));

import { CONFIG_IMPRESSORA_PADRAO, modoDaComanda } from "./useConfigImpressora";

// É assim que o sistema monta a configuração da loja (useConfigImpressora e a tela de
// Configurações fazem exatamente isto): o padrão entra por cima do que veio do Firestore.
const comoOSistemaLe = (gravadoNaLoja) => ({ ...CONFIG_IMPRESSORA_PADRAO, ...gravadoNaLoja });

describe("comanda da cozinha", () => {
  test("o padrão não pode trazer modoComanda, senão tapa o campo em branco da loja", () => {
    expect(Object.prototype.hasOwnProperty.call(CONFIG_IMPRESSORA_PADRAO, "modoComanda")).toBe(false);
  });

  test.each([
    ["loja que imprimia sozinha (chave antiga ligada)", { autoImprimirPedido: true }, "sozinho"],
    ["loja que perguntava (chave desligada, nunca respondeu)", { autoImprimirPedido: false }, "perguntar"],
    ["loja muda (chave desligada e já respondeu)", { autoImprimirPedido: false, impressaoRespondida: true }, "nao"],
    ["dono escolheu Imprimir sozinho", { modoComanda: "sozinho" }, "sozinho"],
    ["escolha da tela manda na chave antiga", { modoComanda: "perguntar", autoImprimirPedido: true }, "perguntar"],
    ["dono escolheu Não imprimir", { modoComanda: "nao", autoImprimirPedido: true }, "nao"],
    ["loja sem documento de impressora", {}, "perguntar"],
  ])("%s -> %s", (_nome, gravadoNaLoja, esperado) => {
    expect(modoDaComanda(comoOSistemaLe(gravadoNaLoja))).toBe(esperado);
  });

  test("valor estranho gravado não derruba a loja", () => {
    expect(modoDaComanda(comoOSistemaLe({ modoComanda: "qualquer", autoImprimirPedido: true }))).toBe("sozinho");
    expect(modoDaComanda(undefined)).toBe("perguntar");
  });
});
