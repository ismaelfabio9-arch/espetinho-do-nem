import React from "react";
import { formatarMoeda as fmt } from "../utils/texto";

/**
 * Taxa de serviço e cover: quanto, quantos pagaram e quantos tiraram.
 *
 * Mesma conta em todo lugar (caixa, fechamento, relatório), para a dona não ver dois números
 * diferentes da mesma coisa. Esse dinheiro entra na venda mas não é dela: os 10% são do garçom e o
 * cover costuma ser do músico.
 */
export default function LinhasTaxas({ servico, cover, titulo = "Taxa de serviço e cover" }) {
  const mostra = (c) => c && (c.valor > 0 || c.naoPagaram > 0);
  if (!mostra(servico) && !mostra(cover)) return null;
  return (
    <>
      <h3 className="cx-sub">{titulo}</h3>
      <ul className="fin-lista">
        {mostra(servico) && (
          <li>
            <span>Taxa de serviço · do garçom<small>{contagem(servico)}</small></span>
            <strong>R$ {fmt(servico.valor)}</strong>
          </li>
        )}
        {mostra(cover) && (
          <li>
            <span>Cover<small>{contagem(cover)}</small></span>
            <strong>R$ {fmt(cover.valor)}</strong>
          </li>
        )}
      </ul>
    </>
  );
}

/** "3 pagaram · 2 tiraram · 1 sem informação" — some o que for zero. */
export function contagem(c) {
  if (!c) return "";
  const partes = [];
  if (c.pagaram) partes.push(`${c.pagaram} ${c.pagaram === 1 ? "pagou" : "pagaram"}`);
  if (c.naoPagaram) partes.push(`${c.naoPagaram} ${c.naoPagaram === 1 ? "tirou" : "tiraram"}`);
  if (c.semInfo) partes.push(`${c.semInfo} sem informação`);
  return partes.join(" · ");
}
