// Taxas da maquininha (Configurações → Taxas da maquininha). Ficam em configuracoes/loja.taxasCartao:
//   { debito: 1.99, credito: 4.98, passarDebito: true, passarCredito: true }
// "Passar para o cliente": o total no cartão sobe o suficiente para a loja receber o valor da conta
// depois que a maquininha tira a taxa (valor / (1 − taxa)). Sem marcar, a loja absorve a taxa.
// O cliente da mesa também lê (aviso no cardápio do QR Code), por isso fica em configuracoes/loja.
import { useEffect, useState } from "react";
import { doc, onSnapshot, setDoc } from "../firestore";
import { db } from "../firebase";
import { L } from "../loja";

const pct = (v) => {
  const n = Number(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) && n > 0 && n < 30 ? Math.round(n * 100) / 100 : 0;
};

// Taxa do Pix no QR Code (paggpix): fixa em 0,85%, não dá para alterar. Só dá para ligar ou não o repasse.
export const TAXA_PIX_QR = 0.85;

export function lerTaxas(cfg) {
  const t = cfg?.taxasCartao || {};
  return {
    debito: pct(t.debito),
    credito: pct(t.credito),
    passarDebito: t.passarDebito === true,
    passarCredito: t.passarCredito === true,
    // Taxa fixa do Pix no QR Code. Repassada só quando passarPix está ligado.
    pix: TAXA_PIX_QR,
    passarPix: t.passarPix === true,
    // Crédito parcelado: taxa por quantidade de parcelas. [{ n: 2, taxa: 5.5 }, ...].
    parcelas: lerParcelas(t.parcelas),
    passarParcelado: t.passarParcelado === true,
  };
}

/** Normaliza a lista de parcelas: só n >= 2 com taxa > 0, sem repetir, em ordem. */
function lerParcelas(lista) {
  if (!Array.isArray(lista)) return [];
  const vistos = new Set();
  return lista
    .map((p) => ({ n: Math.round(Number(p?.n) || 0), taxa: pct(p?.taxa) }))
    .filter((p) => p.n >= 2 && p.n <= 24 && p.taxa > 0 && !vistos.has(p.n) && vistos.add(p.n))
    .sort((a, b) => a.n - b.n);
}

/** Total no Pix do QR Code com a taxa repassada: { taxaPct, taxa, total }. Igual ao totalNoCartao. */
export function totalNoPix(valor, taxas) {
  const taxaPct = taxas && taxas.passarPix ? taxas.pix : 0;
  const base = Math.round(Number(valor || 0) * 100) / 100;
  if (!taxaPct) return { taxaPct: 0, taxa: 0, total: base };
  const total = Math.ceil((base / (1 - taxaPct / 100)) * 100 - 1e-6) / 100;
  return { taxaPct, taxa: Math.round((total - base) * 100) / 100, total };
}

/**
 * Taxa que entra na conta para a forma de pagamento; 0 se a loja absorve.
 * No crédito, `parcelas` escolhe a taxa: 1 (à vista) usa `credito`; 2+ usa a taxa cadastrada para
 * aquela quantidade de parcelas (só quando "passar parcelado" está ligado).
 */
export function taxaRepassada(taxas, forma, parcelas = 1) {
  if (!taxas) return 0;
  if (forma === "Débito") return taxas.passarDebito ? taxas.debito : 0;
  if (forma === "Crédito") {
    const n = Math.round(Number(parcelas) || 1);
    if (n >= 2) {
      if (!taxas.passarParcelado) return 0;
      const f = (taxas.parcelas || []).find((p) => p.n === n);
      return f ? f.taxa : 0;
    }
    return taxas.passarCredito ? taxas.credito : 0;
  }
  return 0;
}

/** Total no cartão com a taxa repassada: { taxaPct, taxa, total }. parcelas: nº de vezes no crédito. */
export function totalNoCartao(valor, taxas, forma, parcelas = 1) {
  const taxaPct = taxaRepassada(taxas, forma, parcelas);
  const base = Math.round(Number(valor || 0) * 100) / 100;
  if (!taxaPct) return { taxaPct: 0, taxa: 0, total: base };
  const total = Math.ceil((base / (1 - taxaPct / 100)) * 100 - 1e-6) / 100;
  return { taxaPct, taxa: Math.round((total - base) * 100) / 100, total };
}

/** Alguma taxa é repassada? (para o aviso no cardápio do cliente) */
export const repassaAlguma = (t) => (t.passarDebito && t.debito > 0) || (t.passarCredito && t.credito > 0);

export function useTaxas(base = L()) {
  const [taxas, setTaxas] = useState(() => lerTaxas(null));
  const chave = base.join("/");
  useEffect(
    () =>
      onSnapshot(
        doc(db, ...chave.split("/"), "configuracoes", "loja"),
        (s) => setTaxas(lerTaxas(s.data())),
        () => setTaxas(lerTaxas(null))
      ),
    [chave]
  );
  return taxas;
}

export function salvarTaxas(t) {
  const parcelas = (Array.isArray(t.parcelas) ? t.parcelas : [])
    .map((p) => ({ n: Math.round(Number(p?.n) || 0), taxa: pct(p?.taxa) }))
    .filter((p) => p.n >= 2 && p.n <= 24 && p.taxa > 0);
  return setDoc(
    doc(db, ...L(), "configuracoes", "loja"),
    { taxasCartao: { debito: pct(t.debito), credito: pct(t.credito), passarDebito: !!t.passarDebito, passarCredito: !!t.passarCredito, passarPix: !!t.passarPix, parcelas, passarParcelado: !!t.passarParcelado } },
    { merge: true }
  );
}
