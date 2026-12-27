// O cupom do fechamento imprime as taxas com a contagem nova, não "(undefined)".
import { gerarResumoDiaHTML } from "./print";
import { calcularResumoDia } from "../components/ResumoDia";

const venda = (extra) => ({ origem: "mesa", mesa: 1, total: 110, totalItens: 1, itens: [], ...extra });

test("imprime quantos pagaram e quantos tiraram, e nunca undefined", () => {
  const r = calcularResumoDia([
    venda({ total: 110, taxaServico: 10, servicoDevido: true, cover: 5, coverDevido: true }),
    venda({ total: 100, servicoDevido: true, coverDevido: true }),
  ]);
  const html = gerarResumoDiaHTML(r, null);
  expect(html).not.toMatch(/undefined/);
  expect(html).toMatch(/Taxa de servico - do garcom \(1 pagaram, 1 tiraram\)/);
  expect(html).toMatch(/Cover - do musico \(1 pagaram, 1 tiraram\)/);
});

test("dia sem taxa nenhuma não imprime as linhas", () => {
  const html = gerarResumoDiaHTML(calcularResumoDia([venda({ total: 100 })]), null);
  expect(html).not.toMatch(/undefined/);
  expect(html).not.toMatch(/Taxa de servico/);
  expect(html).not.toMatch(/Cover/);
});

test("todo mundo tirou os 10%: a linha sai assim mesmo, com zero", () => {
  const r = calcularResumoDia([venda({ total: 100, servicoDevido: true }), venda({ total: 100, servicoDevido: true })]);
  const html = gerarResumoDiaHTML(r, null);
  expect(html).toMatch(/Taxa de servico - do garcom \(2 tiraram\)/);
  expect(html).not.toMatch(/undefined/);
});

test("imprime o percentual que foi cobrado, sem acento e com virgula", () => {
  const r = calcularResumoDia([venda({ total: 110, taxaServico: 10, taxaServicoPct: 12.5, servicoDevido: true })]);
  const html = gerarResumoDiaHTML(r, null);
  expect(html).toMatch(/Taxa de servico 12,5% - do garcom/);
});

test("dois percentuais diferentes no periodo: nao inventa um", () => {
  const r = calcularResumoDia([
    venda({ total: 110, taxaServico: 10, taxaServicoPct: 10, servicoDevido: true }),
    venda({ total: 112, taxaServico: 12, taxaServicoPct: 12, servicoDevido: true }),
  ]);
  expect(gerarResumoDiaHTML(r, null)).toMatch(/Taxa de servico - do garcom/);
});
