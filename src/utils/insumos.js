// Estoque de matéria-prima (insumos) com baixa automática pela ficha técnica.
//
// - insumos/<id>: { nome, unidade: "kg" | "L" | "un", quantidade, minimo, custo (R$ por unidade), ativo }
//   A quantidade fica na unidade do insumo (kg, litro ou unidade). Não zera ao encerrar o dia
//   (o estoque por produto, "estoque/", é o do dia e continua como era).
// - fichas/<produtoId>: { itens: [{ insumoId, qtd }] } — quanto de cada insumo vai em 1 unidade do
//   produto, na unidade do insumo (300 g de carne = 0,3 kg).
//   variaPor (opcional): o ingrediente que muda com uma escolha do produto (ex.: o peixe pelo tamanho):
//   { grupo: "Tamanho", opcoes: ["Pequeno", "Médio", "Grande"], itens: [{ insumoId, qtd: { Pequeno: 0.2, … } }] }.
//   Cada opção usa os itens de sempre + a quantidade dela; sem opção escolhida, vale a 1ª.
//   Cada linha (de sempre ou do variaPor) pode ter:
//     se: quando a linha sai — { grupo, opcoes, padrao } (escolheu uma dessas: Feijão preto/mulato;
//         padrao: se vale no prato de sempre, com a 1ª opção do grupo — para o custo e a saída de prato pronto),
//         { vem } (não tirou: Picles) ou { extra } (pediu a mais: Ovo). Sem "se": sai sempre.
//     passa: insumoId que recebe a quantidade quando a linha não sai (sem feijão → os gramas vão para o arroz).
// - insumosMov/<id>: histórico { insumoId, nome, tipo: "venda" | "compra" | "perda" | "contagem",
//   qtd (com sinal), antes?, depois?, valor?, motivo?, em, por? }
// Só a equipe lê essas coleções (o cardápio do cliente não vê custo nem receita).
//
// A baixa acontece quando a venda é FECHADA (conta paga / pedido finalizado), com increment()
// no Firestore: dois caixas fechando ao mesmo tempo não se atrapalham.
import { addDoc, collection, doc, getDoc, increment, serverTimestamp, updateDoc, writeBatch } from "../firestore";
import { db } from "../firebase";
import { L } from "../loja";
import { nomeProduto, qtdConsumo, qtdItem } from "./tipoVenda";
import { registrar } from "./registro";
import { textoDoItem } from "./montagem";

export const UNIDADES = [
  { id: "kg", nome: "kg", sub: "g", fator: 1000, nomeLongo: "quilo" },
  { id: "L", nome: "litro", sub: "ml", fator: 1000, nomeLongo: "litro" },
  { id: "un", nome: "unidade", sub: "un", fator: 1, nomeLongo: "unidade" },
];
/**
 * Unidade de um id ("kg") ou de um ingrediente. Ingrediente comprado por unidade que diz quanto tem cada uma
 * (óleo: 1 un = 900 ml; ketchup: 1 un = 1000 g; caixa: 1 un = 20 und) é digitado na ficha e nos preparos
 * nessa medida: 30 ml = 0,033 un; 1 und = 0,05 un.
 * "und" é de propósito diferente de "un": "un" é o que a loja compra (a caixa) e "und" o que ela usa
 * (o picolé), senão o estoque mostraria "1,5 un" e "30 un" com a mesma palavra para coisas diferentes.
 */
export const unidadeDe = (id) => {
  if (id && typeof id === "object") {
    const u = UNIDADES.find((x) => x.id === id.unidade) || UNIDADES[2];
    const c = Number(id.conteudo);
    return u.id === "un" && c > 0 ? { ...u, sub: id.conteudoSub === "g" ? "g" : id.conteudoSub === "und" ? "und" : "ml", fator: c, porUnidade: true } : u;
  }
  return UNIDADES.find((u) => u.id === id) || UNIDADES[2];
};
const r3 = (v) => Math.round(v * 1000) / 1000;
const r6 = (v) => Math.round(v * 1e6) / 1e6;

/** 1,5 kg / 300 g / 12 un, para mostrar. */
export function mostrarQtd(qtd, unidade) {
  const u = unidadeDe(unidade);
  const n = Number(qtd || 0);
  if (u.fator > 1 && Math.abs(n) < 1 && n !== 0) return `${Math.round(n * u.fator).toLocaleString("pt-BR")} ${u.sub}`;
  return `${r3(n).toLocaleString("pt-BR", { maximumFractionDigits: 3 })} ${u.id}`;
}

/** Quantidade da ficha digitada em g / ml / un → unidade do insumo (kg / L / un). */
export const daFicha = (valor, unidade) => {
  const u = unidadeDe(unidade);
  const v = Number(String(valor || "").replace(",", ".")) / u.fator;
  // 30 ml de uma garrafa de 900 ml = 0,033333 un: com 3 casas o centavo sairia errado.
  return u.porUnidade ? Math.round(v * 1e6) / 1e6 : r3(v);
};
/** Unidade do insumo → g / ml / un para editar a ficha. */
export const paraFicha = (qtd, unidade) => Math.round(Number(qtd || 0) * unidadeDe(unidade).fator * 100) / 100;

/**
 * Rendimento: quanto sobra do que foi comprado depois de pronto ou limpo (frango grelhado, peixe sem espinha,
 * alface limpa). 0,7 = de 1 kg cru sobram 700 g prontos. Sem informar = 1 (não perde).
 * Na ficha a quantidade é a do PRONTO (150 g de frango grelhado): o custo usa o preço do pronto e o estoque
 * baixa o cru que foi gasto (150 g ÷ 0,7 = 214 g).
 */
const rendeValido = (v) => {
  const r = Number(v);
  // Menos de 150 g prontos de 1 kg não acontece com comida: foi a porcentagem no campo dos gramas
  // ("70" pensando em 70%). Vale como 700 g.
  if (r > 0 && r < 0.15) return Math.min(1, Math.round(r * 10 * 1000) / 1000);
  // Arroz, feijão e macarrão crescem cozinhando (1 kg cru vira ~3 kg): até 5 kg.
  return r > 0 && r <= 5 ? r : 1;
};
/**
 * Preparos do ingrediente: o mesmo filé de frango cru vira assado (de 1 kg sobram 564 g), grelhado, cozido…
 * insumos/<id>.preparos: [{ id, nome, rende }]. Na ficha, cada linha diz o preparo (linha.preparo); sem preparo,
 * vale o "perde no preparo" do ingrediente (rendimento) ou nada.
 */
/**
 * O preparo de uma linha da ficha. Sem escolher, vale o preparo padrão do ingrediente (o primeiro da lista):
 * o arroz que tem "Arroz branco" entra nos pratos já com o custo do pronto. "cru" = usa cru de propósito.
 */
export const PREPARO_CRU = "cru";
export const preparoPadrao = (ins) => (ins?.preparos || [])[0] || null;
export const preparoDe = (ins, preparo) => {
  if (preparo === PREPARO_CRU) return null;
  const lista = ins?.preparos || [];
  return (preparo && lista.find((p) => p.id === preparo)) || lista[0] || null;
};
/** Preparo pelo nome do prato: o prato tem todas as palavras do preparo ("Estrogonofe" ↔ "Estrogonofe de frango"). */
const PALAVRAS_VAZIAS = new Set(["de", "da", "do", "das", "dos", "com", "e", "a", "o", "ao", "na", "no"]);
const palavras = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !PALAVRAS_VAZIAS.has(w));
/** O prato tem todas as palavras do preparo no nome ("Filé grelhado" ↔ "Filé de frango grelhado"). */
export const pratoDoPreparo = (prato, preparo) => {
  const p = palavras(preparo);
  const n = new Set(palavras(prato));
  return p.length > 0 && p.every((w) => n.has(w));
};

/** Preparo (não o padrão) que o nome do prato pede, ou null. */
export const preparoPeloPrato = (ins, prato) => (ins?.preparos || []).slice(1).find((p) => pratoDoPreparo(prato, p.nome)) || null;
/** Embalagem e descartáveis (marmita, talher, sacola…): custo do prato, mas não é ingrediente. */
const DESCARTAVEL = /embalag|marmit|quentinh|isopor|talher|garfo|colher|faca|sacol|saquinh|guardanapo|copo|canudo|tampa|caixa de pizza|caixa p\/|pote|kit /i;
export const ehDescartavel = (ins) => !!ins && (ins.descartavel === true || (ins.descartavel !== false && DESCARTAVEL.test(String(ins.nome || "").normalize("NFD").replace(/[\u0300-\u036f]/g, ""))));
/** Ingredientes que já vão dentro do preparo de outra linha do prato (óleo e cebola do guisado): contar de novo dobra o custo. */
export function jaNoPreparo(linhas, todos) {
  const dentro = new Map();
  for (const l of linhas) {
    const p = preparoDe(todos[l.insumoId], l.preparo);
    for (const it of p?.itens || []) if (!dentro.has(it.insumoId)) dentro.set(it.insumoId, p.nome);
  }
  return linhas.filter((l) => dentro.has(l.insumoId)).map((l) => ({ insumoId: l.insumoId, preparo: dentro.get(l.insumoId) }));
}
/** "rende 70%" quando perde peso; "rende 2,9 vezes" quando cresce (porcentagem nunca passa de 100%). */
export const textoRende = (r) => (r > 1 ? `rende ${String(Math.round(r * 10) / 10).replace(".", ",")} vezes` : `rende ${Math.round(r * 100)}%`);
export const rendimentoDe = (ins, preparo) => {
  const p = preparoDe(ins, preparo);
  return p ? rendeValido(p.rende) : rendeValido(ins?.rendimento);
};
/**
 * O que vai no preparo (óleo, tempero, alho…) para cada 1 kg (litro) CRU: preparo.itens [{ insumoId, qtd }] na unidade
 * de cada ingrediente. Custo disso por kg cru (com os preços de agora quando tem a lista de ingredientes; sem ela,
 * o valor guardado quando o preparo foi salvo).
 */
export function custoItensDoPreparo(ins, preparo, todos) {
  const p = preparoDe(ins, preparo);
  if (!p || !(p.itens || []).length) return 0;
  if (!todos) return Number(p.custoItens) > 0 ? Number(p.custoItens) : 0;
  return p.itens.reduce((t, it) => {
    const i = todos[it.insumoId];
    return t + (typeof i?.custo === "number" ? Number(it.qtd || 0) * i.custo : 0);
  }, 0);
}
/**
 * Gás, energia e aluguel não entram aqui: já estão nas despesas do mês, que o sistema reparte nos pratos
 * ("conta da loja"). Somar de novo no preparo contaria duas vezes. O campo "extra" antigo fica ignorado.
 */
export const extraDoPreparo = () => 0;
/**
 * Preço de 1 unidade do ingrediente já pronto:
 *   (compra do cru + óleo/tempero do preparo, por kg cru) ÷ quanto sobra pronto + outros custos por kg pronto.
 * null sem preço.
 */
export const custoPronto = (ins, preparo, todos) =>
  typeof ins?.custo === "number" ? (ins.custo + custoItensDoPreparo(ins, preparo, todos)) / rendimentoDe(ins, preparo) + extraDoPreparo(ins, preparo) : null;
/** "Filé de frango (assado)". */
export const nomeComPreparo = (ins, preparo) => {
  const p = preparoDe(ins, preparo);
  return p ? `${ins?.nome || "Ingrediente"} (${String(p.nome).toLowerCase()})` : ins?.nome || "Ingrediente";
};

/** Opção da escolha que muda a quantidade (ex.: "Grande"); sem opção válida, a 1ª. */
export function opcaoDaVaria(ficha, opcao) {
  const ops = ficha?.variaPor?.opcoes || [];
  return opcao && ops.includes(opcao) ? opcao : ops[0] || null;
}

/** Ingredientes de 1 unidade numa opção: os de sempre + o que muda com a escolha (ex.: 300 g de peixe no Médio). */
export function itensDaOpcao(ficha, opcao) {
  const base = itensJuntos(ficha);
  const v = ficha?.variaPor;
  if (!v || !(v.itens || []).length) return base;
  const op = opcaoDaVaria(ficha, opcao);
  const extra = (v.itens || []).map((it) => ({ insumoId: it.insumoId, qtd: Number(it.qtd?.[op] || 0), ...(it.se ? { se: it.se } : {}), ...(it.passa ? { passa: it.passa } : {}), ...(it.preparo ? { preparo: it.preparo } : {}) })).filter((x) => x.insumoId && x.qtd > 0);
  // Ingrediente que está nos de sempre E no que muda com o tamanho: vale só o do tamanho (não conta duas vezes).
  const doTamanho = new Set((v.itens || []).map((it) => it.insumoId));
  return [...base.filter((it) => !doTamanho.has(it.insumoId)), ...extra];
}

/**
 * A linha da ficha sai neste prato? m = a montagem do item vendido ({ escolhas, tirar, extras }).
 * Sem montagem (custo do prato, saída de um prato pronto): o prato de sempre, sem os "a mais".
 */
export function linhaSai(linha, m) {
  const se = linha?.se;
  if (!se) return true;
  if (se.extra) return !!m && (m.extras || []).includes(se.extra);
  // Prato de sempre: a regra de escolha guarda se vale com a 1ª opção do grupo (padrao).
  if (!m) return se.grupo ? se.padrao !== false : true;
  if (se.vem) return !(m.tirar || []).includes(se.vem);
  if (se.grupo) {
    const v = m.escolhas?.[se.grupo];
    const l = Array.isArray(v) ? v : v ? [v] : [];
    // Grupo sem resposta: sai, a não ser que o grupo foi tirado do prato (tirou a "Salada").
    if (!l.length) return !(m.tirar || []).includes(se.grupo);
    return l.some((o) => (se.opcoes || []).includes(o));
  }
  return true;
}

/**
 * O que sai de verdade numa montagem: a linha que não sai não conta; se tiver "passa", a quantidade dela
 * vai para o outro ingrediente (sem feijão → mais arroz). Junta o mesmo ingrediente numa linha só.
 */
export function itensMontados(lista, m) {
  // O mesmo ingrediente em preparos diferentes (frango assado e frango cozido) fica separado: cada um rende diferente.
  const soma = new Map();
  const por = (id, q, preparo) => {
    if (!id || !(q > 0)) return;
    const k = `${id}|${preparo || ""}`;
    const a = soma.get(k);
    soma.set(k, { insumoId: id, qtd: r6((a?.qtd || 0) + q), ...(preparo ? { preparo } : {}) });
  };
  (lista || []).forEach((l) => {
    const q = Number(l.qtd || 0);
    if (linhaSai(l, m)) por(l.insumoId, q, l.preparo);
    else if (l.passa) por(l.passa, q);
  });
  return [...soma.values()];
}

/** Custo de cada opção da escolha que muda a quantidade: [{ opcao, custo }] (null sem essa escolha). */
export function custosPorOpcao(ficha, insumosPorId) {
  const v = ficha?.variaPor;
  if (!v || !(v.itens || []).length || !(v.opcoes || []).length) return null;
  return v.opcoes.map((opcao) => ({ opcao, custo: custoDaFicha(ficha, insumosPorId, opcao) }));
}

/** Custo de 1 unidade do produto pela ficha (null se faltar preço de algum insumo). Com tamanho: o da opção (sem opção, a 1ª). */
export function custoDaFicha(ficha, insumosPorId, opcao) {
  const itens = itensMontados(itensDaOpcao(ficha, opcao), null);
  if (!itens.length) return null;
  let total = 0;
  for (const it of itens) {
    const ins = insumosPorId[it.insumoId];
    if (!ins || typeof ins.custo !== "number") return null;
    total += Number(it.qtd || 0) * custoPronto(ins, it.preparo, insumosPorId);
  }
  return Math.round(total * 100) / 100;
}

/**
 * Lista única de ingredientes do produto. Fichas salvas quando havia ingredientes por recheio/adicional
 * (opcoes) entram juntas na lista (sem repetir o mesmo ingrediente): nada fica escondido na conta.
 */
export function itensJuntos(ficha) {
  const out = [...(ficha?.itens || [])];
  (ficha?.opcoes || []).forEach((o) => (o.itens || []).forEach((it) => {
    if (it?.insumoId && !out.some((x) => x.insumoId === it.insumoId)) out.push(it);
  }));
  return out;
}

/** O que sai do estoque em 1 unidade vendida: com tamanho, o do tamanho que o cliente escolheu. */
export function itensDaVenda(ficha, item, noLocal = false) {
  const grupo = ficha?.variaPor?.grupo;
  const esc = grupo ? item?.montagem?.escolhas?.[grupo] : null;
  // soFora: linha que só sai do estoque quando NÃO é para comer no local (copo de plástico, sacola,
  // marmita). Comendo na mesa, ela não conta.
  const linhas = itensDaOpcao(ficha, Array.isArray(esc) ? esc[0] : esc).filter((l) => !(noLocal && l?.soFora));
  return itensMontados(linhas, item?.montagem || null);
}

/** Soma o que cada insumo gasta nos itens vendidos: { insumoId: qtd }. */
/** O que cada venda usa, linha por linha, com o preparo (para tirar do estoque o cru certo). */
export function consumoDetalhado(itens, fichas, noLocal = false) {
  const out = [];
  (itens || []).forEach((item) => {
    const usados = itensDaVenda(fichas[item.produtoId], item, noLocal);
    const q = qtdConsumo(item);
    usados.forEach((it) => {
      if (it.insumoId && Number(it.qtd) > 0) out.push({ insumoId: it.insumoId, qtd: r6(Number(it.qtd) * q), preparo: it.preparo || null });
    });
  });
  return out;
}

export function consumoDosItens(itens, fichas) {
  const out = {};
  (itens || []).forEach((item) => {
    const ficha = fichas[item.produtoId];
    const usados = itensDaVenda(ficha, item);
    if (!usados.length) return;
    const q = qtdConsumo(item);
    usados.forEach((it) => {
      if (!it.insumoId || !(Number(it.qtd) > 0)) return;
      out[it.insumoId] = r3((out[it.insumoId] || 0) + Number(it.qtd) * q);
    });
  });
  return out;
}

/**
 * Venda fechada: tira do estoque de insumos o que a ficha técnica de cada produto usa e avisa quando
 * um insumo chega no mínimo. Nunca lança erro (a venda já foi registrada; falhar aqui não pode travar o caixa).
 */
/**
 * Por que algo da ficha NÃO saiu numa venda: escolheu outra opção, o cliente tirou, foi para outro ingrediente;
 * e o "a mais" que o cliente pediu. Para o registro da dona.
 */
export function notasDaVenda(itens, fichas, nomeDe) {
  const notas = [];
  (itens || []).forEach((item) => {
    const ficha = fichas[item.produtoId];
    const prod = nomeProduto(item);
    if (!ficha) {
      if (item.produtoId) notas.push(`${prod}: sem ficha de ingredientes, não baixou nada do estoque`);
      return;
    }
    const m = item?.montagem || null;
    const grupo = ficha?.variaPor?.grupo;
    const esc = grupo ? m?.escolhas?.[grupo] : null;
    itensDaOpcao(ficha, Array.isArray(esc) ? esc[0] : esc).forEach((l) => {
      const se = l.se;
      if (!se || !m) return;
      const sai = linhaSai(l, m);
      if (se.extra) {
        if (sai) notas.push(`${prod}: pediu a mais ${se.extra} → saiu ${nomeDe(l.insumoId)}`);
        return;
      }
      if (sai) return;
      const v = se.grupo ? m.escolhas?.[se.grupo] : null;
      const porque = se.grupo ? `escolheu ${[].concat(v || []).join(", ") || "outra opção"}` : `cliente tirou ${se.vem}`;
      notas.push(`${prod}: ${nomeDe(l.insumoId)} não saiu (${porque})${l.passa ? ` → a quantidade foi para ${nomeDe(l.passa)}` : ""}`);
    });
  });
  return [...new Set(notas)];
}

/**
 * Tira do estoque o que a venda gastou. noLocal: o pedido foi comido no local (mesa), e então as
 * linhas marcadas "só fora do local" não saem. Não mexe no "origem", que o relatório usa.
 */
export async function baixarInsumos(itens, origem = "venda", noLocal = false) {
  return moverInsumos(itens, origem, noLocal, -1);
}

/**
 * Devolve ao estoque o que uma venda tinha gasto, quando o pedido é reaberto. Conta exatamente a
 * mesma coisa que a baixa, com o sinal trocado, para não sobrar nem faltar.
 */
export async function estornarInsumos(itens, noLocal = false) {
  return moverInsumos(itens, "estorno", noLocal, 1);
}

/** sinal -1 tira do estoque (venda), +1 devolve (pedido reaberto). */
async function moverInsumos(itens, origem = "venda", noLocal = false, sinal = -1) {
  try {
    const ids = [...new Set((itens || []).map((i) => i.produtoId).filter(Boolean))];
    if (!ids.length) return {};
    const fichas = {};
    await Promise.all(
      ids.map(async (id) => {
        const s = await getDoc(doc(db, ...L(), "fichas", id)).catch(() => null);
        if (s?.exists()) fichas[id] = s.data();
      })
    );
    const detalhe = consumoDetalhado(itens, fichas, noLocal);
    const insumoIds = [...new Set(detalhe.map((d) => d.insumoId))];
    if (!insumoIds.length) {
      const semFicha = notasDaVenda(itens, fichas, (id) => id);
      if (semFicha.length) registrar({ area: "comida", acao: "Venda sem baixa", texto: (itens || []).map((i) => `${qtdItem(i)}× ${nomeProduto(i)}`).join(", "), detalhes: semFicha });
      return {};
    }
    const antes = {};
    await Promise.all(
      insumoIds.map(async (id) => {
        const s = await getDoc(doc(db, ...L(), "insumos", id)).catch(() => null);
        if (s?.exists()) antes[id] = s.data();
      })
    );
    // A ficha diz o pronto; do estoque sai o cru (com a perda de cada preparo: assado, cozido…)
    // e o que vai no preparo (óleo, tempero) pelo cru gasto.
    const consumo = {};
    for (const d of detalhe) {
      const ins = antes[d.insumoId];
      if (!ins) continue;
      const cru = d.qtd / rendimentoDe(ins, d.preparo);
      consumo[d.insumoId] = r3((consumo[d.insumoId] || 0) + cru);
      for (const it of preparoDe(ins, d.preparo)?.itens || []) if (it.insumoId && Number(it.qtd) > 0) consumo[it.insumoId] = r6((consumo[it.insumoId] || 0) + Number(it.qtd) * cru);
    }
    const doPreparo = Object.keys(consumo).filter((id) => !antes[id]);
    await Promise.all(
      doPreparo.map(async (id) => {
        const s = await getDoc(doc(db, ...L(), "insumos", id)).catch(() => null);
        if (s?.exists()) antes[id] = s.data();
      })
    );
    insumoIds.push(...doPreparo.filter((id) => antes[id]));
    const batch = writeBatch(db);
    const agora = new Date().toISOString();
    const nomes = (itens || []).map(textoDoItem).join(", ").slice(0, 280);
    for (const id of insumoIds) {
      if (!antes[id]) continue;
      batch.update(doc(db, ...L(), "insumos", id), { quantidade: increment(sinal * consumo[id]), atualizadoEm: agora });
      batch.set(doc(collection(db, ...L(), "insumosMov")), { insumoId: id, nome: antes[id].nome || "", tipo: origem, qtd: sinal * consumo[id], motivo: nomes, em: agora, criadoEm: serverTimestamp() });
    }
    await batch.commit();
    // Registro da dona: o que saiu, o que não saiu e por quê (busca o nome também do que não saiu).
    const citados = [...new Set(Object.values(fichas).flatMap((f) => [...itensJuntos(f), ...(f.variaPor?.itens || [])].flatMap((l) => [l.insumoId, l.passa]).filter(Boolean)))].filter((id) => !antes[id]);
    const nomes2 = {};
    await Promise.all(
      citados.map(async (id) => {
        const s = await getDoc(doc(db, ...L(), "insumos", id)).catch(() => null);
        if (s?.exists()) nomes2[id] = s.data().nome;
      })
    );
    const nomeDe = (id) => antes[id]?.nome || nomes2[id] || "ingrediente";
    registrar({
      area: "comida",
      acao: sinal > 0 ? "Pedido reaberto devolveu o estoque" : origem === "venda" ? "Venda baixou o estoque" : "Baixa do estoque",
      texto: nomes,
      detalhes: [
        ...insumoIds.filter((id) => antes[id]).map((id) => `${sinal > 0 ? "Voltou" : "Saiu"} ${antes[id].nome}: ${mostrarQtd(consumo[id], antes[id].unidade)}`),
        ...insumoIds.filter((id) => !antes[id]).map((id) => `Ingrediente apagado (${id}): não baixou`),
        ...notasDaVenda(itens, fichas, nomeDe),
      ],
    });
    // Aviso quando passa do mínimo (só na venda que cruzou a linha; devolver não faz acabar).
    for (const id of sinal > 0 ? [] : insumoIds) {
      const a = antes[id];
      if (!a) continue;
      const qa = Number(a.quantidade || 0);
      const qd = r3(qa - consumo[id]);
      const min = Number(a.minimo || 0);
      if (qa > min && qd <= min) {
        await addDoc(collection(db, ...L(), "notificacoes"), {
          tipo: "estoque",
          mensagem: qd <= 0 ? `${a.nome} acabou no estoque de matéria-prima` : `${a.nome} está acabando: ${mostrarQtd(qd, a.unidade)}`,
          produto: a.nome,
          lida: false,
          horario: agora,
          criadoEm: serverTimestamp(),
        }).catch(() => undefined);
      }
    }
    return consumo;
  } catch {
    return {};
  }
}

const brl = (v) => `R$ ${Number(v || 0).toFixed(2).replace(".", ",")}`;
/** Entrada de compra: soma no estoque e atualiza o custo pela média (estoque antigo + compra). */
/**
 * Entrada de compra: soma no estoque e atualiza o preço. modo "media": média do que já tinha com a compra
 * (o certo para o estoque); modo "ultimo": o preço desta compra (quando o preço muda muito, como a carne).
 * Guarda a última compra para mostrar ("5 kg por R$ 150,00 em 21/11").
 */
export async function entradaInsumo(insumo, qtd, valorPago, por, modo = "media") {
  const q = r3(Number(qtd || 0));
  if (!(q > 0)) throw new Error("quantidade");
  const valor = Math.round(Number(valorPago || 0) * 100) / 100;
  const custo = novoCustoCompra(insumo, q, valor, modo);
  const agora = new Date().toISOString();
  await updateDoc(doc(db, ...L(), "insumos", insumo.id), {
    quantidade: increment(q),
    ...(custo !== null ? { custo: Math.round(custo * 10000) / 10000 } : {}),
    ...(valor > 0 ? { ultimaCompra: { qtd: q, valor, em: agora, porUnidade: Math.round((valor / q) * 10000) / 10000 } } : {}),
    atualizadoEm: agora,
  });
  await addDoc(collection(db, ...L(), "insumosMov"), { insumoId: insumo.id, nome: insumo.nome, tipo: "compra", qtd: q, valor, em: agora, por: por || "", criadoEm: serverTimestamp() });
  const un = insumo.unidade === "un" ? "a unidade" : insumo.unidade === "L" ? "o litro" : "o quilo";
  registrar({
    area: "comida",
    acao: "Compra",
    texto: `${insumo.nome}: ${mostrarQtd(q, insumo.unidade)}${valor > 0 ? ` por ${brl(valor)}` : " (sem valor)"}`,
    valor: valor > 0 ? -valor : undefined,
    ...(custo !== null && custo !== insumo.custo ? { antes: typeof insumo.custo === "number" ? `${brl(insumo.custo)} ${un}` : "sem preço", depois: `${brl(custo)} ${un}${modo === "media" ? " (média)" : ""}` } : {}),
  });
}

/** Preço por unidade depois da compra (null quando não muda: compra sem valor). */
export function novoCustoCompra(insumo, q, valor, modo = "media") {
  const atual = Math.max(0, Number(insumo.quantidade || 0));
  const custoAtual = typeof insumo.custo === "number" ? insumo.custo : null;
  if (!(valor > 0) || !(q > 0)) return custoAtual;
  if (modo === "ultimo" || custoAtual === null || atual <= 0) return valor / q;
  return (atual * custoAtual + valor) / (atual + q);
}

/** Valor em R$ do que saiu/entrou num ajuste (pelo preço do insumo na hora). Negativo = prejuízo. */
function valorMov(insumo, qtdComSinal) {
  if (typeof insumo.custo !== "number") return {};
  return { valorAjuste: Math.round(qtdComSinal * insumo.custo * 100) / 100, custoNaHora: insumo.custo };
}

/** Perda (estragou, caiu, venceu) ou contagem (a quantidade real que tem na prateleira). */
export async function ajustarInsumo(insumo, tipo, qtd, motivo, por) {
  const q = r3(Number(qtd || 0));
  const agora = new Date().toISOString();
  const atual = Number(insumo.quantidade || 0);
  if (tipo === "perda") {
    if (!(q > 0)) throw new Error("quantidade");
    await updateDoc(doc(db, ...L(), "insumos", insumo.id), { quantidade: increment(-q), atualizadoEm: agora });
    await addDoc(collection(db, ...L(), "insumosMov"), { insumoId: insumo.id, nome: insumo.nome, tipo: "perda", qtd: -q, ...valorMov(insumo, -q), motivo: motivo || "", em: agora, por: por || "", criadoEm: serverTimestamp() });
    registrar({ area: "comida", acao: "Perda", texto: `${insumo.nome}: ${mostrarQtd(q, insumo.unidade)}`, valor: valorMov(insumo, -q).valorAjuste, motivo: motivo || "sem motivo informado" });
  } else {
    if (!(q >= 0)) throw new Error("quantidade");
    await updateDoc(doc(db, ...L(), "insumos", insumo.id), { quantidade: q, atualizadoEm: agora });
    await addDoc(collection(db, ...L(), "insumosMov"), { insumoId: insumo.id, nome: insumo.nome, tipo: "contagem", qtd: r3(q - atual), ...valorMov(insumo, q - atual), antes: atual, depois: q, motivo: motivo || "", em: agora, por: por || "", criadoEm: serverTimestamp() });
    const dif = r3(q - atual);
    registrar({
      area: "comida",
      acao: "Contagem",
      texto: `${insumo.nome}: ${dif === 0 ? "bateu" : dif < 0 ? `faltou ${mostrarQtd(-dif, insumo.unidade)}` : `sobrou ${mostrarQtd(dif, insumo.unidade)}`}`,
      antes: `sistema dizia ${mostrarQtd(atual, insumo.unidade)}`,
      depois: `contou ${mostrarQtd(q, insumo.unidade)}`,
      valor: valorMov(insumo, q - atual).valorAjuste,
      motivo: motivo || (dif < 0 ? "faltou sem explicação" : ""),
    });
  }
}

/**
 * Inventário: grava a contagem de vários insumos de uma vez. contagens = [{ insumo, qtd }].
 * Só grava o que mudou; devolve quantos mudaram.
 */
export async function inventario(contagens, por) {
  let mudou = 0;
  for (const { insumo, qtd } of contagens) {
    const q = r3(Number(qtd));
    if (!Number.isFinite(q) || q < 0) continue;
    if (r3(Number(insumo.quantidade || 0)) === q) continue;
    await ajustarInsumo(insumo, "contagem", q, "Inventário", por);
    mudou += 1;
  }
  return mudou;
}

/** Quantas unidades do produto dá para fazer com o estoque de hoje (null sem ficha). */
export function daParaQuantos(ficha, insumosPorId) {
  const itens = itensMontados(itensDaOpcao(ficha), null).filter((it) => Number(it.qtd) > 0);
  if (!itens.length) return null;
  let min = Infinity;
  let limitante = null;
  for (const it of itens) {
    const ins = insumosPorId[it.insumoId];
    if (!ins) return null;
    const n = Math.max(0, Math.floor((Number(ins.quantidade || 0) * rendimentoDe(ins, it.preparo) + 1e-9) / Number(it.qtd)));
    if (n < min) {
      min = n;
      limitante = ins.nome;
    }
  }
  return { quantos: min, limitante };
}

/**
 * Consumo médio por dia de cada insumo nas vendas dos últimos `dias` dias e em quantos dias acaba.
 * movs: insumosMov. Devolve { [insumoId]: { porDia, acabaEm } } (acabaEm null sem consumo).
 */
export function previsao(insumos, movs, dias = 14, agora = Date.now()) {
  const desde = new Date(agora - dias * 86400000).toISOString();
  const gasto = {};
  (movs || []).forEach((m) => {
    if (m.tipo !== "venda" || String(m.em) < desde) return;
    gasto[m.insumoId] = (gasto[m.insumoId] || 0) + Math.abs(Number(m.qtd || 0));
  });
  const out = {};
  (insumos || []).forEach((i) => {
    const porDia = (gasto[i.id] || 0) / dias;
    out[i.id] = { porDia: r3(porDia), acabaEm: porDia > 0 ? Math.max(0, Math.floor(Number(i.quantidade || 0) / porDia)) : null };
  });
  return out;
}

/**
 * Perdas em R$ no período (AAAA-MM-DD, horário do aparelho): o que foi lançado como perda e o que faltou
 * nas contagens. Sobra na contagem não vira lucro (só corrige o estoque).
 */
export function perdasNoPeriodo(movs, de, ate) {
  const dia = (iso) => {
    const d = new Date(iso);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  let perdas = 0;
  let faltas = 0;
  const lista = [];
  (movs || []).forEach((m) => {
    if (!m.em || typeof m.valorAjuste !== "number" || m.valorAjuste >= 0) return;
    const d = dia(m.em);
    if ((de && d < de) || (ate && d > ate)) return;
    if (m.tipo === "perda") perdas += -m.valorAjuste;
    else if (m.tipo === "contagem") faltas += -m.valorAjuste;
    else return;
    lista.push(m);
  });
  return { perdas: Math.round(perdas * 100) / 100, faltas: Math.round(faltas * 100) / 100, total: Math.round((perdas + faltas) * 100) / 100, lista: lista.sort((a, b) => String(b.em).localeCompare(String(a.em))) };
}

/** Alguém já preencheu esse campo em algum ingrediente? Só então a lista se parte em grupos. */
export const temCampo = (insumos, campo = "categoria") => (insumos || []).some((i) => String(i[campo] || "").trim());

/** Atalho para quem só quer saber de categoria. */
export const temCategoria = (insumos) => temCampo(insumos, "categoria");

/** Os jeitos de separar a lista de ingredientes, na ordem em que aparecem na tela. */
export const SEPARAR_POR = [
  { campo: "categoria", nome: "Tipo", vazio: "Sem categoria" },
  { campo: "fabricante", nome: "Fabricante", vazio: "Sem fabricante" },
];

/**
 * A lista de ingredientes em grupos: [["Carnes", [...]], ["", [...]]].
 * Com o campo vazio em todo mundo, devolve um grupo só, para a tela sair igual ao que sempre foi.
 * O grupo sem nome vai por último: é o que falta arrumar, não o começo da lista.
 */
export function porCategoria(insumos, campo = "categoria") {
  const lista = insumos || [];
  if (!temCampo(lista, campo)) return [["", lista]];
  const mapa = new Map();
  for (const i of lista) {
    const c = String(i[campo] || "").trim();
    if (!mapa.has(c)) mapa.set(c, []);
    mapa.get(c).push(i);
  }
  return [...mapa.entries()].sort((a, b) => (a[0] ? (b[0] ? a[0].localeCompare(b[0], "pt-BR") : -1) : 1));
}

/** Texto comparável: sem acento, minúsculo, sem espaço sobrando. Assim "cafe" acha "Café". */
export const semAcento = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

/**
 * Procura ingredientes pelo nome, pela categoria ou pelo fabricante. Cada palavra digitada
 * precisa aparecer em algum deles, em qualquer ordem. Busca vazia devolve a lista inteira.
 */
export function procurarInsumos(insumos, busca) {
  const q = semAcento(busca);
  if (!q) return insumos || [];
  const partes = q.split(/\s+/).filter(Boolean);
  return (insumos || []).filter((i) => {
    const alvo = semAcento(`${i.nome || ""} ${i.categoria || ""} ${i.fabricante || ""}`);
    return partes.every((p) => alvo.includes(p));
  });
}
