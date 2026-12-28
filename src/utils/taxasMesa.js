// Taxa de serviço (os 10% do garçom) e cover da mesa.
//
// Nem toda casa cobra, e quem cobra nem sempre cobra: os 10% são opcionais por lei, o cliente pode
// dizer que não paga, e o cover costuma valer só nas noites de música. Por isso tudo aqui liga e
// desliga: na loja (configuracoes/taxas) e na mesa, uma conta de cada vez.
//
// configuracoes/loja.servicoCover = {
//   servico: { ligado: false, pct: 10, para: "dividir" },
//   cover:   { ligado: false, valor: 0, horario: { de: "20:00", ate: "02:00", dias: [4,5,6] } },
// }
// Fica no mesmo documento das taxas da maquininha porque o cliente do QR Code também o lê: quem
// pede pelo celular na mesa precisa saber que a casa cobra os 10% e o cover.
// mesas/<n>.pessoas    = quantas sentaram (o cover é por pessoa)
// mesas/<n>.semServico = true  -> esta conta não leva os 10%
// mesas/<n>.semCover   = true  -> esta conta não leva o cover
import { noHorario } from "./horario";
import { totalDe, valorDoDesconto } from "./itensMesa";

/**
 * De quem é a taxa de serviço quando mais de um garçom atendeu a mesa.
 *
 * Não existe resposta certa: depende do combinado da casa. Em lugar que trabalha em dupla,
 * dividir é justo; em lugar onde cada um toma conta das suas mesas, a taxa é de quem tomou conta.
 * Por ser dinheiro de gente, quem escolhe é o dono, e o padrão é dividir, que não tira de ninguém.
 */
export const SERVICO_PARA = {
  dividir: "Dividir entre quem atendeu",
  fechou: "Quem fechou a conta",
  abriu: "Quem abriu a mesa",
};

export const TAXAS_PADRAO = {
  servico: { ligado: false, pct: 10, para: "dividir" },
  cover: { ligado: false, valor: 0, horario: { de: "", ate: "", dias: [] } },
};

const dinheiro = (v) => Math.round((Number(v) || 0) * 100) / 100;

/** Lê o que veio do banco sem confiar: número torto não pode virar cobrança torta. */
export function lerServicoCover(doc) {
  const s = doc?.servico || {};
  const c = doc?.cover || {};
  const pct = Number(s.pct);
  const valor = Number(c.valor);
  return {
    servico: {
      ligado: s.ligado === true,
      pct: Number.isFinite(pct) && pct > 0 && pct <= 100 ? pct : 10,
      para: SERVICO_PARA[s.para] ? s.para : "dividir",
    },
    cover: {
      ligado: c.ligado === true,
      valor: Number.isFinite(valor) && valor > 0 ? dinheiro(valor) : 0,
      horario: {
        de: String(c.horario?.de || ""),
        ate: String(c.horario?.ate || ""),
        dias: Array.isArray(c.horario?.dias) ? c.horario.dias.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6) : [],
      },
    },
  };
}

/** O cover vale neste momento? Sem horário marcado, vale sempre que estiver ligado. */
export function coverAgora(taxas, agora = new Date()) {
  if (!taxas?.cover?.ligado || !(taxas.cover.valor > 0)) return false;
  const dentro = noHorario(taxas.cover.horario, agora);
  return dentro === null ? true : dentro;
}

/**
 * A conta inteira, em ordem: itens, desconto, 10% e cover.
 * Os 10% caem sobre o que foi consumido já com o desconto, e NÃO sobre o cover — cover é couvert,
 * não é serviço do garçom. Somar os dois juntos cobraria serviço em cima do cover.
 */
export function contaDaMesa({ itens, base, desconto, taxas, pessoas, semServico, semCover, agora = new Date() }) {
  const subtotal = dinheiro(base === undefined ? totalDe(itens) : base);
  const descontoValor = valorDoDesconto(desconto, subtotal);
  const consumo = dinheiro(subtotal - descontoValor);
  const t = taxas || TAXAS_PADRAO;

  const servicoLigado = t.servico?.ligado === true && semServico !== true;
  const servico = servicoLigado ? dinheiro((consumo * Number(t.servico.pct || 0)) / 100) : 0;

  // Mesa que ninguém contou vale 1 pessoa: cobra 1 cover em vez de nenhum. Esquecer de contar
  // custava o cover da mesa inteira, calado. Zero de propósito (o garçom baixou até 0) continua
  // zero — só a ausência do número é que vira 1.
  const n = pessoas === null || pessoas === undefined || pessoas === "" ? 1 : Math.max(0, Math.floor(Number(pessoas) || 0));
  const coverLigado = coverAgora(t, agora) && semCover !== true && n > 0;
  const cover = coverLigado ? dinheiro(t.cover.valor * n) : 0;

  return {
    subtotal,
    desconto: descontoValor,
    consumo,
    servico,
    servicoPct: servicoLigado ? Number(t.servico.pct || 0) : 0,
    cover,
    coverPessoas: coverLigado ? n : 0,
    coverValor: coverLigado ? t.cover.valor : 0,
    total: dinheiro(consumo + servico + cover),
  };
}

/** "Serviço (10%)" e "Cover (4 x R$ 5,00)", para a tela e para a impressão. */
export function linhasExtras(conta) {
  const linhas = [];
  if (conta.servico > 0) linhas.push({ nome: `Serviço (${String(conta.servicoPct).replace(".", ",")}%)`, valor: conta.servico });
  if (conta.cover > 0)
    linhas.push({
      nome: `Cover (${conta.coverPessoas} x R$ ${conta.coverValor.toFixed(2).replace(".", ",")})`,
      valor: conta.cover,
    });
  return linhas;
}
