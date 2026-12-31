// Linha da ficha marcada "só fora do local": o copo de plástico não sai do estoque na mesa.

import { consumoDetalhado, itensDaVenda } from "./insumos";

const ficha = {
  itens: [
    { insumoId: "pao", qtd: 1 },
    { insumoId: "copo", qtd: 1, soFora: true },
  ],
};
const item = { produtoId: "xburguer", qtd: 1 };

test("comendo no local, a linha marcada não sai", () => {
  expect(itensDaVenda(ficha, item, true).map((l) => l.insumoId)).toEqual(["pao"]);
});

test("viagem e entrega contam a linha marcada", () => {
  expect(itensDaVenda(ficha, item, false).map((l) => l.insumoId).sort()).toEqual(["copo", "pao"]);
});

test("sem marcação nenhuma, nada muda entre local e fora", () => {
  const simples = { itens: [{ insumoId: "pao", qtd: 1 }] };
  expect(itensDaVenda(simples, item, true)).toEqual(itensDaVenda(simples, item, false));
});

test("a conta da venda inteira respeita a marcação", () => {
  const fichas = { xburguer: ficha };
  const itens = [{ produtoId: "xburguer", qtd: 2 }];
  expect(consumoDetalhado(itens, fichas, true)).toEqual([{ insumoId: "pao", qtd: 2, preparo: null }]);
  const fora = consumoDetalhado(itens, fichas, false);
  expect(fora.find((d) => d.insumoId === "copo")).toEqual({ insumoId: "copo", qtd: 2, preparo: null });
});

test("o padrão continua sendo contar tudo, como era antes", () => {
  expect(consumoDetalhado([item], { xburguer: ficha }).map((d) => d.insumoId).sort()).toEqual(["copo", "pao"]);
});
