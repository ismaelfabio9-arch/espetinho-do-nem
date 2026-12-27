// O que aconteceu em cada mesa, junto.
//
// O registro é uma fita de tudo que a loja fez, em ordem de hora. Quando a pergunta é sobre uma
// mesa — "o que rolou na mesa 6?" — a fita obriga a procurar linha por linha no meio de sangria,
// estoque e pedido de viagem. Agrupado por mesa a resposta vem inteira de uma vez: quem abriu,
// quem acrescentou, quem tirou e por quê, quem encerrou.

/** Só o que tem mesa. Linha de dinheiro, estoque e cardápio não entra. */
export const ehDeMesa = (linha) => Boolean(String(linha?.mesa ?? "").trim());

/**
 * Agrupa por mesa, a mais mexida recentemente primeiro. Cada grupo guarda as linhas na ordem que
 * vieram (a lista chega da mais nova para a mais velha), quem mexeu e quando foi a última vez.
 */
export function porMesa(linhas = []) {
  const grupos = new Map();
  for (const l of linhas) {
    if (!ehDeMesa(l)) continue;
    const mesa = String(l.mesa).trim();
    if (!grupos.has(mesa)) grupos.set(mesa, { mesa, linhas: [], ultimaEm: "" });
    const g = grupos.get(mesa);
    g.linhas.push(l);
    const em = String(l.em || "");
    if (em > g.ultimaEm) g.ultimaEm = em;
  }
  return [...grupos.values()].sort((a, b) => b.ultimaEm.localeCompare(a.ultimaEm));
}

/** Quem mexeu na mesa, sem repetir, na ordem em que aparecem. */
export function quemMexeu(grupo, quemFez = () => "") {
  const vistos = [];
  for (const l of grupo?.linhas || []) {
    const nome = String(quemFez(l) || "").trim();
    if (nome && !vistos.includes(nome)) vistos.push(nome);
  }
  return vistos;
}
