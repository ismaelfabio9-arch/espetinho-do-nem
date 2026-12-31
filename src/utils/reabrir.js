// Reabrir um pedido já finalizado: monta de volta o pedido a partir da venda guardada.

/** O dia de hoje, no formato que o finalizadoEm usa (AAAA-MM-DD, horário do aparelho). */
export const diaDe = (iso) => {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** Só pedido de hoje volta: mexer em dia já encerrado mudaria um caixa que a dona deu por fechado. */
export const podeReabrir = (venda, agora = new Date()) => !!venda?.finalizadoEm && diaDe(venda.finalizadoEm) === diaDe(agora.toISOString());

const sePreenchido = (campo, valor) => (valor === undefined || valor === null || valor === "" ? {} : { [campo]: valor });

/**
 * O pedido que volta para a lista. Traz tudo que a venda guardou (cliente, endereço, taxa) para a
 * pessoa não ter que digitar de novo, e nada da finalização (forma de pagamento já recebida,
 * quem fechou, horário).
 */
export function pedidoDeVolta(venda, agora = new Date().toISOString()) {
  const v = venda || {};
  return {
    tipo: v.origem || "viagem",
    ...sePreenchido("modo", v.modo),
    mesa: v.mesa || null,
    titulo: v.titulo || "",
    itens: v.itens || [],
    total: v.total || 0,
    totalItens: v.totalItens || 0,
    ...sePreenchido("subtotal", v.subtotal),
    ...sePreenchido("taxaEntrega", v.taxaEntrega),
    ...sePreenchido("cliente", v.cliente),
    ...sePreenchido("retiradoPor", v.retiradoPor),
    ...sePreenchido("numero", v.numero),
    ...sePreenchido("telefone", v.telefone),
    ...sePreenchido("endereco", v.endereco),
    ...sePreenchido("referencia", v.referencia),
    ...sePreenchido("obs", v.obs),
    ...sePreenchido("troco", v.troco),
    ...sePreenchido("pagamento", v.formaPagamento),
    ...sePreenchido("por", v.por),
    ...sePreenchido("porNome", v.porNome),
    status: "aberto",
    salvoEm: v.abertaEm || v.finalizadoEm || agora,
    reabertoEm: agora,
  };
}
