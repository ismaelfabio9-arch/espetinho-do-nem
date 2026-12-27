// Avisar no celular mesmo com o app fechado (Web Push).
// A chave pública é a mesma do sistema IFTech; a privada fica só no servidor.
import { mesasApi } from "./tenant";

const VAPID_PUBLIC_KEY = "BLXEvP_BYwdftgEWN-2Sk0kV2Q1zCI7JbWJwN94yalyGy9lSKZfnyL5-SRvMpmDtCHeCZdtAAkWuKa0LWLpfdV4";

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
