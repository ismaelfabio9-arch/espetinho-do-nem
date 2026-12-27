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
  expect(r.servico).toMatchObject({ pagaram: 1, naoPagaram: 0, valor: 10 });
  expect(r.consumo).toBe(100); // o que é da casa
});

test("serviço e cover de várias mesas somam separados", () => {
  const r = calcularResumoDia([
    venda({ total: 130, taxaServico: 10, cover: 20 }),
    venda({ total: 55, taxaServico: 5 }),
    venda({ total: 40 }),
  ]);
  expect(r.total).toBe(225);
  expect(r.servico).toMatchObject({ pagaram: 2, valor: 15 });
  expect(r.cover).toMatchObject({ pagaram: 1, valor: 20 });
  expect(r.consumo).toBe(190); // 225 − 15 − 20
});

test("conta quantos tiraram os 10% e quantos tiraram o cover", () => {
  const r = calcularResumoDia([
    venda({ total: 110, taxaServico: 10, servicoDevido: true, cover: 20, coverDevido: true }),
    venda({ total: 100, servicoDevido: true, coverDevido: true }),
    venda({ total: 100, servicoDevido: true }),
  ]);
  expect(r.servico).toMatchObject({ pagaram: 1, naoPagaram: 2, valor: 10 });
  expect(r.cover).toMatchObject({ pagaram: 1, naoPagaram: 1, valor: 20 });
});

test("venda antiga não vira 'tirou a taxa' por falta do campo", () => {
  const r = calcularResumoDia([
    venda({ total: 110, taxaServico: 10, servicoDevido: true }),
    venda({ total: 100 }),
  ]);
  expect(r.servico).toMatchObject({ pagaram: 1, naoPagaram: 0, semInfo: 1 });
});
