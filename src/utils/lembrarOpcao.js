// Sabor novo digitado na hora (ex.: bolo de pote de maracujá): fica guardado no produto e, da próxima vez,
// já aparece como opção para tocar (garçom, QR Code e cardápio online).
import { L } from "../loja";
import { db } from "../firebase";
import { doc, getDoc, updateDoc } from "../firestore";
import { registrar } from "./registro";

export const MAX_OPCOES = 30;
const semAcento = (s) => String(s || "").trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/** "maracujá  com  coco" → "Maracujá com coco". */
export function limparOpcaoNova(t) {
  const s = String(t || "").replace(/[<>{}[\]|\\]/g, "").replace(/\s+/g, " ").trim().slice(0, 40);
  return s ? s[0].toUpperCase() + s.slice(1) : "";
}

/** A opção que já existe com o mesmo nome (sem ligar para acento e maiúscula), ou null. */
export const opcaoIgual = (opcoes, nome) => (opcoes || []).find((o) => semAcento(o) === semAcento(nome)) || null;

export async function lembrarOpcao(produtoId, grupoNome, opcao) {
  if (!produtoId || !grupoNome || !opcao) return false;
  try {
    const ref = doc(db, ...L(), "produtos", String(produtoId));
    const snap = await getDoc(ref);
    const m = snap.exists() ? snap.data().montagem : null;
    if (!m || !Array.isArray(m.escolhas)) return false;
    let mudou = false;
    const escolhas = m.escolhas.map((g) => {
      if (g?.nome !== grupoNome || opcaoIgual(g.opcoes, opcao) || (g.opcoes || []).length >= MAX_OPCOES) return g;
      mudou = true;
      return { ...g, opcoes: [...(g.opcoes || []), opcao] };
    });
    if (!mudou) return false;
    await updateDoc(ref, { montagem: { ...m, escolhas } });
    registrar({ area: "cardapio", acao: "Nova opção", texto: `${snap.data().nome || "Produto"}: ${grupoNome.toLowerCase()} ${opcao}` });
    return true;
  } catch {
    return false;
  }
}
