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

const ABRIU = /^abriu a mesa/i;
const FECHOU = /^(encerrou a mesa|mesa fechada no encerramento)/i;

/**
 * Cada vez que a mesa abriu e fechou é um atendimento, e vira um cartão próprio.
 *
 * Uma mesa boa é usada cinco vezes num sábado, com cinco clientes diferentes. Juntar tudo num
 * cartão só embolava os nomes: a Mesa 16 aparecia com seis pessoas, e não dava para saber quem
 * atendeu o cliente das 18h. Separando, a pergunta "quem foi a mesa 16 daquele horário" tem
 * resposta.
 *
 * O que vem antes do primeiro "Abriu a mesa" vira um atendimento à parte: ou o dia começou com a
 * mesa já aberta, ou o período escolhido corta o começo. Jogar fora seria esconder movimento.
 */
export function atendimentos(linhas = []) {
  const porMesaId = new Map();
  for (const l of linhas) {
    if (!ehDeMesa(l)) continue;
    const mesa = String(l.mesa).trim();
    if (!porMesaId.has(mesa)) porMesaId.set(mesa, []);
    porMesaId.get(mesa).push(l);
  }

  const todos = [];
  for (const [mesa, cruas] of porMesaId) {
    // A lista chega da mais nova para a mais velha; a história se lê do começo para o fim.
    const ordenadas = [...cruas].sort((a, b) => String(a.em).localeCompare(String(b.em)));
    let atual = null;
    const guarda = () => { if (atual && atual.linhas.length) todos.push(atual); };
    for (const l of ordenadas) {
      const acao = String(l.acao || "");
      if (!atual || ABRIU.test(acao)) {
        guarda();
        atual = { mesa, linhas: [], de: String(l.em || ""), ate: "", fechada: false, total: null };
      }
      atual.linhas.push(l);
      if (FECHOU.test(acao)) {
        atual.ate = String(l.em || "");
        atual.fechada = true;
        atual.total = Number(l.valor || 0) || null;
      }
    }
    guarda();
  }
  for (const a of todos) a.ultimaEm = a.linhas.length ? String(a.linhas[a.linhas.length - 1].em || "") : "";
  return todos.sort((a, b) => String(b.ultimaEm).localeCompare(String(a.ultimaEm)));
}

/** Quem mexeu no atendimento, sem repetir, na ordem em que aparecem. */
export function quemMexeu(grupo, quemFez = () => "") {
  const vistos = [];
  for (const l of grupo?.linhas || []) {
    const nome = String(quemFez(l) || "").trim();
    if (nome && !vistos.includes(nome)) vistos.push(nome);
  }
  return vistos;
}

/** "18:10 → agora" / "12:59 → 13:29". */
export function faixaDeHorario(a, fuso) {
  const de = horaDe(a?.de, fuso);
  return a?.fechada ? `${de} → ${horaDe(a.ate, fuso)}` : `${de} → agora`;
}

/**
 * Fica o atendimento inteiro quando QUALQUER linha dele serve, não só as linhas que servem.
 *
 * Procurando "feijoada" aparecia a feijoada sendo tirada às 20:22 e nada mais: a linha que botou
 * a feijoada naquela mesa sumia junto com o resto. Ver a retirada sem ver quem botou, e a que
 * horas, não responde nada — e era exatamente o que o dono precisava saber.
 */
export function atendimentosQueServem(todos = [], serve = () => true) {
  return (todos || []).filter((a) => (a?.linhas || []).some((l) => serve(l)));
}
