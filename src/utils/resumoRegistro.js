// Os cartões de cima do "O que foi mexido": o que a dona olha primeiro.
//
// Ficava escrito dentro da tela, sem teste. São contas sobre dinheiro da loja — merecem um lugar
// onde dê para provar que estão certas.

/**
 * Acrescentar aparece ao lado de tirar, na mesma medida: item por item na comanda aberta.
 *
 * Não entra aqui o "Acrescentou pedido", que é a comanda inteira sendo salva de uma vez. Misturar
 * os dois daria um número grande que não dá para comparar com o que foi tirado, e comparar é todo
 * o motivo do cartão existir.
 */
const LINHAS = [
  { nome: "Sangrias", re: /^sangria$/i, cor: "neg" },
  { nome: "Tirado da comanda", re: /tirou da comanda|diminuiu/i, cor: "neg" },
  { nome: "Acrescentado na comanda", re: /acrescentou na comanda/i, cor: "" },
  { nome: "Pagamentos desfeitos", re: /desfez/i, cor: "neg" },
  { nome: "Perdas e saídas de comida", re: /perda|sa[ií]da sem venda/i, cor: "neg" },
  { nome: "Compras de ingrediente", re: /^compra$/i, cor: "" },
  { nome: "Preços mudados", re: /mudou o pre[cç]o/i, cor: "", semValor: true },
];

export function resumoDoRegistro(linhas = []) {
  const l = linhas || [];
  return LINHAS.map(({ nome, re, cor, semValor }) => {
    const casos = l.filter((r) => re.test(String(r?.acao || "")));
    return {
      nome,
      cor,
      vezes: casos.length,
      valor: semValor ? null : casos.reduce((s, r) => s + Math.abs(Number(r?.valor || 0)), 0),
    };
  }).filter((x) => x.vezes > 0);
}
