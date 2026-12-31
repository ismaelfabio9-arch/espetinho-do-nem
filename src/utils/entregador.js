// Conta do entregador: o vizinho que faz entrega de vez em quando e come na casa.
//
// É o espelho do fiado. No fiado o cliente deve à loja; aqui a LOJA deve a ele. Cada entrega que
// ele faz soma; o que ele consome e o que ela paga em dinheiro descontam. O saldo é o que ela
// ainda deve.

/** Os três tipos de lançamento e o sinal de cada um no saldo. */
export const SINAL = { entrega: 1, consumo: -1, pagamento: -1 };

export const nomeLimpo = (v) => String(v || "").replace(/\s+/g, " ").trim().slice(0, 40);

const valorDe = (m) => {
  const v = Number(m?.valor);
  return Number.isFinite(v) ? Math.abs(v) : 0;
};

const r2 = (v) => Math.round(v * 100) / 100;

/** Quanto a loja ainda deve a essa pessoa. Negativo quer dizer que ela já pagou demais. */
export function saldoDe(movs) {
  return r2((movs || []).reduce((t, m) => t + (SINAL[m?.tipo] || 0) * valorDe(m), 0));
}

/** A chave de uma pessoa: sem maiúscula e sem acento, senão "Railson" e "railson" viram duas contas. */
export const chaveNome = (v) =>
  nomeLimpo(v)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/**
 * Uma linha por pessoa, com o saldo, de quem a loja deve mais para quem deve menos. Junta as
 * grafias da mesma pessoa e mostra a primeira que apareceu.
 */
export function porEntregador(movs) {
  const mapa = new Map();
  for (const m of movs || []) {
    const nome = nomeLimpo(m?.nome) || "Sem nome";
    const k = chaveNome(nome);
    if (!mapa.has(k)) mapa.set(k, { nome, lista: [] });
    mapa.get(k).lista.push(m);
  }
  return [...mapa.values()]
    .map(({ nome, lista }) => ({ nome, saldo: saldoDe(lista), movs: lista }))
    .sort((a, b) => b.saldo - a.saldo || a.nome.localeCompare(b.nome, "pt-BR"));
}

/** O texto do saldo, do jeito que a dona fala. */
export function textoSaldo(nome, saldo) {
  const v = `R$ ${Math.abs(saldo).toFixed(2).replace(".", ",")}`;
  if (saldo > 0) return { titulo: `Você deve a ${nome}`, valor: v, tom: "deve" };
  if (saldo < 0) return { titulo: `${nome} deve a você`, valor: v, tom: "recebe" };
  return { titulo: `Conta de ${nome}`, valor: "R$ 0,00", tom: "zero" };
}
