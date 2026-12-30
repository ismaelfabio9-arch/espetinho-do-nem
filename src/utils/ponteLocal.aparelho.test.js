// O carimbo da Ponte é por COMPUTADOR, não por e-mail.
//
// Antes era por e-mail, e aí dois computadores da mesma loja com o mesmo login escreviam no mesmo
// documento: o que não tinha a Ponte apagava o carimbo do que tinha, e a lista do Admin mostrava
// "Sem Ponte" numa loja com a Ponte instalada e imprimindo. Isto prende o conserto.

jest.mock("./impressoraBt", () => ({ escposDaImagem: () => new Uint8Array() }));
jest.mock("../loja", () => ({ L: () => ["mesasLojas", "loja-teste"], getLoja: () => "loja-teste" }));
jest.mock("./quem", () => ({ chaveEmail: (e) => String(e).replace(/[.@]/g, "_") }));
jest.mock("./quemSou", () => ({ meuNome: () => "Carol" }));
jest.mock("../firebase", () => ({ db: {}, auth: { currentUser: { email: "equipe@loja.com" } } }));

const caminhos = [];
const apagados = [];
jest.mock("../firestore", () => ({
  doc: (_db, ...partes) => partes.join("/"),
  setDoc: async (caminho) => { caminhos.push(caminho); },
  deleteDoc: async (caminho) => { apagados.push(caminho); },
  serverTimestamp: () => "agora",
}));

function recomecar() {
  caminhos.length = 0;
  apagados.length = 0;
  localStorage.clear();
  jest.resetModules();
  return require("./ponteLocal");
}

test("o mesmo computador guarda a identidade e não sorteia outra a cada vez", () => {
  const m = recomecar();
  const um = m.idAparelho();
  expect(um).toBeTruthy();
  expect(m.idAparelho()).toBe(um);
  expect(localStorage.getItem("iftech_aparelho")).toBe(um);
});

test("o carimbo vai no nome do computador, não no e-mail", async () => {
  const m = recomecar();
  await m.registrarPonte({ cozinha: true, balcao: false, separadas: false });
  expect(caminhos).toHaveLength(1);
  expect(caminhos[0]).toBe("mesasLojas/loja-teste/ponte/" + m.idAparelho());
  expect(caminhos[0]).not.toContain("equipe_loja_com");
});

test("dois computadores com o MESMO login carimbam em documentos diferentes", async () => {
  const pc1 = recomecar();
  await pc1.registrarPonte({ cozinha: true, balcao: true, separadas: true });
  const doPc1 = caminhos[0];

  const pc2 = recomecar(); // outro computador: localStorage zerado, mesmo e-mail
  await pc2.registrarPonte(null); // este não tem a Ponte
  const doPc2 = caminhos[0];

  expect(doPc1).not.toBe(doPc2);
});

test("o carimbo velho guardado pelo e-mail é apagado uma vez só", async () => {
  const m = recomecar();
  await m.registrarPonte({ cozinha: true });
  expect(apagados).toEqual(["mesasLojas/loja-teste/ponte/equipe_loja_com"]);
  await m.registrarPonte(null); // muda de estado, então carimba de novo
  expect(apagados).toHaveLength(1); // e não tenta apagar outra vez
});
