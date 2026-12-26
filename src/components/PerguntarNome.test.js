// A pergunta do nome: uma vez só, e não no tablet da cozinha.

import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import PerguntarNome from "./PerguntarNome";
import { meuNome, salvarMeuNome } from "../utils/quemSou";
import { ligarModoCozinha } from "../utils/modoCozinha";

const abrir = (endereco = "/") =>
  render(
    <MemoryRouter initialEntries={[endereco]}>
      <PerguntarNome />
    </MemoryRouter>
  );

beforeEach(() => {
  salvarMeuNome("");
  ligarModoCozinha(false);
});

describe("perguntar o nome", () => {
  test("aparelho novo: pergunta", () => {
    abrir();
    expect(screen.getByText("Quem está usando este celular?")).toBeInTheDocument();
  });

  test("respondeu: some, e NÃO pergunta de novo", async () => {
    const { unmount } = abrir();
    await userEvent.type(screen.getByPlaceholderText("Seu nome"), "João");
    await userEvent.click(screen.getByRole("button", { name: "Pronto" }));
    expect(screen.queryByText("Quem está usando este celular?")).not.toBeInTheDocument();
    expect(meuNome()).toBe("João");
    // Abriu o sistema outra vez: continua sem perguntar.
    unmount();
    abrir();
    expect(screen.queryByText("Quem está usando este celular?")).not.toBeInTheDocument();
  });

  test("não dá para passar sem responder", () => {
    abrir();
    expect(screen.getByRole("button", { name: "Pronto" })).toBeDisabled();
  });

  test("só espaço não vale", async () => {
    abrir();
    await userEvent.type(screen.getByPlaceholderText("Seu nome"), "   ");
    expect(screen.getByRole("button", { name: "Pronto" })).toBeDisabled();
  });

  test("tira o espaço sobrando e corta nome gigante", () => {
    expect(salvarMeuNome("  João   Pedro  ")).toBe("João Pedro");
    expect(salvarMeuNome("a".repeat(40))).toHaveLength(20);
  });

  test("tablet da cozinha não lança pedido: não pergunta", () => {
    ligarModoCozinha(true);
    abrir();
    expect(screen.queryByText("Quem está usando este celular?")).not.toBeInTheDocument();
  });

  test("na Tela de Cozinha não pergunta", () => {
    abrir("/cozinha");
    expect(screen.queryByText("Quem está usando este celular?")).not.toBeInTheDocument();
  });
});
