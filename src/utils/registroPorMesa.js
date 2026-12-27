// O que aconteceu em cada mesa, junto.
//
// O registro é uma fita de tudo que a loja fez, em ordem de hora. Quando a pergunta é sobre uma
// mesa — "o que rolou na mesa 6?" — a fita obriga a procurar linha por linha no meio de sangria,
// estoque e pedido de viagem. Agrupado por mesa a resposta vem inteira de uma vez: quem abriu,
// quem acrescentou, quem tirou e por quê, quem encerrou.

/**
 * A hora como a pessoa lê no relógio dela.
 *
 * O registro guarda a hora do mundo (UTC). Cortar o texto do meio do ISO mostra 23:22 para uma
 * coisa que aconteceu às 20:22 em Pernambuco, e a mesma linha aparecia com duas horas diferentes
 * em dois lugares da tela. Converter é obrigatório, não enfeite.
 *
 * fuso só existe para o teste poder provar a conversão: o Node não troca de fuso depois de subir.
 * Na tela fica de fora, e vale o relógio do aparelho.
 */
export function horaDe(em, fuso) {
  const d = new Date(em);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", ...(fuso ? { timeZone: fuso } : {}) });
}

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
  // Dentro da mesa, do começo para o fim: abriu, acrescentou, tirou, encerrou. A lista chega da
  // mais nova para a mais velha, que lida de cima para baixo conta a história ao contrário.
  for (const g of grupos.values()) g.linhas.reverse();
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
