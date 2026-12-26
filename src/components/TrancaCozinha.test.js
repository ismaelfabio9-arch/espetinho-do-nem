// A tranca do tablet da cozinha. Se ela falhar, a cozinheira chega no Dinheiro.

import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import TrancaCozinha from "./TrancaCozinha";
import { ligarModoCozinha } from "../utils/modoCozinha";

const abrir = (endereco) =>
  render(
    <MemoryRouter initialEntries={[endereco]}>
      <TrancaCozinha />
      <Routes>
        <Route path="/" element={<p>início</p>} />
        <Route path="/dinheiro" element={<p>dinheiro</p>} />
        <Route path="/config" element={<p>configurações</p>} />
        <Route path="/cozinha" element={<p>cozinha</p>} />
      </Routes>
    </MemoryRouter>
  );

afterEach(() => ligarModoCozinha(false));

describe("tranca do aparelho da cozinha", () => {
  test("desligada: o aparelho anda pelo sistema normalmente", () => {
    abrir("/dinheiro");
    expect(screen.getByText("dinheiro")).toBeInTheDocument();
  });

  test.each(["/", "/dinheiro", "/config"])("ligada: %s cai na Tela de Cozinha", (endereco) => {
    ligarModoCozinha(true);
    abrir(endereco);
    expect(screen.getByText("cozinha")).toBeInTheDocument();
  });

  test("ligada: a Tela de Cozinha abre normal, sem ficar em volta", () => {
    ligarModoCozinha(true);
    abrir("/cozinha");
    expect(screen.getByText("cozinha")).toBeInTheDocument();
  });
});
