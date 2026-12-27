// Quantos pagaram e quantos não pagaram a taxa de serviço e o cover, no dia.
//
// "Não pagou" só conta quando a loja COBRAVA na hora da venda (servicoDevido / coverDevido). Venda
// de antes desse campo existir entra em "sem informação": é melhor dizer que não se sabe do que
// contar errado numa conta que é do garçom.

export function contarTaxa(vendas, campoValor, campoDevido, campoPct) {
  let pagaram = 0;
  let naoPagaram = 0;
  let semInfo = 0;
  let valor = 0;
  // O percentual que foi mesmo cobrado, para o título não mentir se a loja mudou de 10% para outro
  // no meio do caminho: com dois percentuais diferentes no período, não mostra nenhum.
  const pcts = new Set();
  for (const v of vendas || []) {
    const pago = Number(v?.[campoValor] || 0) > 0;
    if (pago) {
      pagaram++;
      valor += Number(v[campoValor]);
      if (campoPct && Number(v[campoPct]) > 0) pcts.add(Number(v[campoPct]));
    } else if (v?.[campoDevido] === true) naoPagaram++;
    else if (v?.[campoDevido] === undefined && temTaxaNoDia(vendas, campoDevido, campoValor)) semInfo++;
  }
  return {
    pagaram,
    naoPagaram,
    semInfo,
    valor: Math.round(valor * 100) / 100,
    pct: pcts.size === 1 ? [...pcts][0] : null,
  };
}

/** Só faz sentido falar de "não pagou" num dia em que a loja cobrava alguma vez. */
function temTaxaNoDia(vendas, campoDevido, campoValor) {
  return (vendas || []).some((v) => v?.[campoDevido] === true || Number(v?.[campoValor] || 0) > 0);
}
