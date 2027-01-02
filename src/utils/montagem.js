// Montagem do prato (almoço): o que vem no prato, as escolhas (feijão preto, salada…) e o que vai a mais.
// Fica no próprio produto (campo "montagem") e é a mesma regra no garçom, no QR Code da mesa e no
// servidor (worker/mesas.ts na IFTech), que confere os preços de novo.
//
// montagem = { vem: ["Arroz", "Feijão", "Salada", "Farofa"],
//              escolhas: [{ nome: "Feijão", opcoes: ["Carioca", "Preto", "Macassar"] }],
//              extras: [{ nome: "Ovo", preco: 2 }] }
// escolha feita = { tirar: ["Farofa"], escolhas: { "Feijão": "Preto" }, extras: ["Ovo"] }

export function temMontagem(produto) {
  const m = produto?.montagem;
  return !!m && ((m.vem || []).length > 0 || (m.escolhas || []).length > 0 || (m.extras || []).length > 0);
}

/** Escolha inicial: tudo o que vem no prato, a 1ª opção de cada escolha e nada a mais. */
export function escolhaPadrao(produto) {
  const m = produto?.montagem || {};
  const escolhas = {};
  (m.escolhas || []).forEach((g) => {
    // Recheios "pelo tamanho" começam vazios: o cliente escolhe (ou toca em Misto).
    if (g.maxDe || g.livre) escolhas[g.nome] = [];
    else if ((g.opcoes || []).length) escolhas[g.nome] = g.opcoes[0];
  });
  return { tirar: [], escolhas, extras: [], outros: [], obs: "" };
}

const baixa = (s) => String(s || "").trim().toLowerCase();
const semAcento = (s) => baixa(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/**
 * Tirou do prato o item que dá nome à escolha (tirou "Salada" → some a escolha "Salada"; tirou
 * "Feijão" → some "Feijão"): a escolha não vale mais, nem no nome nem no preço (igual no servidor).
 */
export function grupoCortado(grupo, tirar) {
  const g = semAcento(grupo?.nome);
  return !!g && (tirar || []).some((v) => semAcento(v) === g);
}

/** A escolha sem as opções dos grupos cortados (é o que vai para o pedido). */
export function limparEscolha(produto, escolha) {
  const m = produto?.montagem || {};
  const escolhas = { ...(escolha?.escolhas || {}) };
  (m.escolhas || []).forEach((g) => {
    if (grupoCortado(g, escolha?.tirar)) delete escolhas[g.nome];
    // Opcional (acompanhamentos, molhos) sem nada marcado: não vai.
    else if (g.livre && !escolhidas(escolhas[g.nome]).length) delete escolhas[g.nome];
  });
  return { ...escolha, escolhas };
}

/** "Peito empanado — feijão preto, salada verdura, sem farofa, + ovo" (igual no servidor). */
export function nomeMontado(produto, escolha) {
  const m = produto?.montagem || {};
  const partes = [];
  (m.escolhas || []).forEach((g) => {
    const ops = escolhidas(escolha?.escolhas?.[g.nome]);
    if (!ops.length || grupoCortado(g, escolha?.tirar)) return;
    const op = ops.length > 2 ? `${ops.slice(0, -1).join(", ")} e ${ops[ops.length - 1]}` : ops.join(" e ");
    partes.push(baixa(op).includes(baixa(g.nome)) ? baixa(op) : `${baixa(g.nome)} ${baixa(op)}`);
  });
  (m.vem || []).forEach((v) => {
    if ((escolha?.tirar || []).includes(v)) partes.push(`sem ${baixa(v)}`);
  });
  (m.extras || []).forEach((e) => {
    if ((escolha?.extras || []).includes(e.nome)) partes.push(`+ ${baixa(e.nome)}`);
  });
  // O que o garçom pôs na hora (fora da lista) e a observação livre.
  (escolha?.outros || []).forEach((o) => partes.push(`+ ${baixa(o.nome)}`));
  const obs = limparObs(escolha?.obs);
  if (obs) partes.push(`obs: ${obs}`);
  return partes.length ? `${produto.nome} — ${partes.join(", ")}` : produto.nome;
}

/**
 * O que foi escolhido num grupo, sempre em lista. Grupo de 1 opção guarda texto ("Preto"); grupo de
 * "até N" (ex.: "Patê (até 2)") guarda a lista (["Frango", "Atum"]).
 */
export const escolhidas = (v) => (Array.isArray(v) ? v.map(String) : typeof v === "string" && v ? [v] : []);
/** Quantas opções o grupo deixa escolher (1, ou o "até N" do cadastro). */
export const maxDoGrupo = (g) => Math.max(1, Math.min(6, Number(g?.max) || 1));
/** O número no nome da opção ("6 sabores" → 6); null quando não tem. */
export const numeroDe = (t) => {
  const n = parseInt(String(t || "").match(/\d+/)?.[0], 10);
  return Number.isFinite(n) && n > 0 ? n : null;
};
/**
 * Quantas o cliente escolhe neste grupo agora. Grupo "pelo tamanho" (maxDe: "Tamanho"): o número do tamanho
 * escolhido (maxPor do cadastro, ou o número do nome: "10 sabores" → até 10). Os outros: o "até N". Igual no servidor.
 */
export function maxNaEscolha(g, escolhas) {
  // Pizza meio a meio: até 2 outros sabores (pizza de até 3 sabores), ou nenhum: inteira.
  if (g?.meio) return 2;
  // Acompanhamentos e molhos (livre): quantos quiser, nenhum também.
  if (g?.livre) return Math.max(1, Math.min(20, (g.opcoes || []).length));
  if (!g?.maxDe) return maxDoGrupo(g);
  const tam = escolhidas(escolhas?.[g.maxDe])[0];
  // O número que o dono pôs em cada tamanho (açaí 300 ml = 3); sem ele, o número do nome (6 sabores = 6).
  const n = Number(g.maxPor?.[tam]) > 0 ? Number(g.maxPor[tam]) : numeroDe(tam);
  return Math.max(1, Math.min(20, n || 1));
}
/** Sorteia n opções do grupo (o "Misto"). */
export function sortear(opcoes, n) {
  const l = [...(opcoes || [])];
  for (let i = l.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [l[i], l[j]] = [l[j], l[i]];
  }
  return l.slice(0, Math.max(0, n));
}
/** Soma do que as opções escolhidas acrescentam no preço. */
// Meio a meio: cobra a pizza mais cara (a maior diferença), não a soma dos sabores. Igual no servidor.
export const precoDoGrupo = (g, v) => (g?.meio ? Math.max(0, ...escolhidas(v).map((op) => precoOpcao(g, op))) : escolhidas(v).reduce((s, op) => s + precoOpcao(g, op), 0));

/**
 * Os preços para mostrar no card, como no cardápio impresso: Normal R$ 22 · Artesanal R$ 26, ou Pequeno R$ 5 ·
 * Médio R$ 10 · Grande R$ 16. Vem da 1ª escolha que muda o preço (até 4 opções); null quando o preço é um só.
 */
export function precosDoCardapio(produto) {
  if (!cobraEscolhas(produto)) return null;
  const g = (produto?.montagem?.escolhas || []).find((x) => maxDoGrupo(x) === 1 && (x.opcoes || []).length >= 2 && (x.opcoes || []).length <= 4 && x.opcoes.some((o) => precoOpcao(x, o) > 0));
  if (!g) return null;
  const base = Number(produto.preco || 0);
  return g.opcoes.map((o) => ({ nome: o, preco: Math.round((base + precoOpcao(g, o)) * 100) / 100 }));
}

/**
 * Escolha que define o produto (o tamanho do peixe, 300 ml ou 500 ml do açaí): fica em cima na hora de pedir,
 * antes do "vem no prato". As outras (tipo de feijão, recheios, molhos) ficam depois.
 */
export function ehEscolhaDeTamanho(g) {
  if (!g || g.livre || g.maxDe || maxDoGrupo(g) !== 1) return false;
  const ops = g.opcoes || [];
  return ops.some((o) => precoOpcao(g, o) > 0) || /tamanh|por[cç][aã]o|peso/i.test(g.nome || "") || ops.some((o) => /pequen|m[eé]di[oa]|grande|fam[ií]lia|^\s*[PMG]\s*$|\d+\s*(ml|l|g|kg|cm)\b/i.test(o));
}

/** Quanto a opção escolhida acrescenta (ex.: recheio de carne de sol +3, tamanho 500 ml +6). */
export function precoOpcao(grupo, opcao) {
  const v = Number(grupo?.precos?.[opcao]);
  return Number.isFinite(v) && v > 0 ? v : 0;
}

/** A opção com preço soma no preço. No prato, a escolha normalmente não tem preço (tipo de feijão, salada);
 *  só tem quando o dono põe quanto custa a mais (ex.: tamanho do peixe: Médio + R$ 5). */
// eslint-disable-next-line no-unused-vars
export function cobraEscolhas(produto) {
  return true;
}

export function precoMontado(produto, escolha) {
  const m = produto?.montagem || {};
  const extras = (m.extras || []).filter((e) => (escolha?.extras || []).includes(e.nome));
  const outros = (escolha?.outros || []).reduce((s, o) => s + (Number(o.preco) || 0), 0);
  const opcoes = !cobraEscolhas(produto) ? 0 : (m.escolhas || []).reduce((s, g) => s + (grupoCortado(g, escolha?.tirar) ? 0 : precoDoGrupo(g, escolha?.escolhas?.[g.nome])), 0);
  return Math.round((Number(produto.preco || 0) + extras.reduce((s, e) => s + Number(e.preco || 0), 0) + outros + opcoes) * 100) / 100;
}

/** Observação livre: uma linha curta, sem símbolos estranhos (igual no servidor). */
export function limparObs(t) {
  // eslint-disable-next-line no-control-regex
  return String(t || "").replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
}

// ---------- edição em Produtos (texto simples) ----------

const valorDe = (t) => {
  const v = Number(String(t || "0").replace(",", ".").replace(/[^\d.]/g, ""));
  return Number.isFinite(v) ? Math.round(v * 100) / 100 : 0;
};
const real = (v) => String(v).replace(".", ",");

/** "Queijo, Carne de sol = 4,50, Frango = 2" → ["Queijo", "Carne de sol = 4,50", "Frango = 2"] (a vírgula do preço não separa). */
function opcoesDaLinha(t) {
  const out = [];
  String(t || "").split(",").forEach((parte) => {
    const p = parte.trim();
    if (!p) return;
    if (/^\d{1,2}$/.test(p) && out.length && /=\s*\d+$/.test(out[out.length - 1])) out[out.length - 1] += "," + p;
    else out.push(p);
  });
  return out;
}

/** Texto → montagem. "Vem: Arroz, Feijão" / escolhas "Feijão: Carioca, Preto" / a mais "Ovo = 2". */
export function lerMontagem({ vem, escolhas, extras }) {
  const lista = (t) => String(t || "").split(",").map((s) => s.trim()).filter(Boolean);
  const m = {
    vem: lista(vem).slice(0, 12),
    escolhas: String(escolhas || "")
      .split("\n")
      .map((linha) => {
        const i = linha.indexOf(":");
        // "Patê (até 2): Frango, Atum…" → o cliente escolhe até 2.
        const bruto = i < 0 ? linha : linha.slice(0, i);
        const ate = bruto.match(/\(\s*at[eé]\s*(\d)\s*\)/i);
        const max = ate ? Math.max(1, Math.min(6, Number(ate[1]))) : 1;
        const nome = bruto.replace(/\(\s*at[eé]\s*\d\s*\)/i, "");
        const opcoes = [];
        const precos = {};
        opcoesDaLinha(i < 0 ? "" : linha.slice(i + 1)).slice(0, 12).forEach((op) => {
          const [n, v] = op.split("=");
          const nomeOp = (n || "").trim();
          if (!nomeOp || opcoes.includes(nomeOp)) return;
          opcoes.push(nomeOp);
          const valor = valorDe(v);
          if (valor > 0) precos[nomeOp] = valor;
        });
        return { nome: nome.trim(), opcoes, ...(Object.keys(precos).length ? { precos } : {}), ...(max > 1 ? { max: Math.min(max, opcoes.length || max) } : {}) };
      })
      .filter((g) => g.nome && g.opcoes.length)
      .slice(0, 6),
    extras: String(extras || "")
      .split("\n")
      .map((linha) => {
        const [nome, preco] = linha.split("=");
        return { nome: (nome || "").trim(), preco: valorDe(preco) };
      })
      .filter((e) => e.nome)
      .slice(0, 12),
  };
  return m.vem.length || m.escolhas.length || m.extras.length ? m : null;
}

export function textoMontagem(m) {
  return {
    vem: (m?.vem || []).join(", "),
    escolhas: (m?.escolhas || [])
      .map((g) => `${g.nome}${maxDoGrupo(g) > 1 ? ` (até ${maxDoGrupo(g)})` : ""}: ${(g.opcoes || []).map((o) => (precoOpcao(g, o) ? `${o} = ${real(precoOpcao(g, o))}` : o)).join(", ")}`)
      .join("\n"),
    extras: (m?.extras || []).map((e) => `${e.nome} = ${real(e.preco)}`).join("\n"),
  };
}

/** Bebidas para sugerir depois do prato (as primeiras das categorias de bebida). */
/** Categoria de bebida pelo nome (Sucos, Refrigerantes, Cervejas, Águas, Doses, Drinks…). */
export const ehCategoriaDeBebida = (nome) =>
  /suco|refri|bebida|[aá]gua|cerveja|drink|dose|quartinho|vinho|chopp?|energ|caipi|whisk|vodka|cacha|refresco|lata|long.?neck|garrafa/i.test(String(nome || ""));

/**
 * Bebidas para oferecer junto do prato: TODAS as bebidas do cardápio (sucos, refrigerantes,
 * cervejas, água…), na ordem das categorias, cada uma com o nome da categoria em "grupo".
 */
export function sugestoesBebida(categorias) {
  return (categorias || [])
    .filter((c) => ehCategoriaDeBebida(c.categoria))
    .flatMap((c) => (c.itens || []).map((i) => ({ ...i, grupo: c.categoria })));
}

/** Modelo pronto para pratos de almoço. */
export const MONTAGEM_ALMOCO = {
  vem: ["Arroz", "Feijão", "Salada", "Farofa"],
  escolhas: [
    { nome: "Feijão", opcoes: ["Carioca", "Preto", "Macassar"] },
    { nome: "Salada", opcoes: ["Verdura", "Vinagrete", "Maionese"] },
  ],
  extras: [
    { nome: "Ovo", preco: 2 },
    { nome: "Batata frita", preco: 6 },
  ],
};

/** Categoria de prato de almoço ("Pratos do dia", "Prato feito (PF)", "Executivos"…). */
export const ehCategoriaDePrato = (categoria) => /prato|\bpf\b|executivo|marmita|refei/i.test(String(categoria || ""));

/**
 * Lojas que já existiam antes da montagem: os pratos sem montagem nenhuma (campo ainda não existe)
 * ganham o modelo de almoço. Quem tirou a montagem de propósito tem o campo como null e não é mexido.
 * Devolve os produtos que precisam ser gravados.
 */
export function pratosSemMontagem(lista) {
  // Só produto antigo (de antes do cadastro por tipo, sem "tipo"): o novo fica como o dono deixou.
  return lista.filter((p) => p.montagem === undefined && !p.tipo && p.ativo !== false && ehCategoriaDePrato(p.categoria));
}

/** Emoji da categoria na faixa do pedido rápido. */
export function emojiCategoria(categoria) {
  if (/prato feito|pf/i.test(categoria)) return "🍽️";
  if (/prato/i.test(categoria)) return "🍛";
  if (/acompanha/i.test(categoria)) return "🍚";
  if (/suco/i.test(categoria)) return "🧃";
  if (/refri|água|agua|bebida/i.test(categoria)) return "🥤";
  if (/cerveja/i.test(categoria)) return "🍺";
  if (/sobremesa|doce/i.test(categoria)) return "🍮";
  if (/brinquedo/i.test(categoria)) return "🧸";
  return "🍴";
}

// ---------- tipo do produto ----------
// prato   = almoço: o que vem no prato (tira), escolhas e o que vai a mais
// simples = bebida, sobremesa, doce: só nome e preço
// sabor   = picolé, sorvete, suco: o cliente escolhe o sabor
// recheio = tapioca, cuscuz, açaí, pastel: recheio ou tamanho, cada opção com o seu preço
// Nomes pelo que acontece na hora do pedido (o id não muda: é o que fica gravado no produto).
export const TIPOS = [
  { id: "simples", emoji: "🥤", nome: "Pronto, sem perguntar nada", exemplo: "Refrigerante, água, sobremesa, salgado: um toque e já entra no pedido", botao: "⚙️ Opções", titulo: "" },
  { id: "sabor", emoji: "🍦", nome: "Escolhe o sabor", exemplo: "Suco, picolé, sorvete: pergunta o sabor", botao: "🍦 Sabores", titulo: "Escolher o sabor" },
  { id: "recheio", emoji: "🌮", nome: "Escolhe tamanho ou recheio", exemplo: "Pastel, açaí, tapioca, porção P, M ou G: cada opção com o seu preço", botao: "🌮 Escolhas, recheios e tamanhos", titulo: "Escolher" },
  { id: "prato", emoji: "🍛", nome: "Prato que se monta", exemplo: "Prato do dia, PF, marmita: tira o que não quer e escolhe o feijão", botao: "🍽️ Montagem do prato", titulo: "Montar o prato" },
  { id: "lanche", emoji: "🍔", nome: "Lanche com adicionais", exemplo: "Hambúrguer, cachorro-quente: tira ingredientes e põe adicionais", botao: "🍔 O que vem e adicionais", titulo: "Montar o lanche" },
];
export const tipoInfo = (id) => TIPOS.find((t) => t.id === id) || TIPOS.find((t) => t.id === "lanche");

/** Tipo do produto. Produtos antigos (sem o campo): com montagem = prato; sem = simples. */
export function tipoDe(produto) {
  if (TIPOS.some((t) => t.id === produto?.tipo)) return produto.tipo;
  return temMontagem(produto) ? "prato" : "simples";
}

/** Tipo sugerido pelo nome da categoria (o dono pode trocar). */
export function tipoPelaCategoria(categoria) {
  const c = String(categoria || "");
  if (ehCategoriaDePrato(c)) return "prato";
  if (/hamb|burg|lanche|sandu|baguet|cachorro|hot.?dog|misto|\bx-/i.test(c)) return "lanche";
  if (/picol|sorvet|geladinho|din.?din|suco|vitamina|milk.?shake/i.test(c)) return "sabor";
  if (/tapioca|cuscuz|crepe|recheado|pastel|a[cç]a[ií]|panqueca|beiju|batat|fritas|por[cç][aã]o|por[cç][oõ]es/i.test(c)) return "recheio";
  return "simples";
}

/** Modelo pronto de cada tipo (o dono troca os nomes e os preços). */
export const MODELOS = {
  prato: MONTAGEM_ALMOCO,
  // Hambúrguer: o que vem (o cliente tira: "sem cebola") e os adicionais. Só aparece se o dono tocar em "Usar o exemplo".
  lanche: { vem: ["Pão", "Hambúrguer", "Queijo", "Alface", "Tomate", "Molho da casa"], escolhas: [], extras: [{ nome: "Bacon", preco: 4 }, { nome: "Ovo", preco: 2 }, { nome: "Cheddar", preco: 3 }] },
  simples: null,
  sabor: { vem: [], escolhas: [{ nome: "Sabor", opcoes: ["Coco", "Morango", "Chocolate", "Limão"] }], extras: [] },
  recheio: {
    vem: [],
    escolhas: [{ nome: "Recheio", opcoes: ["Queijo", "Frango", "Carne de sol"], precos: { Frango: 2, "Carne de sol": 4 } }],
    extras: [{ nome: "Queijo a mais", preco: 2 }],
  },
};

/** Abre a janela de escolha? Prato só com "Montar o prato" ligado; sabor e recheio sempre (precisa escolher). */
export function abreEscolha(produto, montarLigado) {
  if (!temMontagem(produto)) return false;
  return montarLigado || tipoDe(produto) !== "prato";
}

/** As escolhas do prato montado em lista curta: "Marmita P", "Feijão preto", "sem Cebola", "+ Ovo", "Obs.: pouco sal". */
export function detalhesMontagem(m) {
  if (!m) return [];
  // A outra metade da pizza vai no nome ("Pizza ½ Calabresa + ½ Frango"), não como se fosse um adicional.
  const esc = Object.entries(m.escolhas || {}).filter(([k]) => k !== "Meio a meio com").map(([, v]) => v).flatMap((v) => (Array.isArray(v) ? v : v ? [v] : []));
  return [...esc, ...(m.tirar || []).map((t) => `sem ${t}`), ...(m.extras || []).map((e) => `+ ${e}`), ...(m.outros || []).map((o) => `+ ${o.nome}`), ...(m.obs ? [`Obs.: ${m.obs}`] : [])];
}

/**
 * Pizza meio a meio: o nome já diz as duas metades ("Pizza ½ Calabresa + ½ Frango c/ catupiry"), para a
 * cozinha não ler a outra metade como um adicional. Sem meio a meio: "" (usa o nome normal).
 */
export function nomeMeioAMeio(item) {
  const v = item?.montagem?.escolhas?.["Meio a meio com"];
  const outras = (Array.isArray(v) ? v : v ? [v] : []).map((x) => String(x).trim()).filter(Boolean);
  if (!outras.length) return "";
  const base = String(item?.nomeBase || String(item?.nome || "").split(" — ")[0]).trim();
  const pizza = /^pizzas?\b/i.test(base) ? "Pizza " : "";
  // Duas metades: ½ + ½; três sabores: ⅓ + ⅓ + ⅓. A fração fica colada no sabor (espaço que não quebra).
  const f = outras.length > 1 ? "⅓" : "½";
  return pizza + [nomeDaMetade(base), ...outras].map((x) => `${f}\u00a0${x}`).join(" + ");
}

/** "2× Guisado de boi (Marmita M, Sem feijão, + Ovo)": o item como a dona lê no registro. */
export function textoDoItem(i) {
  const det = detalhesMontagem(i?.montagem);
  const kg = Number(i?.pesoKg) > 0 ? ` (${Number(i.pesoKg).toFixed(3).replace(".", ",")} kg)` : "";
  return `${Number(i?.qtd || i?.quantidade || 0)}× ${nomeMeioAMeio(i) || i?.nomeBase || i?.nome || ""}${kg}${det.length ? ` (${det.join(", ")})` : ""}`;
}

/** Nome do prato e o que vem nele, um por linha: { nome: "Guisado de boi", detalhes: ["Marmita P", "Feijão preto"] }. */
export function partesDoItem(item) {
  const [nomeLido, ...doNome] = String(item?.nome || "").split(" — ");
  const det = detalhesMontagem(item?.montagem);
  const detalhes = (det.length || nomeMeioAMeio(item) ? det : doNome.join(" — ").split(/,\s*(?![^()]*\))/)).filter(Boolean).map((d) => d.charAt(0).toUpperCase() + d.slice(1));
  // Self-service: o peso da balança e o preço do quilo aparecem embaixo do nome.
  const kg = Number(item?.pesoKg);
  if (kg > 0) {
    const peso = `${kg.toFixed(3).replace(".", ",")} kg${Number(item?.precoKg) > 0 ? ` × R$ ${Number(item.precoKg).toFixed(2).replace(".", ",")} o kg` : ""}`;
    return { nome: item?.nomeBase || nomeLido, detalhes: [peso, ...(det.length ? detalhes : [])] };
  }
  return { nome: nomeMeioAMeio(item) || item?.nomeBase || nomeLido, detalhes };
}

// ---------- pizza meio a meio ----------
// O produto de pizza ganha a escolha "Meio a meio com" (opcional): os outros sabores da mesma categoria.
// Cobra o preço da pizza mais cara: a outra metade soma a diferença quando é mais cara. Não fica gravado no
// produto: é montado na hora, aqui e no servidor (worker/mesas.ts na IFTech), com a mesma regra.
export const GRUPO_MEIO = "Meio a meio com";

/** Pizza (categoria com "pizza" no nome) faz meio a meio, a não ser que o dono desligue no produto. */
export const fazMeioAMeio = (p) => p?.meioAMeio === true || (p?.meioAMeio !== false && /pizza/i.test(String(p?.categoria || "")));

/** "Pizza Calabresa" → "Calabresa" (o nome da metade, sem repetir "pizza"). */
export function nomeDaMetade(nome) {
  const n = String(nome || "").trim();
  return n.replace(/^pizzas?\s+(de\s+)?/i, "").trim() || n;
}

const podeSerMetade = (p) => !!p && p.ativo !== false && p.foraHoje !== true && p.porKg !== true && fazMeioAMeio(p);

/** A escolha "Meio a meio com" de uma pizza, a partir das outras pizzas da mesma categoria. */
export function grupoMeio(produto, irmas) {
  const base = Number(produto?.preco) || 0;
  const opcoes = [];
  const precos = {};
  (irmas || []).forEach((o) => {
    if (!podeSerMetade(o) || o.id === produto.id || o.categoria !== produto.categoria) return;
    if (o.aConsultar === true && !(Number(o.preco) > 0)) return;
    const nome = nomeDaMetade(o.nome);
    if (!nome || opcoes.includes(nome)) return;
    opcoes.push(nome);
    const dif = Math.round(((Number(o.preco) || 0) - base) * 100) / 100;
    if (dif > 0) precos[nome] = dif;
  });
  return opcoes.length ? { nome: GRUPO_MEIO, opcoes, precos, livre: true, meio: true } : null;
}

/** A lista de produtos com o meio a meio pronto nas pizzas (para pedir: garçom, QR Code e cardápio online). */
export function comMeioAMeio(produtos) {
  const lista = produtos || [];
  return lista.map((p) => {
    if (!podeSerMetade(p)) return p;
    const g = grupoMeio(p, lista);
    if (!g) return p;
    const m = p.montagem || {};
    // Pizza sem tipo e sem montagem viraria "prato" (que só abre com Montar o prato ligado): fica "lanche".
    const tipo = p.tipo || (temMontagem(p) ? tipoDe(p) : "lanche");
    return { ...p, tipo, montagem: { vem: [], extras: [], ...m, escolhas: [...(m.escolhas || []).filter((x) => x.nome !== GRUPO_MEIO), g] } };
  });
}

/**
 * O grupo de escolha que vale como "sabor" para o estoque: o primeiro de escolha única com duas
 * opções ou mais. Grupo livre, de quantidade ou que deixa marcar vários não serve - ali a pessoa
 * monta o prato, não escolhe de qual tem no freezer.
 */
export function grupoDeSabor(produto) {
  return (produto?.montagem?.escolhas || []).find(
    (g) => g && !g.livre && !g.maxDe && !(Number(g.max) > 1) && (g.opcoes || []).filter((o) => String(o ?? "").trim()).length >= 2
  ) || null;
}

/** Id do estoque de um sabor. Sempre o mesmo para o mesmo nome, mesmo com acento ou espaço a mais. */
export const idSabor = (produtoId, opcao) =>
  `${produtoId}__${String(opcao ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;

/** Os sabores de um produto, para contar um por um. Lista vazia quando o produto não tem grupo de sabor. */
/**
 * Embalagem e descartável não são comida: entram na ficha e baixam do estoque, mas o cliente não
 * escolhe nem tira. Perguntar "quer a embalagem da marmita?" não faz sentido para quem pede, e o
 * que ele desmarcasse ainda sairia impresso como "Sem embalagem marmita P" na comanda.
 */
export const ehEmbalagem = (nome) => /^\s*embalagem\b|descart[áa]ve(l|is)\b/i.test(String(nome ?? ""));

/** O que vem no prato e o cliente pode tirar: comida, sem embalagem nem descartável. */
export const vemParaOCliente = (m) => (m?.vem || []).filter((v) => !ehEmbalagem(v));

export function saboresDoProduto(produto) {
  const g = grupoDeSabor(produto);
  if (!g || !produto?.id) return [];
  const vistos = new Set();
  return (g.opcoes || [])
    .map((o) => String(o ?? "").trim())
    .filter((nome) => {
      if (!nome) return false;
      const id = idSabor(produto.id, nome);
      if (vistos.has(id)) return false;
      vistos.add(id);
      return true;
    })
    .map((nome) => ({ nome, id: idSabor(produto.id, nome), grupo: g.nome }));
}

/**
 * Esse sabor acabou? Só diz que sim quando a loja controla o sabor, isto é, quando existe linha
 * dele na Quantidade do dia. Sabor sem linha nenhuma continua à venda, como sempre foi.
 */
export const saborEsgotado = (estoque, produtoId, opcao) => {
  const d = estoque?.[idSabor(produtoId, opcao)];
  return !!d && d.minimo !== undefined && Number(d.quantidade || 0) <= 0;
};

/**
 * O produto inteiro só sai do cardápio quando TODOS os sabores são controlados e todos zeraram.
 * Faltando linha para algum sabor, o produto fica, porque aquele sabor pode ter de sobra.
 */
/**
 * O produto acabou? A regra normal é: só vale para produto controlado, isto é, que alguém pôs um
 * mínimo na tela de estoque. Produto sem mínimo não é controlado e continua à venda, mesmo em zero.
 *
 * porQuantidade (pedido da Kit Burger, por loja): zerou, acabou. Vale também para o produto cujo
 * estoque nasceu sozinho de uma venda, que não tem mínimo nenhum e por isso nunca esgotava.
 */
export function produtoEsgotado(estoque, produto, { porSabor = false, porQuantidade = false, venderZerado = false } = {}) {
  // A loja que vende com o estoque zerado não esconde nada por contagem: nem por mínimo, nem por
  // quantidade, nem por sabor. Quem tira do ar é a mão, em Cardápio de hoje.
  if (venderZerado) return false;
  if (porSabor && produtoEsgotadoPorSabor(estoque, produto)) return true;
  const d = estoque?.[produto?.id];
  if (!d) return false;
  if (d.minimo !== undefined) return Number(d.quantidade || 0) <= 0;
  return porQuantidade && Number(d.quantidade || 0) <= 0;
}

export function produtoEsgotadoPorSabor(estoque, produto) {
  const sabores = saboresDoProduto(produto);
  if (!sabores.length) return false;
  const controlados = sabores.filter((s) => estoque?.[s.id] && estoque[s.id].minimo !== undefined);
  if (controlados.length !== sabores.length) return false;
  return controlados.every((s) => Number(estoque[s.id].quantidade || 0) <= 0);
}

/**
 * De qual linha do estoque sai este item vendido: a do sabor que o cliente escolheu quando a loja
 * conta por sabor, senão a do produto, como sempre foi.
 */
export function idEstoqueDoItem(item, produto, porSabor) {
  if (!item?.produtoId) return "";
  if (!porSabor) return item.produtoId;
  const g = grupoDeSabor(produto);
  const esc = g ? item?.montagem?.escolhas?.[g.nome] : null;
  const op = Array.isArray(esc) ? esc[0] : esc;
  return op ? idSabor(item.produtoId, String(op)) : item.produtoId;
}
