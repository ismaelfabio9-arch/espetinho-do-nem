// Conta parcial com valores diferentes: cada um paga o quanto quiser.
//
// A divisão igual não serve para a mesa em que um comeu rodízio e o outro tomou uma água, e a
// divisão pelo pedido só existe quando todo mundo pediu pelo QR Code. No balcão o que acontece é
// mais simples: "esse aqui paga 50". O sistema só precisa somar o que entrou e mostrar o que falta.

import { totalPago } from "./conta";

/** O que cada um já pagou, na ordem em que pagaram. Pagamento sem nome vira uma linha só. */
export function jaPagaram(pagamentos = []) {
  const ordem = [];
  const por = new Map();
  for (const p of pagamentos) {
    const nome = String(p?.quem || "").trim();
    const chave = nome || "\u0000sem-nome";
    if (!por.has(chave)) {
      por.set(chave, { nome, pagamentos: [], valor: 0 });
      ordem.push(chave);
    }
    const linha = por.get(chave);
    linha.pagamentos.push(p);
    linha.valor = totalPago(linha.pagamentos);
  }
  return ordem.map((c) => por.get(c));
}

/** O nome sugerido para o próximo que for pagar: "Pessoa 3" se ninguém digitou nada. */
export function proximoNome(pagamentos = []) {
  const quantos = jaPagaram(pagamentos).length;
  return `Pessoa ${quantos + 1}`;
}
