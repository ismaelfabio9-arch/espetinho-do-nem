// Como achar e consertar uma venda que ficou sem forma de pagamento.
//
// Acontece quando o dia é encerrado com a mesa aberta: o sistema fecha a conta para não perder o
// valor, mas ninguém disse se o dinheiro entrou na gaveta, no Pix ou no cartão. O aviso do caixa
// contava quantas eram e parava aí, o que não ajuda em nada: o dono precisa achar A mesa.

const limpo = (v) => String(v ?? "").trim();

/** Uma linha para a pessoa reconhecer a venda: "Mesa 6 · 20:22 · R$ 41,90". */
export function descreverVenda(v) {
  const titulo = limpo(v?.titulo) || (limpo(v?.mesa) ? `Mesa ${limpo(v.mesa)}` : "Pedido");
  const iso = v?.finalizadoEm || v?.fechadaEm;
  const d = iso ? new Date(iso) : null;
  const hora = d && !Number.isNaN(d.getTime()) ? d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "";
  return [titulo, hora].filter(Boolean).join(" · ");
}

/**
 * Dá para consertar esta venda daqui?
 *
 * Só a que ainda é um documento solto do dia (tem id). A que já foi para dentro de um dia
 * encerrado virou parte do relatório daquele dia, e mexer nela por aqui faria o relatório e o
 * caixa contarem coisas diferentes.
 */
export const podeCorrigir = (v) => Boolean(limpo(v?.id));

/** O que gravar na venda ao dizer a forma. */
export function correcaoDeForma(venda, forma) {
  const f = limpo(forma);
  if (!f || !podeCorrigir(venda)) return null;
  return {
    id: venda.id,
    dados: { formaPagamento: f, formaCorrigidaEm: new Date().toISOString() },
    registro: {
      area: "dinheiro",
      acao: "Disse a forma de pagamento",
      texto: `${descreverVenda(venda)} · ${f}`,
      valor: Number(venda?.total) || 0,
      ...(venda?.mesa ? { mesa: venda.mesa } : {}),
    },
  };
}

/**
 * "Abriu: Carol · Fechou: Caixa" — para o dono saber a quem perguntar.
 *
 * Numa conta sem forma de pagamento, o nome importa mais que o valor: alguém sabe se aquele
 * dinheiro entrou, e esse alguém é quem abriu ou quem fechou a mesa.
 */
export function abriuEFechou(venda, resolver = () => "") {
  const nome = (digitado, conta) => limpo(digitado) || (String(conta || "").includes("@") ? limpo(resolver(conta)) : "");
  const abriu = nome(venda?.abertaPorNome, venda?.abertaPor);
  const fechou = nome(venda?.fechadaPorNome, venda?.fechadaPor);
  return [abriu && `Abriu: ${abriu}`, fechou && `Fechou: ${fechou}`].filter(Boolean).join(" · ");
}
