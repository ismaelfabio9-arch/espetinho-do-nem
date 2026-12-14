// WhatsApp da loja (Configurações → WhatsApp da loja), em configuracoes/loja.whatsapp.
// Fica em configuracoes/loja porque o cliente (cardápio online e QR da mesa, sem login) também lê.
import { useEffect, useState } from "react";
import { doc, onSnapshot, setDoc } from "../firestore";
import { db } from "../firebase";
import { L } from "../loja";

/** Só os dígitos, com 55 na frente quando vier só DDD + número. "" se não for um número válido. */
export function numeroWhats(v) {
  const d = String(v || "").replace(/\D/g, "");
  if (d.length < 10) return "";
  return d.length <= 11 ? `55${d}` : d.slice(0, 13);
}

/** Link do WhatsApp com a mensagem pronta. */
export const linkWhats = (numero, texto = "") => `https://wa.me/${numeroWhats(numero)}${texto ? `?text=${encodeURIComponent(texto)}` : ""}`;

// Qual WhatsApp a equipe usa para falar com o cliente (celular com WhatsApp normal e Business):
// configuracoes/loja.appWhats = "business" | "normal" | "" (o celular escolhe). O dono escolhe em
// Configurações. No Android o link abre direto o app certo; sem esse app, cai no wa.me de sempre.
const PACOTE = { business: "com.whatsapp.w4b", normal: "com.whatsapp" };
const ehAndroid = () => typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent || "");

/** Link para a equipe: abre o WhatsApp escolhido pelo dono (Android). numero vazio = escolher o contato. */
export function linkWhatsEquipe(numero, texto = "", app = "") {
  const n = numeroWhats(numero);
  const web = n ? linkWhats(n, texto) : `https://wa.me/${texto ? `?text=${encodeURIComponent(texto)}` : ""}`;
  if (!PACOTE[app] || !ehAndroid()) return web;
  const q = [n && `phone=${n}`, texto && `text=${encodeURIComponent(texto)}`].filter(Boolean).join("&");
  return `intent://send/?${q}#Intent;scheme=whatsapp;package=${PACOTE[app]};S.browser_fallback_url=${encodeURIComponent(web)};end`;
}

// Uma leitura só para a tela toda (cada pedido usa o mesmo valor).
let appAtual = "";
let appBase = "";
let pararApp = null;
const ouvintes = new Set();
export function useAppWhats() {
  const [app, setApp] = useState(appAtual);
  useEffect(() => {
    let base = "";
    try {
      base = L().join("/");
    } catch {
      return undefined; // sem loja escolhida (ex.: Painel do Dono): link comum
    }
    if (appBase !== base) {
      pararApp?.();
      appBase = base;
      appAtual = "";
      pararApp = onSnapshot(
        doc(db, ...base.split("/").filter(Boolean), "configuracoes", "loja"),
        (s) => {
          appAtual = String(s.data()?.appWhats || "");
          ouvintes.forEach((f) => f(appAtual));
        },
        () => {}
      );
    }
    ouvintes.add(setApp);
    setApp(appAtual);
    return () => ouvintes.delete(setApp);
  }, []);
  return app;
}

export const salvarAppWhats = (app) => setDoc(doc(db, ...L(), "configuracoes", "loja"), { appWhats: PACOTE[app] ? app : "" }, { merge: true });

/** Atributos do link para a equipe: o intent do Android abre na mesma aba (o app assume). */
export function propsWhatsEquipe(numero, texto, app) {
  const href = linkWhatsEquipe(numero, texto, app);
  return href.startsWith("intent:") ? { href } : { href, target: "_blank", rel: "noopener noreferrer" };
}

/** (81) 9 9245-8934 para mostrar. */
export function mostrarFone(v) {
  const d = numeroWhats(v).replace(/^55/, "");
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d[2]} ${d.slice(3, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return d;
}

export function useWhatsLoja(base = L()) {
  const [numero, setNumero] = useState("");
  const chave = base.join("/");
  useEffect(
    () =>
      onSnapshot(
        doc(db, ...chave.split("/"), "configuracoes", "loja"),
        (s) => setNumero(numeroWhats(s.data()?.whatsapp)),
        () => setNumero("")
      ),
    [chave]
  );
  return numero;
}

export const salvarWhatsLoja = (v) => setDoc(doc(db, ...L(), "configuracoes", "loja"), { whatsapp: numeroWhats(v) }, { merge: true });

// WhatsApp do motoboy (ou grupo de entregadores): pra onde vai o botão "Chamar motoboy" nos pedidos
// de entrega. Fica em configuracoes/loja.motoboy — só o garçom/dono usa, o cliente não vê isso.
export function useMotoboy() {
  const [numero, setNumero] = useState("");
  useEffect(
    () =>
      onSnapshot(
        doc(db, ...L(), "configuracoes", "loja"),
        (s) => setNumero(numeroWhats(s.data()?.motoboy)),
        () => setNumero("")
      ),
    []
  );
  return numero;
}

export const salvarMotoboy = (v) => setDoc(doc(db, ...L(), "configuracoes", "loja"), { motoboy: numeroWhats(v) }, { merge: true });

/** Mensagem pronta para o motoboy com os dados do pedido de entrega. */
export function textoMotoboy(pedido, nomeLoja) {
  const linhas = [
    `🛵 Entrega${pedido.numero ? ` #${pedido.numero}` : ""} - ${nomeLoja || "loja"}`,
    `Cliente: ${pedido.cliente || ""}${pedido.telefone ? ` · ${mostrarFone(pedido.telefone)}` : ""}`,
    pedido.endereco ? `Endereço: ${pedido.endereco}${pedido.referencia ? ` (ref.: ${pedido.referencia})` : ""}` : "",
    `Pagamento: ${pedido.pagamento || ""}${pedido.pagamento === "Dinheiro" && pedido.troco ? ` · troco para R$ ${Number(pedido.troco).toFixed(2).replace(".", ",")}` : ""}`,
    `Total do pedido: R$ ${Number(pedido.total || 0).toFixed(2).replace(".", ",")}`,
  ];
  return linhas.filter(Boolean).join("\n");
}
