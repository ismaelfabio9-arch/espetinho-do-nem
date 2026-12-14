// Acompanhamento do pedido (tipo a tela do iFood): o cliente, sem login, acompanha o status pela
// página que recebeu no link (confirmação do pedido / mensagem de WhatsApp). Confere de novo a cada
// 12s enquanto o pedido não chegar ("Entregue") — sem tempo real, porque o cliente não está logado.
import { useEffect, useState } from "react";
import { getLoja } from "../../loja";
import { mesasApi } from "../../tenant";
import useNomeLoja from "../../hooks/useNomeLoja";
import { ClienteTopo, useTemaClaro } from "../../components/cliente/Cliente";
import { mapaDaLoja, useEntrega, moeda } from "../../utils/entrega";
import "../../styles/Cliente/AcompanharPedido.css";

const PASSOS = [
  { passo: 1, texto: "Pedido recebido", emoji: "🧾" },
  { passo: 2, texto: "Em preparo", emoji: "👨‍🍳" },
  { passo: 3, texto: "Pronto", emoji: "✅" },
  { passo: 4, texto: "Entregue", emoji: "🎉" },
];

function useAcompanhamento(pedidoId) {
  const [estado, setEstado] = useState({ carregando: true, dado: null, erro: "" });
  useEffect(() => {
    let vivo = true;
    async function conferir() {
      try {
        const r = await mesasApi("pedido-acompanhar", { loja: getLoja(), pedidoId }, false);
        if (vivo) setEstado({ carregando: false, dado: r, erro: "" });
      } catch {
        if (vivo) setEstado((e) => ({ ...e, carregando: false, erro: "Não foi possível agora. Tentando de novo…" }));
      }
    }
    conferir();
    const t = setInterval(conferir, 12000);
    return () => {
      vivo = false;
      clearInterval(t);
    };
  }, [pedidoId]);
  return estado;
}

export default function AcompanharPedido({ pedidoId }) {
  useTemaClaro();
  const nomeLoja = useNomeLoja();
  const entrega = useEntrega();
  const { carregando, dado, erro } = useAcompanhamento(pedidoId);

  useEffect(() => {
    const antes = document.title;
    document.title = nomeLoja ? `Pedido · ${nomeLoja}` : "Acompanhar pedido";
    return () => {
      document.title = antes;
    };
  }, [nomeLoja]);

  const retirada = dado?.modo === "retirada";
  const passos = PASSOS.map((p) => (p.passo === 3 ? { ...p, texto: retirada ? "Pronto para retirar" : "Pronto, saiu para entrega" } : p));
  const passoAtual = dado?.existe ? dado.passo : 0;

  const mapaUrl = mapaDaLoja(entrega);

  return (
    <div className="online cl-pagina acompanhar">
      <ClienteTopo nome={nomeLoja} linha={dado?.numero ? `Pedido #${dado.numero}` : "Acompanhar pedido"} />
      <section className="online-feito acomp-card">
        {carregando && !dado ? (
          <p className="acomp-msg">Carregando o pedido…</p>
        ) : !dado?.existe ? (
          <p className="acomp-msg">Não achamos esse pedido. Confira se o link está certo, ou fale com a loja.</p>
        ) : (
          <>
            <ol className="acomp-linha">
              {passos.map((p) => (
                <li key={p.passo} className={p.passo <= passoAtual ? "feito" : ""}>
                  <span className="acomp-bola" aria-hidden="true">{p.passo <= passoAtual ? p.emoji : ""}</span>
                  <span>{p.texto}</span>
                </li>
              ))}
            </ol>
            <p className="acomp-situacao">{dado.texto}</p>
            {dado.ifood?.texto && (
              <div className="acomp-ifood">
                <p>
                  🛵 <strong>{dado.ifood.texto}</strong>
                  {dado.ifood.entregador ? ` · ${dado.ifood.entregador}` : ""}
                </p>
                {dado.ifood.codigoEntrega && (
                  <p className="acomp-ifood-codigo">
                    Código de entrega: <strong>{dado.ifood.codigoEntrega}</strong>
                    <br />
                    <small>Fale este código para o entregador quando ele chegar.</small>
                  </p>
                )}
                {/^https:\/\//.test(dado.ifood.rastreio || "") && (
                  <a className="online-btn acomp-ifood-link" href={dado.ifood.rastreio} target="_blank" rel="noopener noreferrer">
                    Acompanhar o entregador
                  </a>
                )}
              </div>
            )}
            {Array.isArray(dado.itens) && dado.itens.length > 0 && (
              <ul className="acomp-itens">
                {dado.itens.map((i, k) => (
                  <li key={k}>{i.qtd}x {i.nome}</li>
                ))}
              </ul>
            )}
            <p className="acomp-total">Total: <strong>R$ {moeda(dado.total)}</strong></p>
            {dado.modo === "entrega" && dado.endereco && <p className="acomp-endereco">Entregando em: {dado.endereco}</p>}
            {erro && <p className="acomp-erro">{erro}</p>}
          </>
        )}
        {mapaUrl && (
          <a className="online-btn acomp-mapa" href={mapaUrl} target="_blank" rel="noopener noreferrer">
            Ver a loja no mapa
          </a>
        )}
      </section>
    </div>
  );
}
