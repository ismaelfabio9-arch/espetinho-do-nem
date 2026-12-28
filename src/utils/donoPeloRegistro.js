// Quem cuidou de uma venda que não guardou o aparelho.
//
// O sistema só começou a gravar "qual aparelho fechou a mesa" em 27/12/2025. As vendas de antes
// disso não têm dono, e o relatório por funcionário jogava todas num bloco só.
//
// O registro, porém, guardou o aparelho de CADA ação, inclusive da linha que encerrou a mesa.
// Então dá para recuperar: achar no registro a linha que encerrou aquela mesa naquele horário e
// usar o aparelho dela.
//
// É dedução, não carimbo. Por isso a venda recuperada sai marcada com deduzida: true, para a tela
// avisar o dono — num relatório de dinheiro, um palpite calado é pior que um buraco visível.

import { ehConta } from "./quem";

const limpo = (v) => String(v ?? "").trim();
const mesaDe = (x) => limpo(x?.mesa);
const horaDe = (iso) => {
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? null : t;
};

const FECHOU = /^(encerrou a mesa|mesa fechada)/i;
const ABRIU = /^abriu a mesa/i;

/** Quanto o horário da venda pode diferir do horário da linha do registro. */
export const TOLERANCIA_MS = 5 * 60 * 1000;

// O id solto que o celular sorteia para si não identifica ninguém: venda que só tem isso continua
// sem dono, e por isso é procurada no registro.
const temDono = (v) =>
  Boolean(limpo(v?.fechadaPorNome) || ehConta(v?.fechadaPor) ||
    (Array.isArray(v?.atendentesAparelhos) && v.atendentesAparelhos.some(ehConta)) ||
    (Array.isArray(v?.atendentes) && v.atendentes.length));

/**
 * Preenche o dono das vendas que não têm, usando o registro.
 *
 * Só mexe em venda sem dono nenhum: onde o sistema carimbou, o carimbo manda.
 */
export function completarPeloRegistro(vendas = [], linhas = []) {
  const porMesa = new Map();
  for (const l of linhas || []) {
    const m = mesaDe(l);
    const t = horaDe(l?.em);
    if (!m || t === null) continue;
    if (!porMesa.has(m)) porMesa.set(m, []);
    porMesa.get(m).push({ t, acao: limpo(l.acao), por: limpo(l.por), porNome: limpo(l.porNome) });
  }
  for (const lista of porMesa.values()) lista.sort((a, b) => a.t - b.t);

  return (vendas || []).map((v) => {
    if (temDono(v)) return v;
    const lista = porMesa.get(mesaDe(v));
    const fim = horaDe(v?.fechadaEm || v?.finalizadoEm);
    if (!lista || fim === null) return v;

    // A linha que encerrou esta mesa: a mais perto do horário do fechamento.
    let fechou = null;
    for (const l of lista) {
      if (!FECHOU.test(l.acao)) continue;
      const perto = Math.abs(l.t - fim);
      if (perto <= TOLERANCIA_MS && (!fechou || perto < Math.abs(fechou.t - fim))) fechou = l;
    }
    if (!fechou) return v;

    // Quem mexeu nesta mesa entre a abertura e o fechamento. Sem horário de abertura, vale a
    // abertura mais recente antes do fechamento: é onde este atendimento começou.
    let inicio = horaDe(v?.abertaEm);
    if (inicio === null) {
      const aberturas = lista.filter((l) => ABRIU.test(l.acao) && l.t <= fechou.t);
      inicio = aberturas.length ? aberturas[aberturas.length - 1].t : fechou.t;
    }
    // Fora o fechamento: encerrar a conta não é atender a mesa, senão o caixa vira garçom de
    // todas elas. Quem fechou já está em fechadaPor.
    const doTrecho = lista.filter((l) => l.t >= inicio && l.t <= fechou.t && !FECHOU.test(l.acao));
    // Quem abriu a mesa, para o caixa poder perguntar à pessoa certa o que aconteceu com a conta.
    const abriu = doTrecho.find((l) => ABRIU.test(l.acao)) || null;
    const aparelhos = [...new Set(doTrecho.map((l) => l.por).filter(Boolean))].slice(0, 8);
    const nomes = [...new Set(doTrecho.map((l) => l.porNome).filter(Boolean))].slice(0, 8);

    return {
      ...v,
      deduzida: true,
      ...(aparelhos.length ? { atendentesAparelhos: aparelhos } : {}),
      ...(nomes.length ? { atendentes: nomes } : {}),
      ...(fechou.por ? { fechadaPor: fechou.por } : {}),
      ...(fechou.porNome ? { fechadaPorNome: fechou.porNome } : {}),
      ...(abriu?.por ? { abertaPor: abriu.por } : {}),
      ...(abriu?.porNome ? { abertaPorNome: abriu.porNome } : {}),
    };
  });
}
