// Itens da mesa sem internet: cada "Salvar pedido" e cada mudança na comanda (tirar, trocar, mudar a
// quantidade) é um lançamento separado. A mudança é um "ajuste" com o que entra (+) e o que sai (−):
// assim dois aparelhos mexendo na mesma mesa sem internet nunca apagam o que o outro fez. Aqui fica
// a conta líquida (o que a mesa tem de verdade) e a diferença entre a comanda de antes e a de agora.

const qtdDe = (i) => Number(i.qtd ?? i.quantidade ?? 0) || 0;

/** O que identifica o mesmo item: nome (já com as escolhas do prato), quem pediu e preço. */
export function chaveDoItem(i) {
  return JSON.stringify([String(i.nome || ""), String(i.cliente || ""), Number(i.preco || 0)]);
}

/** Junta os lançamentos (com os ajustes de −) e devolve só o que ficou na mesa, cada item uma vez. */
export function liquidar(itens) {
  const m = new Map();
  for (const i of itens || []) {
    const k = chaveDoItem(i);
    const atual = m.get(k);
    if (atual) atual.qtd += qtdDe(i);
    else {
      // eslint-disable-next-line no-unused-vars
      const { quantidade, ...resto } = i;
      m.set(k, { ...resto, qtd: qtdDe(i) });
    }
  }
  return [...m.values()].filter((i) => i.qtd > 0).map((i) => ({ ...i, qtd: Math.round(i.qtd * 1000) / 1000 }));
}

/** Diferença entre a comanda de antes e a de agora: [{ ...item, qtd: +n ou −n }] (vazia se nada mudou). */
export function diferenca(antes, depois) {
  const a = new Map(liquidar(antes).map((i) => [chaveDoItem(i), i]));
  const d = new Map(liquidar(depois).map((i) => [chaveDoItem(i), i]));
  const out = [];
  for (const [k, i] of d) {
    const delta = i.qtd - (a.get(k)?.qtd || 0);
    if (delta) out.push({ ...i, qtd: delta });
  }
  for (const [k, i] of a) if (!d.has(k)) out.push({ ...i, qtd: -i.qtd });
  return out;
}

export const totalDe = (itens) => Math.round((itens || []).reduce((s, i) => s + Number(i.preco || 0) * qtdDe(i), 0) * 100) / 100;
export const qtdTotal = (itens) => (itens || []).reduce((s, i) => s + qtdDe(i), 0);

/** Desconto da conta ({ tipo: "pct" | "valor", valor, motivo }): quanto sai em reais (nunca passa do total). */
export function valorDoDesconto(desc, base) {
  const v = Number(desc?.valor) || 0;
  const b = Math.max(0, Number(base) || 0);
  if (!(v > 0) || !(b > 0)) return 0;
  const r = desc.tipo === "pct" ? (b * Math.min(v, 100)) / 100 : v;
  return Math.round(Math.min(r, b) * 100) / 100;
}

/** "Desconto (10%)" ou "Desconto". */
export const textoDoDesconto = (desc) => (desc?.tipo === "pct" ? `Desconto (${String(Number(desc.valor) || 0).replace(".", ",")}%)` : "Desconto");
