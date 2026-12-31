// Quem entra na fila da cozinha, e o que a tela está escondendo.
//
// A tela some com o cartão inteiro quando nenhum item dele é da praça daquele aparelho. Isso é o
// certo para quem separou bar e cozinha, mas quando alguém marca a praça sem querer, ou cadastra
// um produto numa categoria que não vai para a cozinha, o pedido desaparece e a comida não é
// feita. Ninguém descobre: a tela fica igualzinha a um dia parado.

/** Pedido do cardápio com Pix ainda não pago: existe no banco, mas a cozinha não pode começar. */
export const esperandoPagamento = (p) =>
  String(p?.status || "aberto") === "aguardando_pagamento" || (p?.pagamentoOnline === true && p?.pago === false);

/** Pedido que a cozinha ainda tem que fazer. */
export function naFila(p) {
  if (esperandoPagamento(p)) return false;
  const st = String(p?.status || "aberto");
  return st !== "Pronto" && st !== "Entregue" && st !== "Cancelado";
}

/**
 * Os itens do pedido que ESTA tela mostra. Item escrito na hora, fora do cardápio, não tem
 * categoria: vai para a cozinha de qualquer jeito, porque errar mostrando é melhor que errar
 * escondendo um prato.
 */
export const itensDaPraca = (p, categoriaDe, apareceAqui) =>
  (p?.itens || []).filter((i) => {
    const cat = categoriaDe(i);
    return cat === undefined ? true : apareceAqui(cat);
  });

/** O que não está na tela e por quê, para a cozinha não achar que o movimento parou. */
export function escondidosDaCozinha(pedidos, categoriaDe, apareceAqui) {
  let praca = 0;
  let pagamento = 0;
  for (const p of pedidos || []) {
    if (esperandoPagamento(p)) {
      pagamento += 1;
      continue;
    }
    if (!naFila(p)) continue;
    if ((p?.itens || []).length && itensDaPraca(p, categoriaDe, apareceAqui).length === 0) praca += 1;
  }
  return { praca, pagamento };
}

/** A frase do aviso. "" quando não há nada escondido. */
export function textoEscondidos({ praca = 0, pagamento = 0 } = {}) {
  const partes = [];
  if (praca) partes.push(`${praca} ${praca === 1 ? "pedido não aparece" : "pedidos não aparecem"} aqui: nenhum item é da praça deste aparelho. Toque em Praça para conferir.`);
  if (pagamento) partes.push(`${pagamento} ${pagamento === 1 ? "pedido espera" : "pedidos esperam"} o Pix cair.`);
  return partes.join(" ");
}
