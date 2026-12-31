// Chute da categoria de um ingrediente pelo nome, para a tela "Organizar por categoria".
// É SUGESTÃO: a tela mostra, a pessoa confere e só então salva. Nada é gravado por conta própria.

import { semAcento } from "./insumos";

/** As categorias que a tela oferece, na ordem em que aparecem. A loja pode escrever outra. */
export const CATEGORIAS_SUGERIDAS = [
  "Bebidas",
  "Carnes",
  "Frios e laticínios",
  "Pães e massas",
  "Hortifruti",
  "Mercearia",
  "Descartáveis",
  "Limpeza",
];

// Ordem importa: o primeiro que casar ganha. "água sanitária" é limpeza antes de ser bebida.
const REGRAS = [
  ["Limpeza", ["agua sanitaria", "detergente", "sabao", "alvejante", "desinfetante", "esponja", "cloro", "amaciante", "multiuso", "limpa"]],
  ["Descartáveis", ["copo", "sacola", "marmita", "quentinha", "guardanapo", "canudo", "talher", "garfo descart", "embalagem", "papel", "bandeja", "pote", "filme", "aluminio", "palito", "saco "]],
  ["Bebidas", ["coca", "guarana", "refrigerante", "fanta", "sprite", "soda", "agua", "suco", "cerveja", "skol", "brahma", "antarctica", "heineken", "energetico", "red bull", "cha ", "cha-", "cafe", "achocolatado", "polpa"]],
  ["Frios e laticínios", ["queijo", "mussarela", "mucarela", "muarela", "cheddar", "catupiry", "requeijao", "presunto", "manteiga", "margarina", "leite", "iogurte", "nata", "mortadela", "salame"]],
  ["Carnes", ["carne", "bacon", "frango", "bife", "picanha", "linguica", "calabresa", "salsicha", "hamburguer", "burguer", "costela", "file", "peito", "coxa", "alcatra", "patinho", "maminha", "charque", "camarao", "peixe", "atum", "sardinha", "ovo"]],
  ["Pães e massas", ["pao", "brioche", "baguete", "massa", "macarrao", "lasanha", "pizza", "tapioca", "torrada", "bolo", "biscoito", "rosca"]],
  ["Hortifruti", ["alface", "tomate", "cebola", "batata", "cenoura", "pimentao", "pimenta", "alho", "limao", "banana", "abacaxi", "maracuja", "morango", "manga", "coentro", "cheiro verde", "repolho", "pepino", "milho", "abobora", "mandioca", "couve", "rucula", "beterraba", "laranja", "maca", "uva", "acerola", "caju", "goiaba", "mamao", "melancia"]],
  ["Mercearia", ["arroz", "feijao", "farinha", "acucar", "sal", "oleo", "azeite", "vinagre", "fuba", "tempero", "molho", "ketchup", "mostarda", "maionese", "barbecue", "shoyu", "azeitona", "amido", "fermento", "gelatina", "creme de", "colorau", "oregano", "canela", "aveia"]],
];

/**
 * Que categoria esse ingrediente provavelmente é? "" quando não dá para saber, e aí a tela
 * mostra "escolher" em vez de chutar errado.
 */
export function adivinharCategoria(nome) {
  const n = semAcento(nome);
  if (!n) return "";
  for (const [categoria, palavras] of REGRAS) if (palavras.some((p) => n.includes(p))) return categoria;
  return "";
}
