// Recursos por loja (Central da Loja no Admin da IFTech). Todas as lojas rodam o mesmo sistema;
// o que muda de uma loja para outra fica em mesasLojas/<id>/configuracoes/recursos:
//   { plano: "basico" | "completo" | "premium", recursos: { "qr-pedido": false, "beta": true, ... } }
// - "plano" vem do plano contratado no site (o servidor da IFTech grava): o plano menor desliga
//   algumas funções. Sem "plano" (lojas antigas, loja única): tudo como antes.
// - "recursos" é o que a IFTech ligou ou desligou à mão só nesta loja e vale mais que o plano.
// - Funções que já existem começam LIGADAS (padrao: true): a IFTech desliga só na loja que pediu.
// - Funções novas pedidas por um cliente começam DESLIGADAS (padrao: false): liga só para quem pediu.
// O cliente da mesa também lê esse documento (sem dados pessoais). Uso numa tela:
//   const viagem = useRecurso("viagem");
// Loja única (instalação própria, sem REACT_APP_MULTI): tudo no padrão.
import { useEffect, useState } from "react";
import { doc, onSnapshot } from "./firestore";
import { db } from "./firebase";
import { MULTI, getLoja } from "./loja";
import { getTenant, subscribeTenant } from "./tenant";

/** Mesma lista do Admin (iftech: src/data/loja-recursos.ts). */
export const RECURSOS = {
  "qr-pedido": true,
  "chamar-garcom": true,
  "pedir-conta": true,
  "montar-prato": true,
  estoque: true,
  viagem: true,
  "imprimir-cozinha": true,
  relatorios: true,
  // Cardápio online (pedido de casa): função nova, só o plano Premium liga.
  "pedido-online": false,
  // Finanças (despesas, custo e lucro por categoria): função nova, os planos Completo e Premium ligam.
  financas: false,
  // Ingredientes (estoque de matéria-prima, ficha de cada produto) e Preço certo: só o Premium liga.
  // Lojas que já estavam no Completo antes de 22/11/2026 continuam com eles (ver temRecurso).
  custos: false,
  // Foto de cada produto no cardápio: planos Completo e Premium.
  fotos: false,
  // WhatsApp automático (avisos do pedido pelo número da loja): planos Completo e Premium.
  "whatsapp-auto": false,
  // Pedido de um cliente (Chef Baguette): depois de salvar o pedido da mesa, volta para o Painel.
  "voltar-ao-salvar": false,
  // Pedido do Chef Baguette: painel sem o total do dia; o resumo do dia aparece ao encerrar o dia.
  "resumo-no-fechamento": false,
  // Pedido da pizzaria: toda venda para viagem entra no mesmo pedido de balcão (acumulado), que conta as viagens.
  "balcao-acumulado": false,
  // Dinheiro completo (pedido da Kit Burger): aba Hoje no Dinheiro (sangria, reforço, saída de alimento, acabou), fechamento do dia
  // com tudo e dona tirou/fica no caixa, saiu diferente na comanda, Preço certo ligado aos lançamentos e senha da dona.
  "dinheiro-completo": false,
  // Pedido do Chef Baguette: produto vendido por quilo (self-service) e "Seus sistemas" no Painel do Dono.
  "por-quilo": false,
  "sistemas-dono": false,
  // Pedido do Chef Baguette: a equipe não vê valores (total do dia, caixa, vendas, relatórios, dinheiro). Só o dono vê.
  "valores-so-dono": false,
  "encerrar-7h": false,
  // Nota fiscal (NF-e e NFC-e) pelo Notaas da própria loja (pedido de cliente B2B).
  "nota-fiscal": false,
  // Autoatendimento: tela no tablet/totem da loja, o próprio cliente monta o pedido e paga no Pix.
  autoatendimento: false,
  // Pedido da Bruma Leve: turno e responsável ao abrir o caixa, nome de quem fecha, e a conferência
  // do dia por turno. A loja tem gente diferente de manhã e à noite no mesmo aparelho.
  "turnos-caixa": false,
  // Pedido da Bruma Leve: checklist de fim de turno na hora de fechar o caixa (a dona cadastra os
  // itens em Configurações; fechar com pendência exige justificativa).
  "checklist-caixa": false,
  // Pedido da Bruma Leve: o nome de quem atende aparece junto da mesa (grade, comanda e pedidos).
  "atendente-mesa": false,
  // Pedido da Bruma Leve: na tela da cozinha, cada prato avisa o garçom quando fica pronto, sem
  // esperar o pedido inteiro.
  "prato-a-prato": false,
  // Pedido da Bruma Leve: a casa dá a conta da mesa (cortesia). A comida sai do estoque igual, mas
  // não entra dinheiro: vira uma linha de cortesia no relatório, não desconto.
  cortesia: false,
  // Pedido da Bruma Leve: fechar a mesa fiado, com a caderneta de quem deve e a baixa quando pagar.
  fiado: false,
  // Tela da mesa: tira conta parcial, imprimir, desconto, taxa e cover de dentro da janela
  // "Conta" e põe cada um no seu botão, lado a lado, como era antes da janela existir.
  "botoes-soltos": false,
  // Pedido da Kit Burger: contar o estoque por sabor. Produto com escolha (suco de morango, lata de
  // Coca ou de Guaraná) aparece na Quantidade do dia com uma linha por sabor, e o sabor que zera
  // some sozinho do cardápio, sem levar o produto inteiro junto.
  "quantidade-por-opcao": true,
  // Pedido da Kit Burger: produto com quantidade zerada fica esgotado mesmo sem ninguém ter posto
  // um mínimo. Desligado, vale a regra normal: só esgota o que a loja controla de propósito.
  "esgotado-por-quantidade": true,
  // Pedido da Kit Burger: vender mesmo com o estoque zerado. O cardápio para de esconder o que
  // zerou, por quantidade ou por mínimo; a contagem continua correndo e pode ficar negativa, para a
  // loja ver o que saiu sem ter sido dado entrada. Esconder à mão, em Cardápio de hoje, continua
  // funcionando. Desligada por padrão: na loja que conta estoque de propósito, vender o que acabou
  // é justamente o que ela não quer.
  // Pedido da Bruma Leve: conta corrente com quem faz entrega de vez em quando e come na casa.
  "conta-entregador": true,
  // Funções que já existiam em todas as lojas: seguem o plano escolhido no Admin (Planos do Mesas).
  "mais-vendidos": true,
  registro: true,
  beta: false,
};

/**
 * Em que plano fica cada função. Mesma lista do site (iftech: src/lib/mesas-planos.ts). O que o Tio escolhe
 * no Admin (Planos do Mesas) fica em settings/mesasPlanos e vale mais que este padrão.
 */
export const NIVEL_FUNCAO_PADRAO = {
  "montar-prato": "basico", "imprimir-cozinha": "basico", "mais-vendidos": "basico", registro: "basico",
  viagem: "completo", estoque: "completo", relatorios: "completo", financas: "completo", fotos: "completo", "whatsapp-auto": "completo",
  "qr-pedido": "premium", "chamar-garcom": "premium", "pedir-conta": "premium", "pedido-online": "premium", custos: "premium",
  "voltar-ao-salvar": "quem-pediu", "resumo-no-fechamento": "quem-pediu", "balcao-acumulado": "quem-pediu", "dinheiro-completo": "quem-pediu", "por-quilo": "quem-pediu", "sistemas-dono": "quem-pediu", "valores-so-dono": "quem-pediu", "encerrar-7h": "quem-pediu", "nota-fiscal": "quem-pediu", autoatendimento: "quem-pediu", "turnos-caixa": "quem-pediu", "checklist-caixa": "quem-pediu", "atendente-mesa": "quem-pediu", "prato-a-prato": "quem-pediu", cortesia: "quem-pediu", fiado: "quem-pediu", "botoes-soltos": "quem-pediu", beta: "quem-pediu",
};
const RANK = { basico: 0, completo: 1, premium: 2, "quem-pediu": 9 };
let cfgPlanos = null;
let ouvindoPlanos = false;
function acompanharPlanos() {
  if (ouvindoPlanos || !MULTI) return;
  ouvindoPlanos = true;
  onSnapshot(
    doc(db, "settings", "mesasPlanos"),
    (s) => {
      cfgPlanos = s.exists() ? s.data() : null;
      ouvintes.forEach((fn) => fn());
    },
    () => {}
  );
}
const nivelDaFuncao = (nome) => (RANK[cfgPlanos?.funcoes?.[nome]] !== undefined ? cfgPlanos.funcoes[nome] : NIVEL_FUNCAO_PADRAO[nome] || null);
const mudancasDe = (nome) => [...(nome === "custos" ? [{ antes: "completo", ate: CUSTOS_COMPLETO_ATE }] : []), ...(Array.isArray(cfgPlanos?.mudancas?.[nome]) ? cfgPlanos.mudancas[nome] : [])];
/** A loja deste plano tem a função? (null = a função não segue plano). */
function temPeloPlano(plano, nome) {
  const lvl = nivelDaFuncao(nome);
  if (!lvl || RANK[plano] === undefined) return null;
  if (RANK[plano] >= RANK[lvl]) return true;
  const em = criadaEm(getTenant().loja);
  if (em === null) return false;
  return mudancasDe(nome).some((m) => RANK[m.antes] !== undefined && em < Date.parse(m.ate) && RANK[plano] >= RANK[m.antes]);
}

/** O que cada plano NÃO tem. Mesma lista no site (iftech: src/lib/mesas-planos.ts). */
export const PLANO_DESLIGA = {
  basico: ["viagem", "estoque", "relatorios", "qr-pedido", "chamar-garcom", "pedir-conta"],
  completo: ["qr-pedido", "chamar-garcom", "pedir-conta"],
  premium: [],
};
/** Funções novas que só o plano liga (sem plano, ficam desligadas). */
export const PLANO_LIGA = { basico: [], completo: ["financas", "fotos"], premium: ["pedido-online", "financas", "custos", "fotos"] };
/** Lojas do Completo criadas antes desta data já usavam Ingredientes e Preço certo: continuam com eles. */
export const CUSTOS_COMPLETO_ATE = "2026-11-22T00:00:00-03:00";
const criadaEm = (loja) => {
  const c = loja?.createdAt;
  const ms = typeof c?.toMillis === "function" ? c.toMillis() : typeof c?.seconds === "number" ? c.seconds * 1000 : c ? Date.parse(c) : NaN;
  return Number.isFinite(ms) ? ms : null;
};
export const NOME_PLANO = { basico: "Básico", completo: "Completo", premium: "Premium" };
let planoAtual = null;

let atual = {};
let lojaAtual = null;
let sair = null;
const ouvintes = new Set();

function acompanhar() {
  const id = MULTI ? getLoja() : null;
  if (!id || id === lojaAtual) return;
  lojaAtual = id;
  sair?.();
  sair = onSnapshot(
    doc(db, "mesasLojas", id, "configuracoes", "recursos"),
    (s) => {
      atual = (s.exists() && s.data().recursos) || {};
      planoAtual = (s.exists() && PLANO_DESLIGA[s.data().plano] && s.data().plano) || null;
      ouvintes.forEach((fn) => fn());
    },
    () => {}
  );
}

export function temRecurso(nome) {
  const padrao = RECURSOS[nome] ?? false;
  if (!MULTI) return padrao;
  acompanhar();
  acompanharPlanos();
  if (typeof atual[nome] === "boolean") return atual[nome];
  // Sem plano (loja antiga ou instalação própria): Ingredientes vêm junto com Finanças, como era.
  if (nome === "custos" && !planoAtual) return temRecurso("financas");
  if (planoAtual) {
    const pelo = temPeloPlano(planoAtual, nome);
    if (pelo !== null) return pelo;
  }
  // Primeiros recursos foram gravados no cadastro da loja (mesasLojas/<id>.recursos).
  const antigo = getTenant().loja?.recursos?.[nome];
  return typeof antigo === "boolean" ? antigo : padrao;
}

export function useRecurso(nome) {
  const [ligado, setLigado] = useState(() => temRecurso(nome));
  useEffect(() => {
    const fn = () => setLigado(temRecurso(nome));
    fn();
    ouvintes.add(fn);
    const sairTenant = subscribeTenant(fn);
    return () => {
      ouvintes.delete(fn);
      sairTenant();
    };
  }, [nome]);
  return ligado;
}

/** Várias funções de uma vez: { nome: ligado }. A lista de nomes não muda durante a tela. */
export function useRecursos(nomes) {
  const chave = nomes.join("|");
  const ler = () => Object.fromEntries(chave.split("|").filter(Boolean).map((n) => [n, temRecurso(n)]));
  const [ligados, setLigados] = useState(ler);
  useEffect(() => {
    const fn = () => setLigados(Object.fromEntries(chave.split("|").filter(Boolean).map((n) => [n, temRecurso(n)])));
    fn();
    ouvintes.add(fn);
    const sairTenant = subscribeTenant(fn);
    return () => {
      ouvintes.delete(fn);
      sairTenant();
    };
  }, [chave]);
  return ligados;
}

/** planoQueLibera(nome) que se atualiza quando o plano da loja carrega ou muda. */
export function usePlanoQueLibera(nome) {
  const [plano, setPlano] = useState(() => planoQueLibera(nome));
  useEffect(() => {
    const fn = () => setPlano(planoQueLibera(nome));
    fn();
    ouvintes.add(fn);
    const sairTenant = subscribeTenant(fn);
    return () => {
      ouvintes.delete(fn);
      sairTenant();
    };
  }, [nome]);
  return plano;
}

/** Desligada por causa do plano? Devolve o nome do menor plano que tem a função (ex.: "Completo"); senão null. */
export function planoQueLibera(nome) {
  if (!MULTI || temRecurso(nome) || typeof atual[nome] === "boolean" || !planoAtual) return null;
  const lvl = nivelDaFuncao(nome);
  return lvl && NOME_PLANO[lvl] && RANK[lvl] > RANK[planoAtual] ? NOME_PLANO[lvl] : null;
}
