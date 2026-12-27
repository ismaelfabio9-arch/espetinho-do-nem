import { contarTaxa } from "./contagemTaxas";

const v = (o) => ({ ...o });

test("conta quem pagou e soma o valor", () => {
  const r = contarTaxa([v({ taxaServico: 5.27, servicoDevido: true }), v({ taxaServico: 3, servicoDevido: true })], "taxaServico", "servicoDevido");
  expect(r.pagaram).toBe(2);
  expect(r.naoPagaram).toBe(0);
  expect(r.valor).toBe(8.27);
});

test("conta quem não pagou, só quando a loja cobrava", () => {
  const r = contarTaxa([v({ taxaServico: 5, servicoDevido: true }), v({ servicoDevido: true }), v({ servicoDevido: true })], "taxaServico", "servicoDevido");
  expect(r.pagaram).toBe(1);
  expect(r.naoPagaram).toBe(2);
});

test("dia em que a loja não cobrava: ninguém entra em não pagou", () => {
  const r = contarTaxa([v({}), v({})], "taxaServico", "servicoDevido");
  expect(r).toMatchObject({ pagaram: 0, naoPagaram: 0, semInfo: 0 });
});

test("venda antiga, sem o campo, vira sem informação e não vira não pagou", () => {
  const r = contarTaxa([v({ taxaServico: 5, servicoDevido: true }), v({})], "taxaServico", "servicoDevido");
  expect(r.pagaram).toBe(1);
  expect(r.naoPagaram).toBe(0);
  expect(r.semInfo).toBe(1);
});

test("cover usa os mesmos campos dele", () => {
  const r = contarTaxa([v({ cover: 20, coverDevido: true }), v({ coverDevido: true })], "cover", "coverDevido");
  expect(r).toMatchObject({ pagaram: 1, naoPagaram: 1, valor: 20 });
});

test("lista vazia não quebra", () => {
  expect(contarTaxa(null, "cover", "coverDevido")).toMatchObject({ pagaram: 0, naoPagaram: 0, valor: 0 });
});
