// Impressora térmica Bluetooth ligada direto no celular (ou no computador), sem internet e sem
// computador no meio: o Chrome conversa com a impressora (Web Bluetooth) e manda a comanda como
// imagem em ESC/POS (o mesmo cupom preto e branco da impressão normal, que sai nítido na térmica).
// Funciona no Chrome do Android e do computador com impressoras Bluetooth BLE (as "POS-58/80"
// comuns têm). No iPhone o navegador não deixa usar Bluetooth.
import { SERVICOS_CANDIDATOS } from "./bluetoothPrinter";
import { getLoja, MULTI } from "../loja";
import { getTenant } from "../tenant";

const SERVICOS = [...new Set([...SERVICOS_CANDIDATOS, "e7810a71-73ae-499d-8c15-faa9aef0c3f2", "000018f0-0000-1000-8000-00805f9b34fb"])];
const PADRAO = new Set(["00001800-0000-1000-8000-00805f9b34fb", "00001801-0000-1000-8000-00805f9b34fb", "0000180a-0000-1000-8000-00805f9b34fb", "0000180f-0000-1000-8000-00805f9b34fb"]);
// A impressora Bluetooth fica salva por loja: o aparelho do dono que abre a loja 2 pelo Painel do Dono
// não herda a Bluetooth da loja 1 (senão o papel sairia na loja 1, e a loja 2 nunca receberia).
const CHAVE_BASE = "impressora_bt_nome";
// Loja única (instalação própria): a chave é a de sempre. Em várias lojas (iftechpe.com.br/mesas) a
// impressora é salva por loja, para o aparelho do dono não levar a Bluetooth da loja 1 para a loja 2.
const chaveNome = () => (MULTI ? `${CHAVE_BASE}_${getLoja() || "loja"}` : CHAVE_BASE);
// Migra a impressora antiga (que era do aparelho todo) para esta loja só quando o aparelho tem uma
// loja só: num aparelho que entrou em várias não dá para saber de qual loja era a Bluetooth, então
// nessas o dono reconecta uma vez na loja onde usa a impressora.
let migrou = false;
function migrarSeNecessario() {
  if (migrou || !MULTI) return;
  try {
    const antiga = localStorage.getItem(CHAVE_BASE);
    if (!antiga || !getLoja()) return;
    migrou = true;
    const qtdLojas = (getTenant().lojas || []).length || 1;
    if (qtdLojas <= 1) {
      if (!localStorage.getItem(chaveNome())) localStorage.setItem(chaveNome(), antiga);
      localStorage.removeItem(CHAVE_BASE);
    }
  } catch {
    /* sem localStorage */
  }
}

let dispositivo = null;
let canal = null; // característica onde a impressora recebe os dados
const ouvintes = new Set();
const avisar = () => ouvintes.forEach((fn) => fn());
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

// Duas tentativas de conectar ao mesmo tempo (ex.: o aviso de "impressora desconectada" reconectando
// sozinho enquanto a pessoa também toca em "Conectar", ou um pedido chegando bem nessa hora) confundem
// o Bluetooth do Android e é o jeito mais comum de cair o erro "GATT Server is disconnected". Por isso
// toda conexão passa por aqui: quem pedir para conectar enquanto já tem uma tentativa rolando só espera
// o resultado dela, em vez de abrir uma segunda.
let conexaoEmAndamento = null;
// Dispositivos que já têm o ouvinte de "desconectou" (não duplica a cada reconexão).
const comOuvinte = new WeakSet();
// Último erro de conexão (inclusive o da reconexão automática em segundo plano, que não tem
// ninguém esperando o resultado): fica guardado aqui para a tela mostrar, em vez de só tentar
// de novo por conta própria sem avisar a pessoa.
let ultimoErro = null;
export const btErro = () => ultimoErro;

export const btSuportado = () => typeof navigator !== "undefined" && Boolean(navigator.bluetooth);
export const btConectada = () => Boolean(canal && dispositivo?.gatt?.connected);
export function btNomeSalvo() {
  try {
    migrarSeNecessario();
    return localStorage.getItem(chaveNome()) || "";
  } catch {
    return "";
  }
}
export function btOuvir(fn) {
  ouvintes.add(fn);
  return () => ouvintes.delete(fn);
}

/** Impressora barata não respondeu: em vez de ficar "Conectando..." para sempre, desiste e avisa. */
function comTempoLimite(promessa, ms, mensagem) {
  return new Promise((resolve, reject) => {
    let acabou = false;
    const t = setTimeout(() => {
      acabou = true;
      reject(new Error(mensagem));
    }, ms);
    promessa.then(
      (v) => {
        clearTimeout(t);
        if (acabou) {
          try {
            v?.disconnect?.();
          } catch {
            /* já não importa mais */
          }
        } else resolve(v);
      },
      (e) => {
        clearTimeout(t);
        if (!acabou) reject(e);
      }
    );
  });
}

/** Troca o erro cru do Chrome/Android por uma mensagem que a pessoa entende (sem mexer no cancelar). */
function erroAmigavel(e) {
  if (e?.name === "NotFoundError") return e; // cancelou a escolha do aparelho: quem usa trata em silêncio
  const msg = String(e?.message || "");
  if (/in progress/i.test(msg)) return new Error("Já tem uma conexão com a impressora acontecendo. Espere terminar e tente de novo.");
  if (/connection attempt failed/i.test(msg)) return new Error("A impressora não deixou conectar. Se tiver algum outro aplicativo usando ela (como o D-Label Nuvem), feche esse aplicativo e tente de novo — a impressora só aceita uma conexão por vez.");
  if (/disconnected|not connected|cannot retrieve services/i.test(msg)) return new Error("A impressora caiu a conexão. Toque em Conectar impressora e tente de novo.");
  if (/bluetooth adapter|adapter.*not|unavailable/i.test(msg)) return new Error("O Bluetooth deste aparelho está desligado ou indisponível. Ligue o Bluetooth e tente de novo.");
  if (e?.name === "SecurityError") return new Error("O navegador bloqueou o Bluetooth nesta página. Abra o sistema direto pelo link (não dentro de outro app) e tente de novo.");
  return e;
}

/**
 * Conecta de verdade e acha a característica para escrever. Se a descoberta dos serviços falhar logo
 * depois de conectar (a impressora caiu bem nessa hora — comum em Android com sinal fraco), tenta mais
 * uma vez do zero antes de desistir.
 */
async function conectarEAchar(d, tentativasRestantes = 1) {
  const gatt = await comTempoLimite(d.gatt.connect(), 15000, "A impressora não respondeu a tempo. Confira se ela está ligada e perto do celular, e tente de novo.");
  if (!gatt.connected) throw new Error("A impressora desconectou assim que tentamos entrar. Tente de novo.");
  let achado = null;
  try {
    for (const s of await gatt.getPrimaryServices()) {
      if (PADRAO.has(s.uuid)) continue;
      for (const c of await s.getCharacteristics()) {
        if (c.properties.write || c.properties.writeWithoutResponse) {
          achado = c;
          break;
        }
      }
      if (achado) break;
    }
  } catch (e) {
    if (tentativasRestantes > 0 && /disconnected|cannot retrieve services/i.test(String(e?.message || ""))) {
      try {
        gatt.disconnect();
      } catch {
        /* já estava desconectada */
      }
      await esperar(400);
      return conectarEAchar(d, tentativasRestantes - 1);
    }
    throw e;
  }
  if (!achado) {
    try {
      gatt.disconnect();
    } catch {
      /* já estava desconectada */
    }
    throw new Error("Essa impressora não aceitou receber a comanda por Bluetooth. Confira se é uma impressora térmica Bluetooth (BLE).");
  }
  return achado;
}

async function abrir(d) {
  const achado = await conectarEAchar(d);
  dispositivo = d;
  canal = achado;
  if (!comOuvinte.has(d)) {
    comOuvinte.add(d);
    d.addEventListener("gattserverdisconnected", () => {
      canal = null;
      avisar();
      // Tenta se reconectar sozinha neste mesmo aparelho (não precisa de toque: a permissão já foi
      // dada). "dispositivo === d" garante que não reconecta depois de a pessoa ter pedido para
      // esquecer a impressora (btDesconectar já zerou "dispositivo" antes desse evento chegar).
      // Com o sistema em segundo plano (saiu do app, tela apagou) o Chrome não deixa: reconecta
      // sozinha assim que o sistema volta para a tela (ver vigiar abaixo).
      if (dispositivo === d && !escondido()) religar();
    });
  }
  try {
    localStorage.setItem(chaveNome(), d.name || "Impressora");
  } catch {
    /* sem localStorage */
  }
  avisar();
  return d.name || "Impressora";
}

/** Garante uma conexão de cada vez: uma segunda chamada enquanto a primeira ainda roda espera a mesma. */
function conectarUmaVezSo(d) {
  if (!conexaoEmAndamento) {
    conexaoEmAndamento = abrir(d)
      .then((nome) => {
        ultimoErro = null;
        return nome;
      })
      .catch((e) => {
        // Cancelar a escolha do aparelho não é erro de verdade: só os outros casos aparecem na tela.
        if (e?.name !== "NotFoundError") ultimoErro = erroAmigavel(e)?.message || "Não deu certo. Tente de novo.";
        throw e;
      })
      .finally(() => {
        conexaoEmAndamento = null;
        avisar();
      });
  }
  return conexaoEmAndamento;
}

/** Escolher e conectar a impressora (precisa ser num toque da pessoa). */
export async function btConectar() {
  if (!btSuportado()) throw new Error("Este aparelho não deixa usar Bluetooth no navegador. Use o Chrome no Android ou no computador.");
  let d;
  try {
    d = await navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: SERVICOS });
  } catch (e) {
    throw erroAmigavel(e);
  }
  try {
    return await conectarUmaVezSo(d);
  } catch (e) {
    throw erroAmigavel(e);
  }
}

/** Volta a conectar a impressora já escolhida, sem perguntar (quando o navegador deixa). */
export async function btReconectar() {
  if (btConectada()) return true;
  try {
    if (dispositivo) {
      await conectarUmaVezSo(dispositivo);
      return true;
    }
    if (!navigator.bluetooth?.getDevices) return false;
    const nome = btNomeSalvo();
    const lista = await navigator.bluetooth.getDevices();
    const d = lista.find((x) => (x.name || "Impressora") === nome) || lista[0];
    if (!d) return false;
    await conectarUmaVezSo(d);
    return true;
  } catch {
    return false;
  }
}

// ------------------------------------------------------------------ manter conectada
// O Chrome do Android derruba o Bluetooth da página quando ela sai da tela (outro app, tela
// apagada). Para a impressora não "sair sozinha": (1) a tela não apaga enquanto a impressora está
// conectada no sistema; (2) ao voltar para o sistema, reconecta sozinha, sem toque; (3) enquanto o
// sistema está na tela e ela caiu, tenta de novo de tempos em tempos.
const escondido = () => typeof document !== "undefined" && document.visibilityState === "hidden";
let religando = false;
/** Reconecta sem perguntar, algumas vezes seguidas (a impressora às vezes demora a aceitar). */
async function religar() {
  if (religando || btConectada() || !btNomeSalvo()) return;
  religando = true;
  try {
    for (const pausa of [0, 1500, 4000]) {
      if (pausa) await esperar(pausa);
      if (btConectada() || escondido() || !btNomeSalvo()) break;
      if (await btReconectar()) break;
    }
  } finally {
    religando = false;
  }
}

let travaTela = null;
async function manterTelaLigada() {
  try {
    if (btConectada() && !escondido() && !travaTela && navigator.wakeLock?.request) {
      travaTela = await navigator.wakeLock.request("screen");
      travaTela.addEventListener?.("release", () => {
        travaTela = null;
      });
    } else if (!btConectada() && !btNomeSalvo() && travaTela) {
      await travaTela.release();
      travaTela = null;
    }
  } catch {
    travaTela = null; // economia de bateria ligada ou navegador sem suporte: segue sem
  }
}

let vigiando = false;
function vigiar() {
  if (vigiando || typeof document === "undefined" || !btSuportado()) return;
  vigiando = true;
  document.addEventListener("visibilitychange", () => {
    if (escondido()) return;
    religar();
    manterTelaLigada();
  });
  window.addEventListener("pageshow", () => religar());
  setInterval(() => {
    if (!escondido() && !btConectada() && !conexaoEmAndamento) religar();
  }, 20000);
  ouvintes.add(() => manterTelaLigada());
}
vigiar();

export function btDesconectar() {
  try {
    dispositivo?.gatt?.disconnect();
  } catch {
    /* já estava desconectada */
  }
  dispositivo = null;
  canal = null;
  try {
    localStorage.removeItem(chaveNome());
  } catch {
    /* sem localStorage */
  }
  avisar();
}

/** A imagem (canvas preto e branco) em comandos ESC/POS de imagem (GS v 0), em faixas. */
export function escposDaImagem(canvas) {
  const w = canvas.width;
  const h = canvas.height;
  const bytesLinha = Math.ceil(w / 8);
  const px = canvas.getContext("2d").getImageData(0, 0, w, h).data;
  const partes = [new Uint8Array([0x1b, 0x40])]; // ESC @: começa do zero
  const FAIXA = 128;
  for (let y0 = 0; y0 < h; y0 += FAIXA) {
    const linhas = Math.min(FAIXA, h - y0);
    const cab = new Uint8Array([0x1d, 0x76, 0x30, 0x00, bytesLinha & 0xff, bytesLinha >> 8, linhas & 0xff, linhas >> 8]);
    const dados = new Uint8Array(bytesLinha * linhas);
    for (let y = 0; y < linhas; y++) {
      for (let x = 0; x < w; x++) {
        const i = ((y0 + y) * w + x) * 4;
        if (px[i] < 128) dados[y * bytesLinha + (x >> 3)] |= 0x80 >> (x & 7);
      }
    }
    partes.push(cab, dados);
  }
  partes.push(new Uint8Array([0x1b, 0x64, 0x04, 0x1d, 0x56, 0x42, 0x00])); // avança 4 linhas e corta (se tiver guilhotina)
  const total = partes.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of partes) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

/** Manda os bytes já prontos, um pedaço de cada vez. Para no meio se a impressora cair. */
async function mandarBytes(dados) {
  if (!canal || !dispositivo?.gatt?.connected) throw new Error("Impressora Bluetooth desconectada.");
  const semResposta = canal.properties.writeWithoutResponse;
  const PEDACO = semResposta ? 100 : 180;
  for (let i = 0; i < dados.length; i += PEDACO) {
    if (!dispositivo?.gatt?.connected) throw new Error("A impressora desconectou no meio da impressão.");
    const pedaco = dados.slice(i, i + PEDACO);
    if (semResposta) {
      await canal.writeValueWithoutResponse(pedaco);
      await esperar(8); // a impressora barata tem pouca memória: vai com calma
    } else {
      await canal.writeValue(pedaco);
    }
  }
}

async function imprimirAgora(canvas) {
  if (!btConectada() && !(await btReconectar())) throw new Error("Impressora Bluetooth desconectada. Toque em Conectar impressora e tente de novo.");
  const dados = escposDaImagem(canvas);
  try {
    await mandarBytes(dados);
  } catch (e) {
    // Caiu bem na hora de mandar: tenta reconectar e manda o cupom inteiro de novo, uma vez só
    // (mandar só o resto arrisca sair cortado, já que o ESC/POS é uma sequência só do começo ao fim).
    if (!(await btReconectar())) throw erroAmigavel(e);
    await mandarBytes(dados);
  }
  return true;
}

// Fila de impressão: dois cupons chegando quase juntos (ex.: dois pedidos online seguidos) escrevem
// um de cada vez na mesma característica Bluetooth, nunca ao mesmo tempo.
let filaImpressao = Promise.resolve();

/** Manda o cupom (canvas) para a impressora Bluetooth. */
export function btImprimirCanvas(canvas) {
  const tarefa = filaImpressao.then(() => imprimirAgora(canvas));
  filaImpressao = tarefa.catch(() => {}); // um cupom que falhou não trava os próximos da fila
  return tarefa;
}
