import { resumoDoRegistro } from "./resumoRegistro";

const l = (acao, valor) => ({ acao, valor });
const achar = (r, nome) => r.find((x) => x.nome === nome);

test("acrescentar aparece ao lado de tirar", () => {
  const r = resumoDoRegistro([l("Acrescentou na comanda", 30), l("Acrescentou na comanda", 10), l("Tirou da comanda", -30)]);
  expect(achar(r, "Acrescentado na comanda")).toMatchObject({ vezes: 2, valor: 40 });
  expect(achar(r, "Tirado da comanda")).toMatchObject({ vezes: 1, valor: 30 });
});

test("o valor é somado sem sinal: tirar guarda negativo", () => {
  expect(achar(resumoDoRegistro([l("Diminuiu na comanda", -9.9)]), "Tirado da comanda").valor).toBe(9.9);
});

test("a comanda inteira salva de uma vez não entra no acrescentado", () => {
  expect(achar(resumoDoRegistro([l("Acrescentou pedido", 300)]), "Acrescentado na comanda")).toBeUndefined();
});

test("linha que não aconteceu não vira cartão", () => {
  expect(resumoDoRegistro([l("Sangria", 50)]).map((x) => x.nome)).toEqual(["Sangrias"]);
});

test("preços mudados conta vezes e não mostra valor", () => {
  expect(achar(resumoDoRegistro([l("Mudou o preço", 5)]), "Preços mudados")).toMatchObject({ vezes: 1, valor: null });
});

test("lista vazia não quebra", () => {
  expect(resumoDoRegistro([])).toEqual([]);
  expect(resumoDoRegistro()).toEqual([]);
});
