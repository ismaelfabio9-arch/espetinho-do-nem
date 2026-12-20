// Prova a trava que impede a pergunta nova (ponteImprimirCanvas) de rodar em toda impressão, em
// toda loja. Loja que nunca viu a ponte paga essa pergunta só UMA vez por aba, não a cada comanda.

jest.mock("./impressoraBt", () => ({ btConectada: () => false, btNomeSalvo: () => false, escposDaImagem: () => new Uint8Array() }));
jest.mock("./texto", () => ({ formatarMoeda: (v) => String(v) }));
jest.mock("./montagem", () => ({ nomeMeioAMeio: (t) => t }));
jest.mock("./numeroPedido", () => ({ numeroDoPedido: async (n) => n }));
jest.mock("../loja", () => ({ L: () => [], MULTI: false, getLoja: () => "loja-teste" }));
jest.mock("../firebase", () => ({ db: {} }));
jest.mock("../firestore", () => ({ doc: () => ({}), setDoc: async () => {} }));

let mockChamadasPonte = 0;
jest.mock("./ponteLocal", () => {
  const real = jest.requireActual("./ponteLocal");
  return {
    ...real,
    ponteImprimirCanvas: async () => {
      mockChamadasPonte++;
      return false; // sem ponte aqui, como em toda loja que nunca instalou
    },
  };
});

const { imprimir } = require("./print");

// jsdom não desenha canvas de verdade: um contexto 2D mínimo basta para cupomEmCanvas() não
// quebrar (ela só mede e desenha texto preto no branco, nada daquilo importa para este teste).
function contexto2dFalso() {
  return {
    fillStyle: "", strokeStyle: "", font: "", textAlign: "", textBaseline: "",
    fillRect() {}, fillText() {}, strokeRect() {},
    measureText: () => ({ width: 10 }),
    getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(Math.max(1, w) * Math.max(1, h) * 4) }),
    putImageData() {},
  };
}

// window.open indisponível no jsdom por padrão: simula para não travar o resto do fluxo.
beforeEach(() => {
  mockChamadasPonte = 0;
  window.open = jest.fn(() => null); // sem janela: imprimir() resolve false e para por aqui, não importa para este teste
  HTMLCanvasElement.prototype.getContext = jest.fn(() => contexto2dFalso());
  // ehCelular() olha o userAgent: fixa um de computador, para não depender do padrão do jsdom.
  Object.defineProperty(window.navigator, "userAgent", {
    value: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    configurable: true,
  });
});

test("loja sem ponte: a pergunta nova roda só uma vez por aba, não em toda impressão", async () => {
  for (let i = 0; i < 5; i++) await imprimir("<p>cupom</p>", "58mm", { destino: "cozinha" });
  expect(mockChamadasPonte).toBe(1);
});

test("loja que já usa a ponte: continua perguntando em toda impressão, como sempre", async () => {
  localStorage.setItem("ponte_ja_vista_loja-teste", "1");
  for (let i = 0; i < 5; i++) await imprimir("<p>cupom</p>", "58mm", { destino: "cozinha" });
  expect(mockChamadasPonte).toBe(5);
});
