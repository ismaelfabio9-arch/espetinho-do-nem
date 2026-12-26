// Uma mesa = um cartão: junta os lançamentos da mesma mesa (cada "Salvar pedido" e cada mudança na
// comanda é um lançamento separado no banco) e devolve o que a mesa tem de verdade. Fica aqui, fora da
// tela de Pedidos, porque a Tela de Cozinha mostra exatamente os mesmos cartões.
import { chaveDoItem, liquidar } from "./itensMesa";

/**
 * Uma mesa = um cartão. Cada "Salvar pedido" e cada mudança na comanda é um lançamento separado no banco
 * (não se perde nada sem internet), mas na tela de Pedidos a mesa aparece uma vez só, com o que ela tem
 * (os + e − já descontados). O passo do cartão é o do lançamento mais atrasado: acrescentou depois que a
 * cozinha começou, o cartão volta para "Novo" e os itens novos aparecem marcados.
 */
export const PASSOS_MESA = ["aberto", "Em preparo", "Pronto", "Entregue"];
export const passoMesa = (st) => (st === "aberta" || !st ? 0 : Math.max(0, PASSOS_MESA.indexOf(st)));
export function agruparMesas(lista) {
  const qtd = (i) => Number(i.qtd ?? i.quantidade ?? 0) || 0;
  const hora = (p) => Date.parse(p.salvoEm || "") || 0;
  const porMesa = new Map();
  const saida = [];
  for (const p of lista) {
    if (p.tipo !== "mesa") {
      saida.push(p);
      continue;
    }
    const k = String(p.mesa);
    if (!porMesa.has(k)) {
      porMesa.set(k, []);
      saida.push({ __mesa: k });
    }
    porMesa.get(k).push(p);
  }
  return saida
    .map((p) => {
      if (!p.__mesa) return p;
      const docs = porMesa.get(p.__mesa).slice().sort((a, b) => hora(a) - hora(b));
      const itens = liquidar(docs.flatMap((d) => d.itens || []));
      if (!itens.length) return null;
      const menor = Math.min(...docs.map((d) => passoMesa(d.status)));
      const misto = docs.some((d) => passoMesa(d.status) > menor);
      // Itens que entraram depois que a cozinha começou (lançamentos ainda no passo do cartão).
      const novos = misto ? new Map(liquidar(docs.filter((d) => passoMesa(d.status) === menor).flatMap((d) => d.itens || [])).map((i) => [chaveDoItem(i), qtd(i)])) : null;
      const ultimo = docs[docs.length - 1];
      return {
        ...ultimo,
        id: docs[0].id,
        ids: docs.map((d) => d.id),
        // Quem lançou nesta mesa. Dois garçons na mesma mesa: os dois são avisados.
        pors: [...new Set(docs.map((d) => d.por).filter(Boolean))],
        // Os nomes, para a cozinha ver de quem é a mesa.
        porNomes: [...new Set(docs.map((d) => String(d.porNome || "").trim()).filter(Boolean))],
        ajuste: false,
        status: PASSOS_MESA[menor],
        itens: novos ? itens.map((i) => (novos.has(chaveDoItem(i)) ? { ...i, acrescentado: Math.min(novos.get(chaveDoItem(i)), qtd(i)) } : i)) : itens,
        total: Math.round(itens.reduce((t, i) => t + Number(i.preco || 0) * qtd(i), 0) * 100) / 100,
        totalItens: itens.reduce((t, i) => t + qtd(i), 0),
        salvoEm: docs.map((d) => d.salvoEm).filter(Boolean).sort()[0] || ultimo.salvoEm,
        lancamentos: docs.length,
      };
    })
    .filter(Boolean);
}
