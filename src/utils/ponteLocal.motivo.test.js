// A ponte nova diz se a impressora pode imprimir agora. Dois cuidados que estes testes prendem:
// 1) ponte VELHA (sem os campos novos) não pode acusar problema nenhum - ninguém na loja
//    conseguiria conferir um defeito que o programa dela nem sabe medir;
// 2) ponte nova com impressora com defeito tem que chegar com o motivo em português na tela.

jest.mock("./impressoraBt", () => ({ escposDaImagem: () => new Uint8Array() }));
jest.mock("../loja", () => ({ L: () => [], getLoja: () => "loja-teste" }));

function responder(corpo) {
  global.fetch = jest.fn(async () => ({ ok: true, json: async () => corpo }));
}

async function status() {
  jest.resetModules();
  const { ponteStatus } = require("./ponteLocal"); // módulo novo: o cache de 30s não atrapalha
  return ponteStatus();
}

beforeEach(() => {
  localStorage.clear();
});

test("ponte velha: sem os campos novos, nenhuma impressora é acusada", async () => {
  responder({ ok: true, cozinha: true, balcao: true, separadas: true });
  const s = await status();
  expect(s.cozinha).toBe(true);
  expect(s.balcao).toBe(true);
  expect(s.cozinhaMotivo).toBe("");
  expect(s.balcaoMotivo).toBe("");
});

test("ponte nova: impressora da cozinha desligada chega com o motivo", async () => {
  responder({
    ok: true, cozinha: true, balcao: true, separadas: true,
    cozinhaOk: false, cozinhaMotivo: "A impressora está desligada ou desconectada",
    balcaoOk: true, balcaoMotivo: "",
  });
  const s = await status();
  expect(s.cozinhaMotivo).toBe("A impressora está desligada ou desconectada");
  expect(s.balcaoMotivo).toBe("");
});

test("impressora não escolhida não vira defeito", async () => {
  responder({ ok: true, cozinha: true, balcao: false, separadas: false, cozinhaOk: true, balcaoOk: false });
  const s = await status();
  expect(s.balcaoMotivo).toBe("");
});

test("ponte diz que não dá para imprimir mas esquece o motivo: ainda assim avisa", async () => {
  responder({ ok: true, cozinha: true, balcao: false, separadas: false, cozinhaOk: false });
  const s = await status();
  expect(s.cozinhaMotivo).toBe("A impressora não está pronta");
});
