// Ponte de impressão aberta NESTE computador, com as duas impressoras no cabo.
//
// Por que isto existe: o navegador não escolhe impressora. Uma janela só alcança a impressora padrão
// do Windows, então com duas térmicas no mesmo computador saía tudo numa só. A ponte conhece as duas
// pelo nome — a da cozinha e a do balcão — e o sistema manda a comanda dizendo de quem ela é. Assim
// uma tela só atende as duas: a comanda sai na cozinha e o resto (conta, comprovante, resumo do dia,
// fechamento e relatório do caixa) sai no balcão.
import { escposDaImagem } from "./impressoraBt";
import { getLoja, L } from "../loja";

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
        if (d && d.ok && (d.cozinha || d.balcao)) {
          // separadas: as duas impressoras escolhidas, cada uma no seu destino. Com uma só, ela
          // atende tudo (loja de uma impressora não tem cozinha e balcão para separar).
          const separadas = typeof d.separadas === "boolean" ? d.separadas : Boolean(d.cozinha && d.balcao);
          // Motivo: a ponte nova diz se a impressora pode imprimir AGORA (ligada, com papel) e, se
          // não puder, por quê. A ponte velha não manda esses campos: ali fica tudo vazio e nada é
          // acusado, que é melhor do que acusar um problema que ninguém pode conferir.
          status = {
            cozinha: Boolean(d.cozinha),
            balcao: Boolean(d.balcao),
            separadas,
            cozinhaMotivo: d.cozinha && d.cozinhaOk === false ? String(d.cozinhaMotivo || "A impressora não está pronta") : "",
            balcaoMotivo: d.balcao && d.balcaoOk === false ? String(d.balcaoMotivo || "A impressora não está pronta") : "",
          };
          anotarSeparadas(separadas);
          anotarPresente();
        }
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

function chaveSeparadas() {
  return "ponte_duas_impressoras_" + (getLoja() || "loja");
}

function chavePresente() {
  return "ponte_ja_vista_" + (getLoja() || "loja");
}

/**
 * Este computador já viu a ponte respondendo alguma vez (não precisa das duas impressoras, só uma
 * já conta). Enquanto isso nunca aconteceu aqui, a impressão não pergunta nada a esta porta: a espera
 * (ou o tempo esgotando) antes de imprimir atrasava o print() o bastante para o Chrome parar de
 * imprimir calado, em todo computador, mesmo sem ponte nenhuma. Quem nunca a viu aqui só volta a
 * perguntar depois de instalar a ponte de verdade (ela mesma avisa quando responde pela primeira vez).
 */
export function ponteJaVistaAqui() {
  try {
    return localStorage.getItem(chavePresente()) === "1";
  } catch {
    return false;
  }
}

function anotarPresente() {
  try {
    localStorage.setItem(chavePresente(), "1");
  } catch {
    // sem localStorage: vale só nesta abertura
  }
}

/**
 * Este computador já foi visto com as DUAS impressoras separadas na ponte.
 *
 * Fica guardado porque é o que protege a cozinha quando a ponte fecha: sem ela o navegador só
 * alcança a impressora padrão do Windows, que nestas lojas é justamente a da cozinha. Sabendo que
 * aqui existem duas, o sistema prefere não imprimir a conta a deixá-la sair na cozinha.
 */
export function ponteLojaSeparada() {
  try {
    return localStorage.getItem(chaveSeparadas()) === "1";
  } catch {
    return false;
  }
}

function anotarSeparadas(separadas) {
  try {
    if (separadas) localStorage.setItem(chaveSeparadas(), "1");
    else localStorage.removeItem(chaveSeparadas());
  } catch {
    // sem localStorage: vale só nesta abertura
  }
}

/** Esquece o que foi respondido: a próxima impressão pergunta de novo (depois de mexer na ponte). */
export function ponteEsquecer() {
  cache = { ms: 0, status: null };
}

/** A ponte está aqui mas não tem impressora escolhida para este destino: nada foi impresso. */
export const SEM_IMPRESSORA = "sem-impressora";

/**
 * Manda o cupom para a ponte deste computador, na impressora DO DESTINO — e só nela.
 *
 * Cada impressora atende um destino e mais nada. A da cozinha recebe comanda e nada além disso:
 * se a conta, o comprovante ou o fechamento saíssem nela, a cozinha leria aquilo como um pedido
 * novo e prepararia comida que ninguém pediu. Por isso aqui não existe "uma cobre a outra".
 *
 * Devolve:
 *   "cozinha" / "balcao" — saiu nessa impressora;
 *   false                — não há ponte neste aparelho (quem imprime é o caminho de sempre);
 *   SEM_IMPRESSORA       — a ponte está aqui, mas sem impressora para este destino (não saiu nada).
 * Estoura quando a ponte existe e recusou.
 */
export async function ponteImprimirCanvas(canvas, destino) {
  const status = await ponteStatus();
  if (!status) return false;
  // "cozinha" é só a comanda; todo o resto do sistema sai como "salao" e vai para o balcão.
  const alvo = destino === "cozinha" ? "cozinha" : "balcao";
  // Uma impressora só neste computador: ela imprime tudo, não há o que separar.
  const unica = !status.separadas ? (status.cozinha ? "cozinha" : "balcao") : null;
  if (!status[alvo] && !unica) return SEM_IMPRESSORA;
  const nela = status[alvo] ? alvo : unica;
  const bytes = escposDaImagem(canvas);
  const r = await pedir("/imprimir?destino=" + nela, {
    method: "POST",
    headers: { "Content-Type": "application/octet-stream" },
    body: bytes,
  }, 15000);
  if (!r.ok) throw new Error("A ponte de impressão não aceitou a comanda (" + r.status + ").");
  return nela;
}

// Silêncio do convite da Ponte, compartilhado pelo aviso da abertura e pelo que aparece ao imprimir:
// "Agora não" num deles cala os dois. Uma semana, porque a janela de impressão volta todo dia.
/**
 * A largura da impressora ligada NESTE computador, declarada à mão por quem está na loja.
 *
 * A largura da loja viaja junto com a comanda: quem manda é que diz quantos pontos desenhar. Com
 * vários caminhos (a tela daqui, a fila do celular, o cardápio online) basta um deles mandar 58 para
 * o papel sair com dois terços da largura, porque a Ponte imprime ponto a ponto e não estica nada.
 * Quem sabe a largura de verdade é o computador que está com a impressora no cabo: declarada aqui,
 * ela vale para tudo que sai por ela, venha de onde vier. Em branco, continua valendo a da loja.
 */
const CHAVE_LARGURA = "iftech_largura_impressora";

export function larguraDesteComputador() {
  try {
    const v = localStorage.getItem(CHAVE_LARGURA) || "";
    return v === "58mm" || v === "80mm" ? v : "";
  } catch {
    return "";
  }
}

export function definirLarguraDesteComputador(valor) {
  try {
    if (valor === "58mm" || valor === "80mm") localStorage.setItem(CHAVE_LARGURA, valor);
    else localStorage.removeItem(CHAVE_LARGURA);
  } catch {
    // sem localStorage: vale só nesta abertura
  }
}

const CHAVE_CONVITE = "iftech_ponte_convite_ate";
const SILENCIO_MS = 7 * 24 * 3600 * 1000;

export function conviteCalado() {
  try {
    const ate = Number(localStorage.getItem(CHAVE_CONVITE) || 0);
    return Boolean(ate) && Date.now() < ate;
  } catch {
    return false;
  }
}

export function calarConvite() {
  try {
    localStorage.setItem(CHAVE_CONVITE, String(Date.now() + SILENCIO_MS));
  } catch {
    /* sem armazenamento: vale só até fechar */
  }
}

// Avisar a IFTech se ESTE computador tem a Ponte, para dar para ver no Admin quais lojas ainda
// imprimem com a janela do Chrome. Antes isso só existia no navegador do aparelho: ninguém de fora
// sabia onde a Ponte estava instalada.
//
// mesasLojas/<loja>/ponte/<aparelho> { em, tem, cozinha, balcao, separadas, nome }. Coleção própria
// de propósito: as regras só deixam o DONO gravar em "configuracoes", e quem encontra a Ponte é o
// aparelho do caixa, que é da equipe.
const CHAVE_APARELHO = "iftech_aparelho";
const CHAVE_LIMPOU_EMAIL = "iftech_ponte_limpou_email";

/**
 * Nome deste computador no banco. Antes isto era o e-mail de quem estava logado, e aí dois
 * computadores da mesma loja com o mesmo login escreviam no MESMO documento: o que não tinha a
 * Ponte apagava o carimbo do que tinha, e a loja aparecia como "Sem Ponte" com a Ponte instalada
 * e imprimindo do lado. Agora cada computador tem o seu, sorteado uma vez e guardado aqui.
 */
export function idAparelho() {
  let id = "";
  try {
    id = localStorage.getItem(CHAVE_APARELHO) || "";
  } catch {
    return ""; // sem localStorage não dá para ter identidade estável: melhor não carimbar nada
  }
  if (!id) {
    id =
      (window.crypto && window.crypto.randomUUID && window.crypto.randomUUID()) ||
      "pc" + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    try {
      localStorage.setItem(CHAVE_APARELHO, id);
    } catch {
      return "";
    }
  }
  return id;
}

/**
 * Apaga, uma vez só, o carimbo antigo guardado pelo e-mail. Sem isto ele ficaria para sempre no
 * banco dizendo "tem Ponte" de um computador que ninguém sabe qual é, e a lista do Admin
 * continuaria verde mesmo depois de a Ponte sumir da loja.
 */
async function limparCarimboAntigo(db, doc, deleteDoc, chaveEmail, email) {
  try {
    if (localStorage.getItem(CHAVE_LIMPOU_EMAIL) === "1") return;
    await deleteDoc(doc(db, ...L(), "ponte", chaveEmail(email)));
    localStorage.setItem(CHAVE_LIMPOU_EMAIL, "1");
  } catch {
    // Sem permissão ou sem rede: tenta na próxima vez. O carimbo velho não atrapalha o novo.
  }
}

const CHAVE_AVISO = "iftech_ponte_avisado";
const REAVISAR_MS = 12 * 3600 * 1000;

export async function registrarPonte(status) {
  const tem = Boolean(status);
  let marca = null;
  try {
    marca = JSON.parse(localStorage.getItem(CHAVE_AVISO) || "null");
  } catch {
    marca = null;
  }
  // Grava de novo só quando muda de estado ou passa meio dia: abrir o sistema não pode virar uma
  // escrita por vez.
  if (marca && marca.tem === tem && Date.now() - Number(marca.em || 0) < REAVISAR_MS) return;
  try {
    const [{ doc, setDoc, deleteDoc, serverTimestamp }, fb, { chaveEmail }, { meuNome }] = await Promise.all([
      import("../firestore"),
      import("../firebase"),
      import("./quem"),
      import("./quemSou"),
    ]);
    const { db, auth } = fb || {};
    const email = String(auth?.currentUser?.email || "");
    const aparelho = idAparelho();
    if (!db || !email || !aparelho) return;
    await limparCarimboAntigo(db, doc, deleteDoc, chaveEmail, email);
    await setDoc(
      doc(db, ...L(), "ponte", aparelho),
      {
        tem,
        cozinha: Boolean(status?.cozinha),
        balcao: Boolean(status?.balcao),
        separadas: Boolean(status?.separadas),
        nome: meuNome() || "",
        em: new Date().toISOString(),
        criadoEm: serverTimestamp(),
      },
      { merge: true }
    );
    localStorage.setItem(CHAVE_AVISO, JSON.stringify({ tem, em: Date.now() }));
  } catch {
    // Sem internet ou sem permissão: não atrapalha a impressão, tenta na próxima abertura.
  }
}

// A janela de impressão do Chrome apareceu ou não nesta impressão.
//
// Serve para o caso do atalho com --kiosk-printing: ele imprime sem janela, mas o Chrome descarta a
// opção do atalho quando já existe outra janela do Chrome aberta. Aí a prévia volta sozinha, sem
// avisar ninguém, e a loja só reclama dias depois. Aqui isso fica registrado na loja.
const CHAVE_JANELA = "iftech_ponte_janela";

export async function registrarJanela(abriu) {
  let marca = null;
  try {
    marca = JSON.parse(localStorage.getItem(CHAVE_JANELA) || "null");
  } catch {
    marca = null;
  }
  if (marca && marca.abriu === abriu && Date.now() - Number(marca.em || 0) < REAVISAR_MS) return;
  try {
    const [{ doc, setDoc }, fb, { meuNome }] = await Promise.all([
      import("../firestore"),
      import("../firebase"),
      import("./quemSou"),
    ]);
    const { db, auth } = fb || {};
    const email = String(auth?.currentUser?.email || "");
    const aparelho = idAparelho();
    if (!db || !email || !aparelho) return;
    await setDoc(
      doc(db, ...L(), "ponte", aparelho),
      {
        janela: abriu,
        janelaEm: new Date().toISOString(),
        // Uma vez que este computador já imprimiu sem janela, a janela voltando é regressão, não
        // "nunca foi configurado". São dois problemas diferentes e o atendimento é outro.
        ...(abriu ? {} : { jaSemJanela: true }),
        nome: meuNome() || "",
      },
      { merge: true }
    );
    localStorage.setItem(CHAVE_JANELA, JSON.stringify({ abriu, em: Date.now() }));
  } catch {
    // Não atrapalha a impressão: tenta na próxima.
  }
}
