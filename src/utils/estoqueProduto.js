// Estoque de produto do cardápio (coleção "estoque"), um documento por produto.

/**
 * A quantidade escrita no cadastro do produto.
 * null = campo em branco: o produto nasce com zero e SEM controle de quantidade, como sempre foi.
 * número = a loja quer contar esse produto; a partir daí ele some do cardápio quando zera.
 * Só aceita inteiro não negativo: "3,7" vira 3, "-2" vira 0 e qualquer coisa escrita errada vira 0.
 */
export function quantidadeInicial(texto) {
  const t = String(texto ?? "").trim();
  if (t === "") return null;
  const n = Number(t.replace(",", "."));
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.floor(n));
}
