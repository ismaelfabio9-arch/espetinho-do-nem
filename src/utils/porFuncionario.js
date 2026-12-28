// Relatório por funcionário: o que cada um fez e quanto passou pela mão dele.
//
// Duas coisas diferentes, e misturá-las seria mentir:
//
//  - ATENDEU: o nome estava nos lançamentos daquela mesa. Dois garçons na mesma mesa contam os dois,
//    e a mesa aparece marcada como dividida — não dá para dizer quem fez quanto dela.
//  - RECEBEU: a pessoa fechou a conta. É dinheiro que entrou pela mão dela, por forma de pagamento.
//
// Quem atendeu nem sempre é quem recebeu. O relatório mostra as duas colunas, nunca uma só.
//
// Venda sem nome carimbado (de antes do carimbo existir, ou de celular sem nome) entra em
// "sem nome", nunca é escondida: sem isso a soma do relatório não bate com a do dia, e a dona pensa
// que sumiu dinheiro.
import { partesDaVenda } from "./conta";
import { ehConta } from "./quem";

const r2 = (v) => Math.round(Number(v || 0) * 100) / 100;
export const SEM_NOME = "sem nome";

const novo = (nome, aparelho = false) => ({ nome, aparelho, mesas: [], contas: 0, recebido: 0, formas: {}, divididas: 0, servico: 0, deduzidas: 0 });

/**
 * Os itens da mesa, juntados pelo nome: "2× Feijoada, 1× Batata Frita".
 *
 * A venda já guarda os itens desde sempre; o relatório só mostrava o total. Saber a mesa e a hora
 * não respondia "o que ele lançou nessa mesa", que é a pergunta de quem confere.
 */
export function itensDaMesa(venda) {
  const soma = new Map();
  for (const i of venda?.itens || []) {
    const nome = String(i?.nomeBase || i?.nome || "").trim();
    if (!nome) continue;
    soma.set(nome, (soma.get(nome) || 0) + (Number(i?.qtd) || 1));
  }
  return [...soma.entries()].map(([nome, qtd]) => ({ nome, qtd }));
}

/** A linha pronta: "2× Feijoada, 1× Batata Frita". Vazia quando a venda não guardou item. */
export function textoDosItens(venda) {
  return itensDaMesa(venda).map((i) => `${i.qtd}× ${i.nome}`).join(", ");
}

/**
 * O relatório de cada pessoa.
 *
 * nomeDoAparelho (conta de celular -> "Aparelho da equipe") é o que salva o relatório numa loja
 * onde quem fecha a conta é o notebook do caixa, onde ninguém digitou nome. Sem ele, 32 contas de
 * aparelhos diferentes viravam um bloco só chamado "sem nome", que é exatamente o amontoado que o
 * relatório existe para desfazer. O nome digitado continua vencendo o do aparelho: é melhor.
 */
export function relatorioPorFuncionario(vendas, servicoPara = "dividir", nomeDoAparelho = () => "") {
  const por = new Map();
  const pega = (nome, aparelho = false) => {
    const k = String(nome || "").trim() || SEM_NOME;
    if (!por.has(k)) por.set(k, novo(k, aparelho && k !== SEM_NOME));
    return por.get(k);
  };
  /** O nome digitado, senão o do aparelho. Devolve também de onde veio, para a tela avisar. */
  const quem = (digitado, conta) => {
    const d = String(digitado || "").trim();
    if (d) return { nome: d, aparelho: false };
    const a = ehConta(conta) ? String(nomeDoAparelho(conta) || "").trim() : "";
    return a ? { nome: a, aparelho: true } : { nome: SEM_NOME, aparelho: false };
  };

  for (const v of vendas || []) {
    const digitados = (Array.isArray(v?.atendentes) ? v.atendentes : []).map((n) => String(n).trim()).filter(Boolean);
    const contas = (Array.isArray(v?.atendentesAparelhos) ? v.atendentesAparelhos : []).map((n) => String(n).trim()).filter(ehConta);
    // Sem nome digitado, vale o aparelho: separa o notebook do caixa do celular da equipe.
    const quais = digitados.length
      ? digitados.map((n) => ({ nome: n, aparelho: false }))
      : contas.length
        ? [...new Map(contas.map((c) => [quem("", c).nome, quem("", c)])).values()]
        : [{ nome: SEM_NOME, aparelho: false }];
    const atendentes = quais.map((x) => x.nome);
    const dividida = atendentes.length > 1;
    for (const { nome, aparelho } of quais) {
      const p = pega(nome, aparelho);
      p.mesas.push({
        titulo: v?.titulo || (v?.mesa ? `Mesa ${v.mesa}` : "Pedido"),
        abertaEm: v?.abertaEm || null,
        fechadaEm: v?.fechadaEm || v?.finalizadoEm || null,
        total: r2(v?.total),
        dividida,
        com: dividida ? atendentes.filter((n) => n !== nome) : [],
        itens: textoDosItens(v),
      });
      if (dividida) p.divididas += 1;
    }

    // Quem fechou a conta recebeu o dinheiro, mesmo que não tenha atendido a mesa.
    const f = quem(v?.fechadaPorNome, v?.fechadaPor);
    const q = pega(f.nome, f.aparelho);
    q.contas += 1;
    if (v?.deduzida) q.deduzidas += 1;
    for (const parte of partesDaVenda(v)) {
      const forma = parte.forma || "Não informado";
      q.formas[forma] = r2((q.formas[forma] || 0) + Number(parte.valor || 0));
      q.recebido = r2(q.recebido + Number(parte.valor || 0));
    }

    // Os 10% são do garçom, não da casa: cada um vê quanto juntou, pelo combinado do dono.
    for (const [nome, valor] of Object.entries(servicoDaVenda(v, servicoPara, nomeDoAparelho))) {
      const dono = pega(nome, !digitados.includes(nome));
      dono.servico = r2(dono.servico + valor);
    }
  }

  // Quem mais recebeu primeiro; "sem nome" sempre por último, porque não é uma pessoa.
  return [...por.values()]
    .map((p) => ({ ...p, mesas: p.mesas.sort((a, b) => String(a.fechadaEm || "").localeCompare(String(b.fechadaEm || ""))) }))
    .sort((a, b) => {
      if (a.nome === SEM_NOME) return 1;
      if (b.nome === SEM_NOME) return -1;
      return b.recebido - a.recebido || a.nome.localeCompare(b.nome);
    });
}

/** "14:20 → 15:05" do atendimento de uma mesa; só o que existir. */
export function horarioDaMesa(m) {
  const h = (iso) => (iso ? new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "");
  const de = h(m?.abertaEm);
  const ate = h(m?.fechadaEm);
  if (de && ate) return `${de} → ${ate}`;
  return de || ate || "";
}

/**
 * De quem é a taxa de serviço de cada mesa, pelo que o dono escolheu.
 *
 * "dividir" reparte entre quem atendeu, em centavos inteiros, e a sobra vai para o primeiro: assim
 * a soma dos garçons bate exatamente com a taxa cobrada, sem centavo aparecendo ou sumindo.
 * "abriu" usa o primeiro da lista de quem atendeu, que é quem pegou a mesa.
 */
export function servicoDaVenda(venda, para = "dividir", nomeDoAparelho = () => "") {
  const total = Math.round((Number(venda?.taxaServico) || 0) * 100);
  if (total <= 0) return {};
  const limpo = (v) => String(v || "").trim();
  const doAparelho = (c) => limpo(nomeDoAparelho(c));
  const digitados = (Array.isArray(venda?.atendentes) ? venda.atendentes : []).map(limpo).filter(Boolean);
  // Sem nome digitado, a taxa fica com o aparelho: some do relatório seria pior que ficar no
  // "Aparelho da equipe", onde o dono ao menos sabe de onde veio e pode perguntar.
  const atendeu = digitados.length
    ? digitados
    : [...new Set((Array.isArray(venda?.atendentesAparelhos) ? venda.atendentesAparelhos : []).filter(ehConta).map(doAparelho).filter(Boolean))];
  const fechou = limpo(venda?.fechadaPorNome) || (ehConta(venda?.fechadaPor) ? doAparelho(venda?.fechadaPor) : "");

  if (para === "fechou") return fechou ? { [fechou]: total / 100 } : {};
  if (para === "abriu") return atendeu[0] ? { [atendeu[0]]: total / 100 } : {};

  const gente = atendeu.length ? atendeu : fechou ? [fechou] : [];
  if (!gente.length) return {};
  const parte = Math.floor(total / gente.length);
  const sobra = total - parte * gente.length;
  const centavos = {};
  gente.forEach((nome, i) => {
    centavos[nome] = (centavos[nome] || 0) + parte + (i === 0 ? sobra : 0);
  });
  return Object.fromEntries(Object.entries(centavos).map(([nome, c]) => [nome, c / 100]));
}
