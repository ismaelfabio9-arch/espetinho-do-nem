// A faixa do WhatsApp não pode alarmar quem não precisa agir: loja conectada, queda passageira
// (o vigia religa sozinho) e erro da chamada têm que ficar quietos ou avisar sem botão.

import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import AvisoWhatsApp from "./AvisoWhatsApp";

let mockResposta = null;
jest.mock("../tenant", () => ({
  mesasApi: async () => {
    if (mockResposta instanceof Error) throw mockResposta;
    return mockResposta;
  },
}));
jest.mock("../recursos", () => ({ useRecurso: () => true }));

const mostrar = () => render(<MemoryRouter><AvisoWhatsApp /></MemoryRouter>);

test("loja conectada: nenhuma faixa", async () => {
  mockResposta = { ok: true, caiu: "nao" };
  const { container } = mostrar();
  await waitFor(() => expect(container.querySelector(".aviso-caixa")).toBeNull());
});

test("sessão derrubada: faixa vermelha com o caminho para reconectar", async () => {
  mockResposta = { ok: true, caiu: "derrubado", caiuEm: Date.now() - 2 * 3600 * 1000 };
  mostrar();
  await screen.findByText("O WhatsApp da loja desconectou");
  expect(screen.getByText(/Caiu há 2 horas/)).toBeTruthy();
  expect(screen.getByRole("link", { name: "Reconectar" }).getAttribute("href")).toBe("/config");
});

test("queda passageira: avisa sem botão, porque mexer na conexão agora derruba a sessão", async () => {
  mockResposta = { ok: true, caiu: "voltando", religadoEm: Date.now() - 6 * 60000 };
  mostrar();
  await screen.findByText("O WhatsApp está voltando sozinho");
  expect(screen.getByText(/há 6 minutos/)).toBeTruthy();
  expect(screen.queryByRole("link", { name: "Reconectar" })).toBeNull();
});

test("chamada recusada (quem está na tela não é o dono): nenhuma faixa", async () => {
  mockResposta = new Error("403");
  const { container } = mostrar();
  await waitFor(() => expect(container.querySelector(".aviso-caixa")).toBeNull());
});

test("desistiu de religar: diz que tentou e não conseguiu", async () => {
  mockResposta = { ok: true, caiu: "derrubado", motivo: "nao-voltou", caiuEm: Date.now() - 30 * 60000 };
  mostrar();
  await screen.findByText(/tentou reconectar por mais de três horas/);
  expect(screen.getByText(/volta a tentar sozinho mais tarde/)).toBeTruthy();
  expect(screen.getByRole("link", { name: "Reconectar" }).getAttribute("href")).toBe("/config");
});
