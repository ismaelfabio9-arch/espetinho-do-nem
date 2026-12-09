// Cardápio online (pedido de casa, plano Premium): configuração do dono em configuracoes/loja.entrega
//   Taxa fixa:        { ligado, retirada, modoTaxa: "fixa", taxa: 5 }
//   Taxa por km (GPS):{ ligado, retirada, modoTaxa: "km", loja: { lat, lng }, faixas: [{ ateKm: 3, valor: 5 }, …] }
// Fica em configuracoes/loja porque o cliente (sem login) também lê, para mostrar a taxa e se a loja está aberta.
// Na taxa por km o cliente compartilha a localização; o servidor (/mesas/api/entrega) é quem calcula a
// distância e a taxa de verdade (não confia no que vem do navegador).
import { useEffect, useState } from "react";
import { doc, onSnapshot, setDoc } from "../firestore";
import { db } from "../firebase";
import { L } from "../loja";

const valor = (v) => {
  const n = Number(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) && n > 0 && n < 1000 ? Math.round(n * 100) / 100 : 0;
};
const km = (v) => {
  const n = Number(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) && n > 0 && n <= 100 ? Math.round(n * 100) / 100 : 0;
};
const coord = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && Math.abs(n) <= 180 ? n : null;
};

// Ponto da loja só vale com latitude e longitude válidas.
export function lerLoja(l) {
  const lat = coord(l?.lat);
  const lng = coord(l?.lng);
  return lat !== null && lng !== null && (lat !== 0 || lng !== 0) ? { lat, lng } : null;
}

// Faixas ordenadas da menor para a maior distância, sem lixo.
export function lerFaixas(fs) {
  const lista = (Array.isArray(fs) ? fs : [])
    .map((f) => ({ ateKm: km(f?.ateKm), valor: valor(f?.valor) }))
    .filter((f) => f.ateKm > 0 && f.valor > 0)
    .sort((a, b) => a.ateKm - b.ateKm)
    .slice(0, 8);
  return lista;
}

export function lerEntrega(cfg) {
  const e = cfg?.entrega || {};
  const modoTaxa = e.modoTaxa === "km" ? "km" : "fixa";
  return {
    ligado: e.ligado === true,
    retirada: e.retirada === true,
    modoTaxa,
    taxa: valor(e.taxa),
    loja: lerLoja(e.loja),
    faixas: lerFaixas(e.faixas),
    carregado: !!cfg,
  };
}

export function useEntrega() {
  const [e, setE] = useState(() => ({ ...lerEntrega(null), carregado: false }));
  useEffect(
    () =>
      onSnapshot(
        doc(db, ...L(), "configuracoes", "loja"),
        (s) => setE({ ...lerEntrega(s.data() || {}), carregado: true }),
        () => setE({ ...lerEntrega(null), carregado: true })
      ),
    []
  );
  return e;
}

export function salvarEntrega(e) {
  const modoTaxa = e.modoTaxa === "km" ? "km" : "fixa";
  const dados = {
    ligado: !!e.ligado,
    retirada: !!e.retirada,
    modoTaxa,
    taxa: valor(e.taxa),
    loja: lerLoja(e.loja) || null,
    faixas: lerFaixas(e.faixas),
  };
  return setDoc(doc(db, ...L(), "configuracoes", "loja"), { entrega: dados }, { merge: true });
}

// Distância em km entre dois pontos {lat,lng} (fórmula de haversine).
export function distanciaKm(a, b) {
  if (!a || !b) return null;
  const R = 6371;
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.min(1, Math.sqrt(s))) * 100) / 100;
}

// Taxa para uma distância (km). Retorna o valor da faixa, ou null se estiver fora da área de entrega.
export function taxaPorDistancia(faixas, distancia) {
  if (!(distancia >= 0)) return null;
  const f = lerFaixas(faixas).find((x) => distancia <= x.ateKm);
  return f ? f.valor : null;
}

export const moeda = (v) => Number(v || 0).toFixed(2).replace(".", ",");
