// Ponte de impressão aberta NESTE computador, com as duas impressoras no cabo.
//
// Por que isto existe: o navegador não escolhe impressora. Uma janela só alcança a impressora padrão
// do Windows, então com duas térmicas no mesmo computador saía tudo numa só. A ponte conhece as duas
// pelo nome — a da cozinha e a do balcão — e o sistema manda a comanda dizendo de quem ela é. Assim
// uma tela só atende as duas: a comanda sai na cozinha e o resto (conta, comprovante, resumo do dia,
// fechamento e relatório do caixa) sai no balcão.
import { escposDaImagem } from "./impressoraBt";

const BASE = "http://127.0.0.1:47658";
// Quanto tempo a resposta do /status vale. A ponte aberta depois disso entra na próxima impressão.
const VALIDADE_MS = 30 * 1000;

let cache = { ms: 0, status: null };
let perguntando = null;

async function pedir(caminho, opcoes, limiteMs) {
  const corta = new AbortController();
  const relogio = setTimeout(() => corta.abort(), limiteMs);
  try {
    return await fetch(BASE + caminho, { ...opcoes, signal: corta.signal, cache: "no-store" });
  } finally {
    clearTimeout(relogio);
  }
}

/**
 * Quais impressoras a ponte deste computador tem escolhidas: { cozinha, balcao }.
 * null quando não há ponte aqui (celular, outro computador, ou programa fechado).
 */
export async function ponteStatus() {
  if (Date.now() - cache.ms < VALIDADE_MS) return cache.status;
  if (perguntando) return perguntando;
  perguntando = (async () => {
    let status = null;
    try {
      const r = await pedir("/status", {}, 1500);
      if (r.ok) {
        const d = await r.json();
        // Sem impressora escolhida em nenhum dos dois não adianta mandar nada para cá.
        if (d && d.ok && (d.cozinha || d.balcao)) status = { cozinha: Boolean(d.cozinha), balcao: Boolean(d.balcao) };
      }
    } catch {
      // Ponte fechada: a porta recusa na hora, não fica esperando. Segue pelos outros caminhos.
    }
    cache = { ms: Date.now(), status };
    perguntando = null;
    return status;
  })();
  return perguntando;
}

/** Esquece o que foi respondido: a próxima impressão pergunta de novo (depois de mexer na ponte). */
export function ponteEsquecer() {
  cache = { ms: 0, status: null };
}

/**
 * Manda o cupom para a ponte deste computador, na impressora do destino.
 * Devolve false quando não há ponte aqui (aí quem imprime é o caminho de sempre) e estoura
 * quando a ponte existe mas recusou — nesse caso vale tentar imprimir pelo navegador.
 */
export async function ponteImprimirCanvas(canvas, destino, { exato = false } = {}) {
  const status = await ponteStatus();
  if (!status) return false;
  // "cozinha" é só a comanda; todo o resto do sistema sai como "salao" e vai para o balcão.
  const alvo = destino === "cozinha" ? "cozinha" : "balcao";
  // exato: só imprime se a ponte tiver impressora PRÓPRIA para este destino. Serve para quando este
  // aparelho foi configurado para cobrir só o outro destino — aí mandar para a única impressora daqui
  // seria tomar o lugar do aparelho certo.
  if (exato && !status[alvo]) return false;
  // Só uma das duas escolhida: ela assume o que falta, senão a comanda simplesmente não sairia.
  const nela = status[alvo] ? alvo : status.cozinha ? "cozinha" : "balcao";
  const bytes = escposDaImagem(canvas);
  const r = await pedir("/imprimir?destino=" + nela, {
    method: "POST",
    headers: { "Content-Type": "application/octet-stream" },
    body: bytes,
  }, 15000);
  if (!r.ok) throw new Error("A ponte de impressão não aceitou a comanda (" + r.status + ").");
  return nela;
}
