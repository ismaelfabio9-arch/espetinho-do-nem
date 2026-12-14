// Pedido em andamento no topo do cardápio online (tipo o iFood): quem já pediu vê a situação do
// pedido sem sair do cardápio e toca para acompanhar. Guarda só o id do último pedido no aparelho.
import { useEffect, useState } from "react";
import { getLoja, pedidoUrl } from "../../loja";
import { mesasApi } from "../../tenant";

const CHAVE = () => `iftech:meu-pedido:${getLoja()}`;
const VALIDADE = 24 * 3600 * 1000;
const PASSOS = ["Recebido", "Em preparo", "Pronto", "Entregue"];

/** Guarda o pedido que o cliente acabou de fazer, para mostrar a situação no cardápio. */
export function guardarMeuPedido(pedidoId) {
  try {
    if (pedidoId) localStorage.setItem(CHAVE(), JSON.stringify({ id: pedidoId, em: Date.now() }));
  } catch {
    /* sem armazenamento: só não mostra */
  }
}

function lerMeuPedido() {
  try {
    const p = JSON.parse(localStorage.getItem(CHAVE()) || "null");
    return p && p.id && Date.now() - Number(p.em || 0) < VALIDADE ? p.id : null;
  } catch {
    return null;
  }
}

function esquecer() {
  try {
    localStorage.removeItem(CHAVE());
  } catch {
    /* nada */
  }
}

export default function MeuPedido() {
  const [id, setId] = useState(lerMeuPedido);
  const [dado, setDado] = useState(null);
  useEffect(() => {
    if (!id) return undefined;
    let vivo = true;
    async function conferir() {
      try {
        const r = await mesasApi("pedido-acompanhar", { loja: getLoja(), pedidoId: id }, false);
        if (!vivo) return;
        // Pedido já finalizado pela loja (sumiu): não mostra mais.
        if (!r?.existe) {
          esquecer();
          setId(null);
          return;
        }
        setDado(r);
      } catch {
        /* tenta de novo no próximo ciclo */
      }
    }
    conferir();
    const t = setInterval(conferir, 15000);
    return () => {
      vivo = false;
      clearInterval(t);
    };
  }, [id]);
  if (!id || !dado) return null;
  const passo = Number(dado.passo) || 0;
  const retirada = dado.modo === "retirada";
  const texto = passo === 3 ? (retirada ? "Pronto para retirar" : "Saiu para entrega") : dado.texto;
  return (
    <div className="meu-pedido">
      <a className="meu-pedido-card" href={pedidoUrl(id)}>
        <span className="meu-pedido-icone" aria-hidden="true">{passo >= 4 ? "🎉" : passo === 3 ? (retirada ? "🛍️" : "🛵") : passo === 2 ? "👨‍🍳" : "🧾"}</span>
        <span className="meu-pedido-txt">
          <small>Seu pedido{dado.numero ? ` #${dado.numero}` : ""}</small>
          <b>{texto}</b>
          <span className="meu-pedido-passos" aria-label={`Passo ${Math.max(passo, 0)} de 4`}>
            {PASSOS.map((p, i) => (
              <i key={p} className={i < passo ? "feito" : ""} />
            ))}
          </span>
        </span>
        <span className="meu-pedido-ver">Acompanhar ›</span>
      </a>
      {passo >= 4 && (
        <button
          type="button"
          className="meu-pedido-fechar"
          aria-label="Fechar"
          onClick={() => {
            esquecer();
            setId(null);
          }}
        >
          ✕
        </button>
      )}
    </div>
  );
}
