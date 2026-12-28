// Quando abrir a caixinha "quem está usando este celular?".
//
// Ela já abre sozinha em aparelho que nunca respondeu. O que faltava era o dono poder PEDIR: o
// notebook do caixa respondeu uma vez há meses, ou nunca respondeu porque está em modo cozinha, e
// o relatório fica sem dono enquanto ninguém mexe naquele aparelho.
//
// O dono não escreve o nome no lugar da pessoa. Ele marca o aparelho, e a caixinha abre lá. Nome
// de gente tem que vir de quem está com o celular na mão, senão o relatório vira palpite do dono.

// A data pode vir como texto (localStorage) ou como carimbo do banco, que é objeto.
const horaDe = (v) => {
  if (!v) return null;
  if (typeof v.toDate === "function") return v.toDate().getTime();
  if (typeof v.seconds === "number") return v.seconds * 1000;
  const t = new Date(v).getTime();
  return Number.isNaN(t) ? null : t;
};

export const CHAVE_RESPOSTA = "iftech_nome_respondido_em";

/**
 * @param nome o nome já digitado neste aparelho (localStorage)
 * @param pedirNome quando o dono pediu (do registro do aparelho na loja)
 * @param respondidoEm quando esta pessoa respondeu pela última vez (localStorage)
 */
export function precisaPerguntarNome({ nome, pedirNome, respondidoEm } = {}) {
  if (!String(nome || "").trim()) return true;
  const pedido = horaDe(pedirNome);
  if (pedido === null) return false;
  const respondeu = horaDe(respondidoEm);
  // Sem resposta registrada, um pedido do dono vale: o nome pode ser de antes deste controle.
  return respondeu === null || respondeu < pedido;
}

export function lerRespondidoEm() {
  try {
    return localStorage.getItem(CHAVE_RESPOSTA) || "";
  } catch {
    return "";
  }
}

export function marcarRespondido(quando = new Date().toISOString()) {
  try {
    localStorage.setItem(CHAVE_RESPOSTA, quando);
  } catch {
    // Celular com armazenamento cheio ou bloqueado: a caixinha vai perguntar de novo, e tudo bem.
  }
  return quando;
}
