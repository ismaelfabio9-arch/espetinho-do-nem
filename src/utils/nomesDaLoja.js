// Os nomes de gente que a loja já conhece, para escolher num aparelho que várias pessoas usam.
//
// Nem todo funcionário tem celular: num bar, dois ou três revezam o mesmo aparelho, e o notebook
// do caixa passa pela mão de todo mundo. Sem escolher quem está lançando, o pedido sai no nome de
// quem pegou o aparelho por último, e o relatório por funcionário vira ficção.
//
// Vem de três lugares, porque nenhum sozinho dá conta: o nome que cada aparelho contou à loja, o
// nome do link de entrada, e o que apareceu no registro recente.

import { nomeDeQuemUsa } from "./quem";

const limpo = (v) => String(v || "").trim();

/** Nome que serve para escolher: de gente, não de aparelho nem de loja. */
const ehNomeDeGente = (n) => {
  const t = limpo(n);
  if (t.length < 2 || t.length > 30) return false;
  if (/aparelho|celular|sem nome|notebook|caixa|tablet/i.test(t)) return false;
  return true;
};

export function nomesDaLoja({ aparelhos = {}, loja = null, doRegistro = {} } = {}) {
  const porLink = (loja && loja.acessosPorLink) || {};
  const nomes = new Set();

  for (const [chave, a] of Object.entries(aparelhos || {})) {
    const nome = nomeDeQuemUsa({
      nome: a?.nome,
      nomeDigitado: a?.nomeDigitado,
      nomeDoLink: porLink[chave]?.nome,
      doRegistro: doRegistro[limpo(a?.email).toLowerCase()],
    });
    // Por último o nome do link: costuma ser "aparelho 3", que o filtro descarta, mas quando o
    // dono batizou o link com o nome da pessoa ele serve.
    const escolhido = nome || porLink[chave]?.nome;
    if (ehNomeDeGente(escolhido)) nomes.add(limpo(escolhido));
  }
  for (const n of Object.values(doRegistro || {})) if (ehNomeDeGente(n)) nomes.add(limpo(n));

  return [...nomes].sort((a, b) => a.localeCompare(b, "pt-BR"));
}
