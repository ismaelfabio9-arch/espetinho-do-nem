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

async function abrir(d) {
  const gatt = await comTempoLimite(d.gatt.connect(), 15000, "A impressora não respondeu a tempo. Confira se ela está ligada e perto do celular, e tente de novo.");
  let achado = null;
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
  if (!achado) {
    gatt.disconnect();
    throw new Error("Essa impressora não aceitou receber a comanda por Bluetooth. Confira se é uma impressora térmica Bluetooth (BLE).");
  }
  dispositivo = d;
  canal = achado;
  d.addEventListener("gattserverdisconnected", () => {
    canal = null;
    avisar();
  });
  try {
    localStorage.setItem(chaveNome(), d.name || "Impressora");
  } catch {
    /* sem localStorage */
  }
  avisar();
  return d.name || "Impressora";
}

/** Escolher e conectar a impressora (precisa ser num toque da pessoa). */
export async function btConectar() {
  if (!btSuportado()) throw new Error("Este aparelho não deixa usar Bluetooth no navegador. Use o Chrome no Android ou no computador.");
  const d = await navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: SERVICOS });
  return abrir(d);
}

/** Volta a conectar a impressora já escolhida, sem perguntar (quando o navegador deixa). */
export async function btReconectar() {
  if (btConectada()) return true;
  try {
    if (dispositivo) {
      await abrir(dispositivo);
      return true;
    }
    if (!navigator.bluetooth?.getDevices) return false;
    const nome = btNomeSalvo();
    const lista = await navigator.bluetooth.getDevices();
    const d = lista.find((x) => (x.name || "Impressora") === nome) || lista[0];
    if (!d) return false;
    await abrir(d);
    return true;
  } catch {
    return false;
  }
}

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
function escposDaImagem(canvas) {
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

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

/** Manda o cupom (canvas) para a impressora Bluetooth. */
export async function btImprimirCanvas(canvas) {
  if (!btConectada() && !(await btReconectar())) throw new Error("Impressora Bluetooth desconectada.");
  const dados = escposDaImagem(canvas);
  const semResposta = canal.properties.writeWithoutResponse;
  const PEDACO = semResposta ? 100 : 180;
  for (let i = 0; i < dados.length; i += PEDACO) {
    const pedaco = dados.slice(i, i + PEDACO);
    if (semResposta) {
      await canal.writeValueWithoutResponse(pedaco);
      await esperar(8); // a impressora barata tem pouca memória: vai com calma
    } else {
      await canal.writeValue(pedaco);
    }
  }
  return true;
}
