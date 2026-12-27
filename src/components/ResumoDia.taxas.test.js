// O que é da casa e o que é do garçom, no fechamento do dia.
import { calcularResumoDia } from "./ResumoDia";

const venda = (extra) => ({ origem: "mesa", mesa: 1, total: 110, totalItens: 1, itens: [{ nome: "Picanha", qtd: 1, preco: 100 }], ...extra });

test("sem taxa nenhuma, nada aparece e tudo é da casa", () => {
  const r = calcularResumoDia([venda({ total: 100 })]);
  expect(r.servico.valor).toBe(0);
  expect(r.cover.valor).toBe(0);
  expect(r.consumo).toBe(100);
});

test("os 10% saem do que fica com a casa", () => {
  const r = calcularResumoDia([venda({ total: 110, taxaServico: 10, consumo: 100 })]);
  expect(r.total).toBe(110);
  expect(r.servico).toEqual({ qtd: 1, valor: 10 });
  expect(r.consumo).toBe(100); // o que é da casa
});

test("serviço e cover de várias mesas somam separados", () => {
  const r = calcularResumoDia([
    venda({ total: 130, taxaServico: 10, cover: 20 }),
    venda({ total: 55, taxaServico: 5 }),
    venda({ total: 40 }),
  ]);
  expect(r.total).toBe(225);
  expect(r.servico).toEqual({ qtd: 2, valor: 15 });
  expect(r.cover).toEqual({ qtd: 1, valor: 20 });
  expect(r.consumo).toBe(190); // 225 − 15 − 20
});
