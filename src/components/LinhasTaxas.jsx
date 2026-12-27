import React from "react";
import { formatarMoeda as fmt } from "../utils/texto";

/**
 * Taxa de serviço e cover, em dois blocos separados.
 *
 * São dinheiros de donos diferentes: os 10% são do garçom e o cover costuma ser do músico. Juntar
 * os dois sob um título só dava a entender que são a mesma coisa, e não são.
 *
 * A mesma conta serve o caixa, o fechamento e o relatório, para a dona não ver dois números
 * diferentes da mesma coisa em duas telas.
 */
export default function LinhasTaxas({ servico, cover, sufixo = "" }) {
  return (
    <>
      <BlocoTaxa conta={servico} titulo={`Taxa de serviço${servico?.pct ? ` (${pctTexto(servico.pct)}%)` : ""}`} dono="do garçom" sufixo={sufixo} />
      <BlocoTaxa conta={cover} titulo="Cover" dono="do músico" sufixo={sufixo} />
    </>
  );
}

function BlocoTaxa({ conta, titulo, dono, sufixo }) {
  // Com zero pago e ninguém tendo tirado, a loja não cobra isso: o bloco não aparece.
  if (!conta || (!(conta.valor > 0) && !(conta.naoPagaram > 0))) return null;
  return (
    <div className="taxa-bloco">
      <h3 className="cx-sub">{titulo}{sufixo}</h3>
      <div className="taxa-linha">
        <span>
          {dono}
          <small>{contagem(conta)}</small>
        </span>
        <strong>R$ {fmt(conta.valor)}</strong>
      </div>
    </div>
  );
}

/** 10 vira "10"; 12,5 vira "12,5". Ninguém escreve 10,0% numa tela. */
export function pctTexto(pct) {
  return String(Number(pct)).replace(".", ",");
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
