// Sugestão de NCM (código fiscal do produto) pelo nome e categoria, para restaurante, lanchonete e bar.
// É só um ponto de partida para a nota sair sem digitar: o contador confirma. "st" marca o que
// normalmente já vem com o imposto pago na compra (substituição tributária: bebidas, sorvete, cigarro).
const tirarAcento = (s) =>
  String(s || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

// Ordem importa: o mais específico primeiro (ex.: "suco de laranja" antes de "laranja").
const REGRAS = [
  // Bebidas (ST)
  [/\b(agua de coco)\b/, "20098990", false, "Água de coco"],
  [/\b(refri|refrigerante|coca|guarana|fanta|sprite|pepsi|soda|kuat|antartica|schweppes|tonica)\b/, "22021000", true, "Refrigerante"],
  [/\b(agua|h2o)\b/, "22011000", true, "Água mineral"],
  [/\b(energetico|red ?bull|monster|tnt|baly)\b/, "22029900", true, "Energético"],
  [/\b(cerveja|chop+|heineken|skol|brahma|budweiser|stella|corona|itaipava|amstel|devassa|spaten|long ?neck|litrao|latao)\b/, "22030000", true, "Cerveja / chope"],
  [/\b(vinho|sangria)\b/, "22042100", true, "Vinho"],
  [/\b(espumante|champanhe|champagne|prosecco)\b/, "22041010", true, "Espumante"],
  [/\b(whisky|whiskey|uisque|red label|black label|jack daniel)/, "22083020", true, "Uísque"],
  [/\b(vodka|vodca|smirnoff|absolut)\b/, "22086000", true, "Vodca"],
  [/\b(gin|tanqueray|gordon)\b/, "22085000", true, "Gin"],
  [/\b(cachaca|pinga|51|ypioca|caipirinha|caipiroska|caipi|batida|rum|bacardi|dose)\b/, "22084000", true, "Cachaça / rum / dose"],
  [/\b(cha gelado|ice tea|mate leao|cha)\b/, "22029900", false, "Chá pronto"],
  [/\b(ice|drink|drinque|coquetel|licor)\b/, "22089000", true, "Drinque / licor"],
  [/\b(suco|vitamina|polpa|limonada|laranjada)\b/, "22029900", false, "Suco"],
  [/\b(achocolatado|toddynho|nescau)\b/, "22029900", false, "Achocolatado"],
  [/\b(cafe|capuccino|cappuccino|expresso|espresso|pingado|cafezinho)\b/, "21011200", false, "Café"],
  [/\b(gelo)\b/, "22019000", false, "Gelo"],
  // Sobremesas
  [/\b(sorvete|picole|gelato|milk ?shake|sunday|casquinha|sundae)\b/, "21050010", true, "Sorvete"],
  [/\b(acai|cupuacu)\b/, "20089900", false, "Açaí"],
  [/\b(chocolate|brigadeiro|bombom|trufa|beijinho|brownie)\b/, "18069000", false, "Chocolate / doce"],
  [/\b(pudim|mousse|doce|sobremesa|pave|cocada|rapadura|cartola|torta doce|petit gateau)\b/, "21069090", false, "Sobremesa"],
  // Padaria, massas e salgados
  [/\b(pizza|esfiha|esfirra|calzone)\b/, "19059090", false, "Pizza / esfiha"],
  [/\b(lasanha|ravioli|canelone|nhoque|capeletti|pastel)\b/, "19022000", false, "Massa recheada / pastel"],
  [/\b(macarrao|espaguete|spaghetti|talharim|penne|miojo|macarronada|yakisoba)\b/, "19023000", false, "Massa"],
  [/\b(cuscuz)\b/, "19024000", false, "Cuscuz"],
  [/\b(tapioca|beiju)\b/, "19030000", false, "Tapioca"],
  [/\b(coxinha|empada|empadinha|enroladinho|risole|quibe|kibe|bolinha|salgado|salgadinho|croquete|joelho|enrolado|folhado|pao de queijo|torta salgada)\b/, "19059090", false, "Salgado"],
  [/\b(pao|bolo|biscoito|bolacha|torrada|cuca|broa|sonho|rosca|waffle|panqueca|crepe)\b/, "19059090", false, "Pão / bolo"],
  // Lanches e pratos
  [/\b(hamburguer|hamburger|burguer|burger|x[- ]?(burguer|burger|salada|tudo|bacon|egg|frango|calabresa|picanha|carne|file|coracao|presunto|misto|vegano|duplo|especial)|misto|sanduiche|sandes|beirute|cachorro|hot ?dog|bauru|wrap|lanche|baguete)\b/, "21069090", false, "Lanche"],
  [/\b(batata frita|fritas|batata)\b/, "20041000", false, "Batata frita"],
  [/\b(linguica|calabresa|salsicha|salame|mortadela)\b/, "16010000", false, "Linguiça / embutido"],
  [/\b(camarao)\b/, "16052100", false, "Camarão"],
  [/\b(peixe|tilapia|pescada|salmao|bacalhau|sardinha|atum|file de peixe|moqueca|caldeirada)\b/, "16042000", false, "Peixe"],
  [/\b(frango|galinha|galeto|asa|coxa|sobrecoxa|peito|chester|peru|nuggets?)\b/, "16023220", false, "Frango"],
  [/\b(porco|pernil|costela suina|bisteca|torresmo|lombo|bacon|panceta)\b/, "16024900", false, "Porco"],
  [/\b(espeto|espetinho|churrasco|picanha|alcatra|maminha|fraldinha|contra ?file|file mignon|carne|boi|bife|charque|carne de sol|costela|cupim|buchada|sarapatel|figado|bode|carneiro|cordeiro|kafta)\b/, "16025000", false, "Carne bovina / espetinho"],
  [/\b(queijo|coalho|mussarela|muçarela|requeijao)\b/, "04069090", false, "Queijo"],
  [/\b(ovo|ovos)\b/, "04072100", false, "Ovo"],
  [/\b(salada|legumes|verdura|vinagrete|farofa|pirao|arroz|feijao|feijoada|baiao|macaxeira|mandioca|aipim|inhame|pure|sopa|caldo|marmita|marmitex|quentinha|prato|pf|executivo|refeicao|almoco|jantar|self|buffet|porcao|petisco|tira[- ]?gosto|sushi|temaki|combinado|omelete|escondidinho|strogonoff|estrogonofe|parmegiana|risoto|acompanhamento)\b/, "21069090", false, "Prato pronto / porção"],
  // Outros
  [/\b(cigarro|carteira de cigarro)\b/, "24022000", true, "Cigarro"],
  [/\b(carvao)\b/, "44029000", false, "Carvão"],
  [/\b(embalagem|marmitinha|quentinha vazia|descartavel|sacola)\b/, "39231090", false, "Embalagem"],
];

// Categoria do cardápio ajuda quando o nome não diz (ex.: "Del Valle" em "Bebidas").
const POR_CATEGORIA = [
  [/\b(cerveja|chope|chopp)/, "22030000", true, "Cerveja / chope"],
  [/\b(drink|drinque|destilado|dose|bar)/, "22084000", true, "Dose / drinque"],
  [/\b(refri|bebida)/, "22021000", true, "Refrigerante"],
  [/\b(suco)/, "22029900", false, "Suco"],
  [/\b(sorvete|gelado)/, "21050010", true, "Sorvete"],
  [/\b(sobremesa|doce)/, "21069090", false, "Sobremesa"],
  [/\b(pizza)/, "19059090", false, "Pizza"],
  [/\b(salgado|padaria|pao)/, "19059090", false, "Salgado"],
  [/\b(lanche|sanduiche|burguer|hamburguer)/, "21069090", false, "Lanche"],
  [/\b(espet|churras|carne)/, "16025000", false, "Carne / espetinho"],
  [/\b(peixe|frutos do mar)/, "16042000", false, "Peixe"],
  [/\b(prato|refeic|almoco|marmit|porc|petisc|tira|acompanh|comida)/, "21069090", false, "Prato pronto / porção"],
];

/** Sugestão de NCM para um produto: { ncm, st, rotulo } ou null quando não dá para adivinhar. */
export function sugerirNcm(nome, categoria = "") {
  const n = ` ${tirarAcento(nome)} `;
  for (const [re, ncm, st, rotulo] of REGRAS) if (re.test(n)) return { ncm, st, rotulo };
  const c = ` ${tirarAcento(categoria)} `;
  for (const [re, ncm, st, rotulo] of POR_CATEGORIA) if (re.test(c)) return { ncm, st, rotulo };
  return null;
}

export { tirarAcento };
