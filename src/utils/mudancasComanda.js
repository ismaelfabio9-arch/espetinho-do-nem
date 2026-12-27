// O que mudou na comanda já salva, num texto curto para o aviso da cozinha.
// Vale a pena estar separado: é o que a cozinheira lê na tela bloqueada, e precisa estar certo.

/**
 * Junta os ajustes (+ e −) por prato e devolve o texto, ou "" quando não há o que avisar.
 * Puseram e tiraram a mesma coisa → "" (ninguém é incomodado à toa).
 */
export function textoDasMudancas(lista, limite = 3) {
  const soma = new Map();
  for (const i of lista || []) {
    const nome = String(i?.nome || "").trim();
    if (!nome) continue;
    soma.set(nome, (soma.get(nome) || 0) + Number(i?.qtd || 0));
  }
  const entrou = [...soma].filter(([, q]) => q > 0).map(([n, q]) => `+${q} ${n}`);
  const saiu = [...soma].filter(([, q]) => q < 0).map(([n, q]) => `−${-q} ${n}`);
  const partes = [...entrou, ...saiu];
  if (!partes.length) return "";
  return partes.length > limite ? `${partes.slice(0, limite).join(", ")} e mais ${partes.length - limite}` : partes.join(", ");
}

/** Entrou prato novo? Então para a cozinha é pedido, não alteração. */
export const entrouPrato = (lista) => {
  const soma = new Map();
  for (const i of lista || []) soma.set(i?.nome, (soma.get(i?.nome) || 0) + Number(i?.qtd || 0));
  return [...soma.values()].some((q) => q > 0);
};
