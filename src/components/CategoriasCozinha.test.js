// A marcação recusada pelo banco tem de DIZER o motivo. Antes voltava calada.

import "@testing-library/jest-dom";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import CategoriasCozinha from "./CategoriasCozinha";

const CATEGORIAS = ["Bebidas", "Porções", "Pratos principais"];

// Igual à tela de verdade: a marca só muda se o banco aceitar.
function Tela({ salvar }) {
  const [escolhidas, setEscolhidas] = useState(["Porções", "Pratos principais"]);
  return (
    <CategoriasCozinha
      categorias={CATEGORIAS}
      escolhidas={escolhidas}
      vaiParaCozinha={(c) => escolhidas.includes(c)}
      aoSalvar={async (lista) => {
        const antes = escolhidas;
        setEscolhidas(lista);
        try {
          await salvar(lista);
        } catch (e) {
          setEscolhidas(antes);
          throw e;
        }
      }}
    />
  );
}

const recusa = () => Object.assign(new Error("Missing or insufficient permissions."), { code: "permission-denied" });

test("conta da dona: desmarca e fica desmarcado", async () => {
  const salvo = [];
  render(<Tela salvar={async (l) => salvo.push(l)} />);
  await userEvent.click(screen.getByLabelText("Porções"));
  await waitFor(() => expect(screen.getByLabelText("Porções")).not.toBeChecked());
  expect(salvo).toEqual([["Pratos principais"]]);
  expect(screen.queryByText(/Só a conta da dona/)).not.toBeInTheDocument();
});

test("conta de equipe: o banco recusa, e a tela diz por quê", async () => {
  render(
    <Tela
      salvar={async () => {
        throw recusa();
      }}
    />
  );
  await userEvent.click(screen.getByLabelText("Porções"));
  expect(await screen.findByText(/Só a conta da dona muda isto/)).toBeInTheDocument();
  // E a marca volta, porque não foi salvo de verdade.
  expect(screen.getByLabelText("Porções")).toBeChecked();
});

test("sem internet: outra mensagem, não culpa a conta", async () => {
  render(
    <Tela
      salvar={async () => {
        throw Object.assign(new Error("offline"), { code: "unavailable" });
      }}
    />
  );
  await userEvent.click(screen.getByLabelText("Porções"));
  expect(await screen.findByText(/Veja a internet/)).toBeInTheDocument();
});

test("marcar uma categoria nova entra na lista", async () => {
  const salvo = [];
  render(<Tela salvar={async (l) => salvo.push(l)} />);
  await userEvent.click(screen.getByLabelText("Bebidas"));
  expect(salvo[0].sort()).toEqual(["Bebidas", "Porções", "Pratos principais"]);
});

test("desmarcou tudo: avisa que a tela vai ficar vazia", async () => {
  render(<CategoriasCozinha categorias={CATEGORIAS} escolhidas={[]} vaiParaCozinha={() => false} aoSalvar={async () => {}} />);
  expect(screen.getByText(/vai ficar vazia/)).toBeInTheDocument();
});
