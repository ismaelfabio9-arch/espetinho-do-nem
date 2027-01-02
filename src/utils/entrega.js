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

// Horário "HH:MM" arrumado, ou "" se não der.
const hhmm = (t) => {
  const m = /^(\d{1,2}):?(\d{2})$/.exec(String(t ?? "").trim());
  if (!m) return "";
  return `${String(Math.min(23, Number(m[1]))).padStart(2, "0")}:${String(Math.min(59, Number(m[2]))).padStart(2, "0")}`;
};
const minHHMM = (t) => {
  const s = hhmm(t);
  return s ? Number(s.slice(0, 2)) * 60 + Number(s.slice(3)) : null;
};

// Horário de funcionamento: { usar, semana: { 0..6: [{de,ate}] } }. Dia sem faixa = fechado nesse dia.
export function lerHorarios(e) {
  const h = e?.horarios || {};
  const semana = {};
  for (let d = 0; d < 7; d++) {
    const lista = (Array.isArray(h.semana?.[d]) ? h.semana[d] : [])
      .map((r) => ({ de: hhmm(r?.de), ate: hhmm(r?.ate) }))
      .filter((r) => r.de && r.ate)
      .slice(0, 3);
    semana[d] = lista;
  }
  return { usar: h.usar === true, semana };
}

// A loja está aberta agora pelo horário? (sem agenda = sempre aberta pelo horário)
export function lojaNoHorario(entrega, agora = new Date()) {
  const { usar, semana } = lerHorarios(entrega);
  if (!usar) return true;
  const m = agora.getHours() * 60 + agora.getMinutes();
  const dia = agora.getDay();
  const dentro = (lista, soVirada) =>
    (lista || []).some((r) => {
      const i = minHHMM(r.de);
      const f = minHHMM(r.ate);
      if (i === null || f === null) return false;
      return soVirada ? i > f && m < f : i < f ? m >= i && m < f : m >= i || m < f;
    });
  return dentro(semana[dia], false) || dentro(semana[(dia + 6) % 7], true);
}

// Texto "Abre hoje às 18:00" / "Abre amanhã às 11:00" / "Abre sáb às 18:00". "" se nunca.
export function proximaAbertura(entrega, agora = new Date()) {
  const { usar, semana } = lerHorarios(entrega);
  if (!usar) return "";
  const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
  const m = agora.getHours() * 60 + agora.getMinutes();
  for (let off = 0; off <= 7; off++) {
    const d = (agora.getDay() + off) % 7;
    const faixas = (semana[d] || []).slice().sort((a, b) => minHHMM(a.de) - minHHMM(b.de));
    for (const r of faixas) {
      if (off === 0 && minHHMM(r.de) <= m) continue;
      return off === 0 ? `Abre hoje às ${r.de}` : off === 1 ? `Abre amanhã às ${r.de}` : `Abre ${DIAS[d]} às ${r.de}`;
    }
  }
  return "";
}

export function lerEntrega(cfg) {
  const e = cfg?.entrega || {};
  const modoTaxa = e.modoTaxa === "km" ? "km" : "fixa";
  return {
    ligado: e.ligado === true,
    retirada: e.retirada === true,
    // Só com o pedido pago antes: o cliente paga o Pix online (paggpix) e o pedido só cai no
    // painel quando o dinheiro entra. Sem isto, o cardápio também aceita pagar na entrega.
    pagoAntes: e.pagoAntes === true,
    // A maquininha vai junto com o entregador. Sem isto a entrega só aceita dinheiro e Pix,
    // porque na rua não há como passar o cartão.
    cartaoNaEntrega: e.cartaoNaEntrega === true,
    modoTaxa,
    taxa: valor(e.taxa),
    loja: lerLoja(e.loja),
    endereco: String(e.endereco || "").trim().slice(0, 200),
    faixas: lerFaixas(e.faixas),
    horarios: lerHorarios(e),
    // iFood Entrega ligado pela IFTech: o cardápio pede o endereço em partes (CEP, rua, número…) e o GPS.
    ifood: cfg?.entregaIfood === true,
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

// Arruma o horário para salvar: só faixas completas (de e ate), no máximo 3 por dia.
function limparHorarios(h) {
  const semana = {};
  for (let d = 0; d < 7; d++) {
    semana[d] = (Array.isArray(h?.semana?.[d]) ? h.semana[d] : [])
      .map((r) => ({ de: hhmm(r?.de), ate: hhmm(r?.ate) }))
      .filter((r) => r.de && r.ate)
      .slice(0, 3);
  }
  return { usar: h?.usar === true, semana };
}

export function salvarEntrega(e) {
  const modoTaxa = e.modoTaxa === "km" ? "km" : "fixa";
  const dados = {
    ligado: !!e.ligado,
    retirada: !!e.retirada,
    pagoAntes: !!e.pagoAntes,
    cartaoNaEntrega: !!e.cartaoNaEntrega,
    modoTaxa,
    taxa: valor(e.taxa),
    loja: lerLoja(e.loja) || null,
    endereco: String(e.endereco || "").trim().slice(0, 200),
    faixas: lerFaixas(e.faixas),
    horarios: limparHorarios(e.horarios),
  };
  return setDoc(doc(db, ...L(), "configuracoes", "loja"), { entrega: dados }, { merge: true });
}

/** Link do mapa da loja para o cliente: pelo ponto marcado no GPS ou, sem ele, pelo endereço. */
export function mapaDaLoja(entrega) {
  if (entrega?.loja) return `https://www.google.com/maps/search/?api=1&query=${entrega.loja.lat},${entrega.loja.lng}`;
  if (entrega?.endereco) return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(entrega.endereco)}`;
  return null;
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

// Pega a localização do GPS com um limite de tempo nosso por cima do do navegador: em alguns
// aparelhos/navegadores o getCurrentPosition trava para sempre (não chama nem sucesso nem erro) se a
// permissão de localização ficou travada de um jeito estranho — sem isso a tela fica "Pegando a
// localização…" sem nunca avisar que não deu certo.
export function pegarPosicao({ sucesso, erro, semGps, ms = 16000 }) {
  if (!navigator.geolocation) return semGps?.();
  let acabou = false;
  const t = setTimeout(() => {
    acabou = true;
    erro?.({ code: 3 });
  }, ms);
  navigator.geolocation.getCurrentPosition(
    (p) => {
      if (acabou) return;
      clearTimeout(t);
      sucesso?.(p);
    },
    (e) => {
      if (acabou) return;
      clearTimeout(t);
      erro?.(e);
    },
    { enableHighAccuracy: true, timeout: ms, maximumAge: 0 }
  );
}

// Só o horário de funcionamento (o robô do WhatsApp e o cardápio online usam o mesmo).
export function salvarHorarios(h) {
  return setDoc(doc(db, ...L(), "configuracoes", "loja"), { entrega: { horarios: limparHorarios(h) } }, { merge: true });
}

const DIAS_NOME = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

/**
 * O que está pela metade no horário de funcionamento, para avisar ANTES de salvar.
 *
 * lerHorarios joga fora calada a faixa que tem só um dos dois horários. Quem escreveu "abre 18:00"
 * e esqueceu o "fecha" perdia o dia inteiro: o cardápio online dizia fechado e ninguém entendia
 * por quê. Em vez de adivinhar um horário de fechar, a tela não deixa salvar assim.
 */
export function horariosPelaMetade(horarios) {
  if (horarios?.usar !== true) return [];
  const ruins = [];
  for (let d = 0; d < 7; d++) {
    const lista = Array.isArray(horarios?.semana?.[d]) ? horarios.semana[d] : [];
    lista.forEach((r, i) => {
      const de = hhmm(r?.de);
      const ate = hhmm(r?.ate);
      if (de && ate) return;
      if (!de && !ate) return; // linha em branco: a pessoa só não usou, e lerHorarios ignora
      ruins.push({ dia: d, linha: i, nome: DIAS_NOME[d], falta: de ? "fecha" : "abre" });
    });
  }
  return ruins;
}

/** "Na terça falta o horário de fechar." — a frase que a tela mostra. */
export function textoHorariosPelaMetade(ruins) {
  if (!ruins?.length) return "";
  const um = ruins[0];
  const resto = ruins.length > 1 ? ` E falta horário em mais ${ruins.length - 1} ${ruins.length === 2 ? "dia" : "dias"}.` : "";
  return `Na ${um.nome} falta o horário de ${um.falta}. Preencha os dois, ou apague a linha: do jeito que está, o dia fica fechado no cardápio.${resto}`;
}
