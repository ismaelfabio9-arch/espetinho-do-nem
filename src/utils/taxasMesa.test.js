import { coverAgora, contaDaMesa, lerServicoCover, linhasExtras, TAXAS_PADRAO } from "./taxasMesa";

const quinta20h = new Date("2026-12-31T20:30:00");   // quinta
const terca20h = new Date("2026-12-29T20:30:00");    // terça
const quinta15h = new Date("2026-12-31T15:00:00");

const taxas = (extra = {}) =>
  lerServicoCover({
    servico: { ligado: true, pct: 10 },
    cover: { ligado: true, valor: 5, horario: { de: "19:00", ate: "23:00", dias: [4, 5, 6] } },
    ...extra,
  });

describe("o que a loja configurou", () => {
  test("sem nada configurado não cobra", () => {
    const c = contaDaMesa({ base: 100, taxas: TAXAS_PADRAO, pessoas: 4 });
    expect(c.servico).toBe(0);
    expect(c.cover).toBe(0);
    expect(c.total).toBe(100);
  });

  test("número torto do banco não vira cobrança torta", () => {
    const t = lerServicoCover({ servico: { ligado: true, pct: "abc" }, cover: { ligado: true, valor: -9 } });
    expect(t.servico.pct).toBe(10);
    expect(t.cover.valor).toBe(0);
    expect(contaDaMesa({ base: 100, taxas: t, pessoas: 4 }).cover).toBe(0);
  });
});

describe("os 10% do garçom", () => {
  test("entram sobre o consumo", () => {
    const c = contaDaMesa({ base: 100, taxas: taxas(), pessoas: 0, agora: terca20h });
    expect(c.servico).toBe(10);
    expect(c.total).toBe(110);
  });

  test("caem depois do desconto, não antes", () => {
    const c = contaDaMesa({ base: 100, desconto: { tipo: "valor", valor: 20 }, taxas: taxas(), agora: terca20h });
    expect(c.consumo).toBe(80);
    expect(c.servico).toBe(8);
    expect(c.total).toBe(88);
  });

  test("o cliente que não quer pagar fica sem", () => {
    const c = contaDaMesa({ base: 100, taxas: taxas(), semServico: true, agora: terca20h });
    expect(c.servico).toBe(0);
    expect(c.total).toBe(100);
  });
});

describe("o cover", () => {
  test("no dia e na hora, cobra por pessoa", () => {
    const c = contaDaMesa({ base: 100, taxas: taxas(), pessoas: 4, agora: quinta20h });
    expect(c.cover).toBe(20);
    expect(c.total).toBe(130); // 100 + 10 de serviço + 20 de cover
  });

  test("os 10% NÃO caem sobre o cover", () => {
    const c = contaDaMesa({ base: 100, taxas: taxas(), pessoas: 4, agora: quinta20h });
    expect(c.servico).toBe(10); // e não 12
  });

  test("fora do dia não cobra", () => {
    expect(contaDaMesa({ base: 100, taxas: taxas(), pessoas: 4, agora: terca20h }).cover).toBe(0);
  });

  test("fora da hora não cobra", () => {
    expect(contaDaMesa({ base: 100, taxas: taxas(), pessoas: 4, agora: quinta15h }).cover).toBe(0);
  });

  test("sem dizer quantas pessoas não cobra", () => {
    expect(contaDaMesa({ base: 100, taxas: taxas(), pessoas: 0, agora: quinta20h }).cover).toBe(0);
  });

  test("dá para tirar numa conta só", () => {
    expect(contaDaMesa({ base: 100, taxas: taxas(), pessoas: 4, semCover: true, agora: quinta20h }).cover).toBe(0);
  });

  test("ligado sem horário marcado vale sempre", () => {
    const t = lerServicoCover({ cover: { ligado: true, valor: 5 } });
    expect(coverAgora(t, terca20h)).toBe(true);
  });

  test("horário que vira a meia-noite", () => {
    const t = lerServicoCover({ cover: { ligado: true, valor: 5, horario: { de: "22:00", ate: "02:00", dias: [] } } });
    expect(coverAgora(t, new Date("2026-12-29T23:30:00"))).toBe(true);
    expect(coverAgora(t, new Date("2026-12-29T01:30:00"))).toBe(true);
    expect(coverAgora(t, new Date("2026-12-29T18:00:00"))).toBe(false);
  });
});

test("as linhas que saem na conta", () => {
  const c = contaDaMesa({ base: 100, taxas: taxas(), pessoas: 4, agora: quinta20h });
  expect(linhasExtras(c)).toEqual([
    { nome: "Serviço (10%)", valor: 10 },
    { nome: "Cover (4 x R$ 5,00)", valor: 20 },
  ]);
});

test("centavos não somem", () => {
  const c = contaDaMesa({ base: 33.33, taxas: taxas(), pessoas: 3, agora: quinta20h });
  expect(c.servico).toBe(3.33);
  expect(c.cover).toBe(15);
  expect(c.total).toBe(51.66);
});

describe("mesa que ninguém contou", () => {
  const { contaDaMesa } = require("./taxasMesa");
  const taxas = { servico: { ligado: false, pct: 10 }, cover: { ligado: true, valor: 5, horario: { de: "", ate: "", dias: [] } } };

  test("sem o número de pessoas, cobra 1 cover em vez de nenhum", () => {
    const c = contaDaMesa({ base: 100, taxas });
    expect(c.cover).toBe(5);
    expect(c.coverPessoas).toBe(1);
    expect(c.total).toBe(105);
  });

  test("null também vale 1: é o que a mesa sem campo devolve", () => {
    expect(contaDaMesa({ base: 100, taxas, pessoas: null }).cover).toBe(5);
  });

  test("zero de propósito continua zero", () => {
    const c = contaDaMesa({ base: 100, taxas, pessoas: 0 });
    expect(c.cover).toBe(0);
    expect(c.total).toBe(100);
  });

  test("tirar o cover vence a contagem automática", () => {
    expect(contaDaMesa({ base: 100, taxas, semCover: true }).cover).toBe(0);
  });

  test("quatro pessoas cobram quatro covers", () => {
    expect(contaDaMesa({ base: 100, taxas, pessoas: 4 }).cover).toBe(20);
  });
});
