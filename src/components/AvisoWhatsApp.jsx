// Faixa na tela da loja quando o WhatsApp automático cai.
//
// O vigia do servidor olha de 5 em 5 minutos e religa sozinho, mas quando a sessão é derrubada de
// verdade (o aparelho sai da lista de conectados do celular) ninguém consegue religar pelo
// servidor: alguém tem que reconectar no celular. Antes disto o sistema sabia disso e não contava
// a ninguém - a loja só descobria quando um cliente reclamava de não receber o aviso do pedido.
//
// Dois estados de propósito. Ver a faixa vermelha numa oscilação de internet faria a loja mexer em
// Desconectar/Conectar no meio da reconexão, e isso derruba a sessão de vez: cria o problema que
// não existia.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { mesasApi } from "../tenant";
import { useRecurso } from "../recursos";
import "../styles/Garcom/AvisoCaixa.css";

const OLHAR_MS = 5 * 60 * 1000; // o mesmo passo do vigia: olhar mais vezes não traz notícia nova

function faz(quando) {
  const ms = Date.now() - Number(quando || 0);
  if (!quando || !Number.isFinite(ms) || ms < 0) return "";
  const min = Math.floor(ms / 60000);
  if (min < 2) return "agora há pouco";
  if (min < 60) return `há ${min} minutos`;
  const h = Math.floor(min / 60);
  if (h < 24) return h === 1 ? "há 1 hora" : `há ${h} horas`;
  const d = Math.floor(h / 24);
  return d === 1 ? "há 1 dia" : `há ${d} dias`;
}

export default function AvisoWhatsApp() {
  const ligado = useRecurso("whatsapp-auto");
  const [situacao, setSituacao] = useState(null);

  useEffect(() => {
    if (!ligado) return undefined;
    let vivo = true;
    const olhar = async () => {
      let r = null;
      try {
        r = await mesasApi("_whatsapp", { op: "caiu" });
      } catch {
        r = null; // sem rede, ou quem está na tela não é o dono: não inventa alarme
      }
      if (vivo) setSituacao(r && r.ok ? r : null);
    };
    olhar();
    const relogio = setInterval(olhar, OLHAR_MS);
    return () => {
      vivo = false;
      clearInterval(relogio);
    };
  }, [ligado]);

  const estado = situacao?.caiu;
  if (estado !== "derrubado" && estado !== "voltando") return null;

  if (estado === "voltando") {
    const desde = faz(situacao.religadoEm);
    return (
      <div className="aviso-caixa wa-voltando">
        <span className="ai-txt">
          <strong>O WhatsApp está voltando sozinho</strong>
          <span>
            Caiu {desde || "agora há pouco"} e o sistema está reconectando. Não precisa fazer nada; se
            não voltar, este aviso muda de cor.
          </span>
        </span>
      </div>
    );
  }

  const desde = faz(situacao.caiuEm);
  return (
    <div className="aviso-caixa wa-caiu">
      <span className="ai-txt">
        <strong>O WhatsApp da loja desconectou</strong>
        <span>Os clientes pararam de receber os avisos de pedido{desde ? `. Caiu ${desde}` : ""}.</span>
        <span>
          {situacao.motivo === "nao-voltou"
            ? "O sistema tentou reconectar por mais de três horas e não conseguiu. Ele volta a tentar sozinho mais tarde, mas o mais rápido é reconectar pelo celular."
            : "Acontece quando o aparelho é desconectado no celular, ou o WhatsApp fica muito tempo fechado."}
        </span>
      </span>
      <Link className="wa-reconectar" to="/config">
        Reconectar
      </Link>
    </div>
  );
}
