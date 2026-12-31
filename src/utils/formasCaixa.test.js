import { diferencaDasFormas, textoDiferenca, trocarAjuste } from "./formasCaixa";

test("o que falta para bater com o total", () => {
  expect(diferencaDasFormas(2550.5, [366.79, 1851.19, 260.82, 71.7])).toBe(0);
  expect(diferencaDasFormas(2550.5, [366.79, 1800, 260.82, 71.7])).toBe(51.19);
  expect(diferencaDasFormas(100, [60, 50])).toBe(-10);
});

test("centavos não viram sobra de um centavo", () => {
  expect(diferencaDasFormas(0.3, [0.1, 0.2])).toBe(0);
});

test("campo vazio ou estragado conta como zero", () => {
  expect(diferencaDasFormas(50, [50, null, undefined, NaN, ""])).toBe(0);
});

test("a frase diz o que falta e o que passou", () => {
  expect(textoDiferenca(0)).toBe("");
  expect(textoDiferenca(51.19)).toContain("Falta R$ 51,19");
  expect(textoDiferenca(-10)).toContain("passam R$ 10,00");
  expect(textoDiferenca(5, "Pix")).toContain("Toque em Pix");
  expect(textoDiferenca(5)).not.toContain("Toque em");
});

test("trocar quem recebe a diferença guarda o valor da antiga", () => {
  const formas = [{ nome: "Dinheiro", vendidoEdit: "366,79" }, { nome: "Pix", vendidoEdit: "" }];
  const depois = trocarAjuste(formas, "Pix", "Dinheiro", 1851.19);
  expect(depois.find((f) => f.nome === "Pix").vendidoEdit).toBe("1851,19");
  expect(depois.find((f) => f.nome === "Dinheiro").vendidoEdit).toBe("366,79");
});

test("tocar na mesma forma não mexe em nada", () => {
  const formas = [{ nome: "Pix", vendidoEdit: "" }];
  expect(trocarAjuste(formas, "Pix", "Pix", 10)[0].vendidoEdit).toBe("");
});
