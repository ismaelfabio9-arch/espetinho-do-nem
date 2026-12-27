// Avisar no celular mesmo com o app fechado (Web Push).
// A chave pública é a mesma do sistema IFTech; a privada fica só no servidor.
import { mesasApi } from "./tenant";
import { categoriasDaTela } from "./utils/telaCozinha";
import { meuAparelho } from "./utils/sons";

const VAPID_PUBLIC_KEY = "BFbzKL7CO5B0abbNOsORRwIBVAksmyox9N2MfU83gnI2Hn_L7puQu9VfpcPhzQSWEUDzvbzbujyxuFuUY2ZSHPg";

/** Dá para avisar no celular neste aparelho? (precisa de push + service worker). */
export function podePush() {
  return typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

function base64ParaBytes(base64) {
  const limpo = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(limpo);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function chaveBase64(buffer) {
  return btoa(String.fromCharCode(...new Uint8Array(buffer)));
}

/** A inscrição foi feita com a chave pública que o servidor usa hoje? */
function daChaveDeAgora(sub) {
  const chave = sub?.options?.applicationServerKey;
  if (!chave) return true; // o navegador não conta qual foi: deixa seguir
  const bytes = new Uint8Array(chave);
  const nossa = base64ParaBytes(VAPID_PUBLIC_KEY);
  return bytes.length === nossa.length && bytes.every((b, i) => b === nossa[i]);
}

async function registro() {
  if (navigator.serviceWorker.controller) return navigator.serviceWorker.ready;
  return navigator.serviceWorker.ready;
}

/** Já está ligado o aviso neste aparelho? */
export async function pushLigado() {
  if (!podePush() || Notification.permission !== "granted") return false;
  try {
    const reg = await registro();
    return !!(await reg.pushManager.getSubscription());
  } catch (e) {
    return false;
  }
}

/**
 * Liga o aviso no celular. cozinha = true marca este aparelho como o da cozinha: só ele recebe o
 * aviso do pedido que o garçom lança, senão o próprio garçom seria avisado do que acabou de salvar.
 */
export async function assinarPush(cozinha = false) {
  if (!podePush()) throw new Error("Este aparelho não aceita avisos. Use o Chrome no celular ou no computador.");
  const permissao = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
  if (permissao !== "granted") throw new Error("Você precisa permitir os avisos para o celular tocar.");
  const reg = await registro();
  let sub = await reg.pushManager.getSubscription();
  // Inscrição feita com a chave antiga do servidor não serve: o serviço de avisos recusa e o
  // aparelho nunca toca. Troca por uma nova, senão reaproveitaríamos a que não funciona.
  if (sub && !daChaveDeAgora(sub)) {
    await sub.unsubscribe().catch(() => null);
    sub = null;
  }
  const jaTinha = !!sub;
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: base64ParaBytes(VAPID_PUBLIC_KEY),
    });
  }
  const chaves = sub.toJSON().keys || {};
  try {
    await mesasApi("mesa-push-sub", {
      cozinha,
      // O que ESTA tela faz. O servidor usa para avisar só de pedido que vai aparecer aqui: a
      // cozinheira não apita por bebida que ela não prepara. Vazio = segue o padrão da loja.
      categorias: categoriasDaTela() || [],
      // Id deste aparelho: é por ele que o aviso de "prato pronto" encontra o celular de quem
      // lançou o pedido, em vez de tocar em todo mundo da loja.
      aparelho: meuAparelho(),
      sub: {
        endpoint: sub.endpoint,
        keys: {
          p256dh: chaves.p256dh || chaveBase64(sub.getKey("p256dh")),
          auth: chaves.auth || chaveBase64(sub.getKey("auth")),
        },
      },
    });
  } catch (e) {
    // O servidor recusou: desfaz a inscrição recém-criada no aparelho para poder tentar de novo limpo.
    if (!jaTinha) await sub.unsubscribe().catch(() => null);
    throw e;
  }
  return true;
}

/**
 * A praça deste aparelho mudou: conta ao servidor, senão ele continua avisando pela lista velha.
 * Silencioso de propósito — é um ajuste de bastidor, não pode atrapalhar quem está escolhendo.
 */
export async function atualizarCategoriasDoAviso() {
  if (!(await pushLigado()) || localStorage.getItem("avisoCozinha") !== "1") return;
  try {
    await assinarPush(true);
  } catch (e) {
    /* tenta de novo na próxima vez que mexerem nisto */
  }
}

/** Desliga o aviso no celular deste aparelho. */
export async function desassinarPush() {
  if (!podePush()) return;
  try {
    const reg = await registro();
    const sub = await reg.pushManager.getSubscription();
    if (!sub) return;
    await mesasApi("mesa-push-sub", { remover: true, endpoint: sub.endpoint }).catch(() => null);
    await sub.unsubscribe().catch(() => null);
  } catch (e) {
    /* não deu para desligar: tudo bem, não trava */
  }
}
