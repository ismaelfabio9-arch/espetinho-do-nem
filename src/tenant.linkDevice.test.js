// Prova que reabrir o MESMO link de entrada no mesmo celular (saiu e entrou de novo, link de vários
// aparelhos reaberto por engano, clicou de novo no link do WhatsApp) entra com a MESMA conta, em vez
// de pedir uma nova ao servidor e virar "mais um aparelho" toda vez.
jest.mock("./firebase", () => ({ auth: {}, db: {} }));
jest.mock("./firestore", () => ({
  collection: () => ({}),
  doc: () => ({}),
  onSnapshot: () => () => {},
  query: () => ({}),
  where: () => ({}),
}));
jest.mock("./utils/quem", () => ({ apresentarAparelho: async () => {} }));
jest.mock("./loja", () => ({ MULTI: true, setLoja: () => {} }));

const mockEmailsUsados = [];
jest.mock("firebase/auth", () => ({
  GoogleAuthProvider: { credential: () => ({}) },
  getRedirectResult: async () => null,
  onAuthStateChanged: () => () => {},
  signInWithCredential: async () => {},
  signInWithEmailAndPassword: async (auth, email) => {
    mockEmailsUsados.push(email);
    return { user: { email } };
  },
  signInWithPopup: async () => {},
  signInWithRedirect: async () => {},
  signOut: async () => {},
}));

let chamadasServidor = 0;
const { entrarComLink } = require("./tenant");

// O ambiente de teste reinstala o fetch nativo depois do topo do módulo: define o mock dentro de
// cada teste (não no topo do arquivo), senão ele é substituído de volta antes de rodar.
function mockarFetch() {
  Object.defineProperty(global, "fetch", {
    value: jest.fn(async () => {
      chamadasServidor++;
      return {
        ok: true,
        json: async () => ({ email: `c${chamadasServidor}fake@acesso.iftechpe.com.br`, senha: "senha-aleatoria", lojaId: "loja1" }),
      };
    }),
    writable: true,
    configurable: true,
  });
}

test("reabrir o mesmo link no mesmo celular nao cria outro acesso", async () => {
  mockarFetch();
  localStorage.clear();

  const r1 = await entrarComLink("TOKEN_DE_TESTE_1234567890123456789012");
  expect(chamadasServidor).toBe(1);
  expect(mockEmailsUsados.length).toBe(1);

  // Simula "saiu e entrou de novo": reabre o mesmo link no mesmo celular.
  const r2 = await entrarComLink("TOKEN_DE_TESTE_1234567890123456789012");
  expect(chamadasServidor).toBe(1); // não pediu outro acesso ao servidor
  expect(mockEmailsUsados.length).toBe(2); // mas entrou de novo
  expect(r2.email).toBe(r1.email); // com a MESMA conta (não virou outro "aparelho")
  expect(mockEmailsUsados[0]).toBe(mockEmailsUsados[1]);
});

test("um link diferente ainda pede um acesso novo ao servidor", async () => {
  mockarFetch();
  await entrarComLink("OUTRO_TOKEN_DE_TESTE_123456789012345678");
  expect(chamadasServidor).toBe(2);
});
