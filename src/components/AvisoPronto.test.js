// "O prato está pronto" só chega em quem lançou o pedido.
//
// Esta é a regra que a loja pediu: cada um cuida das mesas que atendeu, então o garçom da Mesa 3
// não pode ser apitado pela Mesa 10. Se isto quebrar, a loja inteira apita junto e ninguém olha
// mais para o aviso.

import "@testing-library/jest-dom";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";

jest.mock("../firebase", () => ({ db: {} }));
jest.mock("../loja", () => ({ L: () => ["lojas", "teste"], MULTI: false, getLoja: () => "teste" }));

const mockTocou = [];
jest.mock("../utils/sons", () => ({
  liberarSomNoPrimeiroToque: jest.fn(),
  meuAparelho: () => "aparelho-do-joao",
  sonsLigados: () => true,
  tocarSom: (s) => mockTocou.push(s),
}));

// O ouvinte do banco: o teste empurra os avisos na mão, como o Firestore faria.
let mandar = null;
jest.mock("../firestore", () => ({
  collection: () => ({}),
  onSnapshot: (_ref, ok) => {
    // Primeira carga, vazia: o componente ignora o que já estava lá.
    ok({ docChanges: () => [] });
    mandar = (avisos) => ok({ docChanges: () => avisos.map((n, i) => ({ type: "added", doc: { id: "n" + i, data: () => n } })) });
    return () => {};
  },
}));

import AvisoPronto from "./AvisoPronto";

const agora = () => new Date().toISOString();
const pronto = (extra) => ({ tipo: "pronto", mensagem: "Mesa 3: o prato está pronto", horario: agora(), ...extra });

beforeEach(() => {
  mockTocou.length = 0;
  mandar = null;
});

const montar = () => render(<AvisoPronto />, { wrapper: MemoryRouter });
/** Empurra avisos como o banco faria. Dentro de act: é mudança de estado do React. */
const chegar = (avisos) => act(() => mandar(avisos));

describe("aviso de prato pronto", () => {
  test("chega em quem lançou o pedido", () => {
    montar();
    chegar([pronto({ paras: ["aparelho-do-joao"] })]);
    expect(screen.getByText("Mesa 3: o prato está pronto")).toBeInTheDocument();
    expect(mockTocou).toEqual(["garcom"]);
  });

  test("NÃO chega em quem não lançou", () => {
    montar();
    chegar([pronto({ paras: ["aparelho-da-maria"] })]);
    expect(screen.queryByText(/prato está pronto/)).not.toBeInTheDocument();
    expect(mockTocou).toEqual([]);
  });

  test("dois garçons na mesma mesa: quem está na lista recebe", () => {
    montar();
    chegar([pronto({ paras: ["aparelho-da-maria", "aparelho-do-joao"] })]);
    expect(screen.getByText("Mesa 3: o prato está pronto")).toBeInTheDocument();
  });

  test("pedido sem dono (cliente no QR, ou lançado antes desta versão): avisa todo mundo", () => {
    montar();
    chegar([pronto({ paras: [] })]);
    expect(screen.getByText("Mesa 3: o prato está pronto")).toBeInTheDocument();
  });

  test("aviso velho (o celular ficou sem internet) não apita", () => {
    montar();
    chegar([pronto({ paras: ["aparelho-do-joao"], horario: new Date(Date.now() - 5 * 60000).toISOString() })]);
    expect(screen.queryByText(/prato está pronto/)).not.toBeInTheDocument();
    expect(mockTocou).toEqual([]);
  });

  test("outro tipo de aviso não vira faixa de prato pronto", () => {
    montar();
    chegar([{ tipo: "pedido", mensagem: "Novo pedido na Mesa 5", horario: agora() }]);
    expect(screen.queryByText("Novo pedido na Mesa 5")).not.toBeInTheDocument();
    expect(mockTocou).toEqual([]);
  });

  test("o garçom toca na faixa e ela sai", async () => {
    montar();
    chegar([pronto({ paras: ["aparelho-do-joao"] })]);
    await userEvent.click(screen.getByText("Mesa 3: o prato está pronto"));
    expect(screen.queryByText(/prato está pronto/)).not.toBeInTheDocument();
  });

  test("duas mesas prontas juntas: as duas aparecem", () => {
    montar();
    chegar([
      pronto({ paras: ["aparelho-do-joao"], mensagem: "Mesa 3: o prato está pronto" }),
      pronto({ paras: ["aparelho-do-joao"], mensagem: "Mesa 7: o prato está pronto" }),
    ]);
    expect(screen.getByText("Mesa 3: o prato está pronto")).toBeInTheDocument();
    expect(screen.getByText("Mesa 7: o prato está pronto")).toBeInTheDocument();
  });
});
