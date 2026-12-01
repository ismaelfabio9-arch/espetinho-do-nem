import { doc, runTransaction } from "../firestore";
import { db } from "../firebase";
import { L } from "../loja";

/**
 * Número curto do pedido para a comanda (1, 2, 3...), que recomeça todo dia.
 * O código do pedido no Firebase é comprido (letras e números); aqui cada pedido ganha
 * o próximo número do dia, guardado em contadores/pedidos. Reimprimir o mesmo pedido
 * (ou a mesma mesa aberta) mostra o mesmo número. Sem internet, cada aparelho usa a própria
 * sequência do dia com uma letra (ex.: B7), para a comanda nunca sair sem número.
 */

/** Letra deste aparelho (a 1ª do nome do aparelho, ou uma sorteada uma vez e guardada). */
function letraDoAparelho() {
  try {
    let l = localStorage.getItem("iftech_letra_aparelho");
    if (!l) {
      const nome = (localStorage.getItem("iftech_nome_aparelho") || "").normalize("NFD").replace(/[^A-Za-z]/g, "").toUpperCase();
      l = nome[0] || "ABCDEFGHJKLMNPRSTUVWXZ"[Math.floor(Math.random() * 22)];
      localStorage.setItem("iftech_letra_aparelho", l);
    }
    return l;
  } catch {
    return "X";
  }
}

/** Número sem internet: sequência do dia deste aparelho (o mesmo pedido mantém o mesmo número). */
function numeroLocal(pedidoId, hoje) {
  try {
    const chave = "iftech_numeros_offline";
    let d = JSON.parse(localStorage.getItem(chave) || "{}");
    if (d.dia !== hoje) d = { dia: hoje, ultimo: 0, ids: {} };
    if (!d.ids[pedidoId]) {
      d.ultimo += 1;
      d.ids[pedidoId] = `${letraDoAparelho()}${d.ultimo}`;
      localStorage.setItem(chave, JSON.stringify(d));
    }
    return d.ids[pedidoId];
  } catch {
    return "";
  }
}
export async function numeroDoPedido(pedidoId) {
  if (!pedidoId) return "";
  try {
    const ref = doc(db, ...L(), "contadores", "pedidos");
    const hoje = new Date().toLocaleDateString("sv-SE"); // AAAA-MM-DD no horário do aparelho
    if (typeof navigator !== "undefined" && navigator.onLine === false) return numeroLocal(pedidoId, hoje);
    // Espera no máximo 2,5 s: a janela de impressão precisa abrir logo depois do toque.
    const limite = new Promise((resolve) => setTimeout(() => resolve(""), 2500));
    const contar = runTransaction(db, async (t) => {
      const snap = await t.get(ref);
      const dados = snap.exists() ? snap.data() : {};
      const mesmoDia = dados.dia === hoje;
      const ids = mesmoDia ? dados.ids || {} : {};
      if (ids[pedidoId]) return ids[pedidoId];
      const numero = (mesmoDia ? Number(dados.ultimo) || 0 : 0) + 1;
      t.set(ref, { dia: hoje, ultimo: numero, ids: { ...ids, [pedidoId]: numero } });
      return numero;
    }).catch((erro) => {
      console.error("Número do pedido:", erro);
      return "";
    });
    const numero = await Promise.race([contar, limite]);
    return numero || numeroLocal(pedidoId, hoje);
  } catch (erro) {
    console.error("Número do pedido:", erro);
    return "";
  }
}
