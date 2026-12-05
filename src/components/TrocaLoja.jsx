// Dono (ou aparelho) com acesso a mais de uma loja: lança um pedido na outra loja e volta.
// Trocar recarrega o sistema na loja escolhida: cardápio, estoque, pedidos e a impressora passam a
// ser os dela. Enquanto estiver fora da loja de sempre, uma faixa em todas as telas mostra onde está
// e o botão de voltar.
import { useEffect } from "react";
import { MULTI, getLoja } from "../loja";
import { escolherLoja, useTenant } from "../tenant";
import { esteAparelhoImprime } from "../utils/print";
import "../styles/TrocaLoja.css";

const CASA = "mesas_loja_casa";
export function lojaCasa() {
  try {
    return localStorage.getItem(CASA) || "";
  } catch {
    return "";
  }
}

export function irParaLoja(id, nomeAtual = "esta loja") {
  const atual = getLoja();
  if (!id || id === atual) return;
  const casa = lojaCasa();
  if (!casa && esteAparelhoImprime() && !window.confirm(`Este aparelho é o que imprime os pedidos da ${nomeAtual}. Enquanto ele estiver na outra loja, os pedidos daqui não saem na impressora. Trocar mesmo assim?`)) return;
  try {
    if (!casa) localStorage.setItem(CASA, atual);
    if (id === (casa || atual)) localStorage.removeItem(CASA);
  } catch {
    /* sem armazenamento: troca sem a faixa de voltar */
  }
  escolherLoja(id);
}

/** Faixa no topo de todas as telas quando o aparelho está numa loja que não é a de sempre. */
export function FaixaOutraLoja() {
  const t = useTenant();
  const casa = lojaCasa();
  const atual = getLoja();
  useEffect(() => {
    if (casa && casa === atual) {
      try {
        localStorage.removeItem(CASA);
      } catch {
        /* nada */
      }
    }
  }, [casa, atual]);
  if (!MULTI || !casa || casa === atual) return null;
  const lojaCasaInfo = (t.lojas || []).find((l) => l.id === casa);
  if (!lojaCasaInfo) return null;
  return (
    <div className="troca-faixa no-print" role="status">
      <span>
        Você está na <b>{t.loja?.name || "outra loja"}</b>. Pedidos e impressão vão para esta loja.
      </span>
      <button type="button" onClick={() => irParaLoja(casa)}>Voltar para {lojaCasaInfo.name || "a loja"}</button>
    </div>
  );
}

/** No Painel: a loja aberta e o botão para lançar na outra (só quem tem acesso a mais de uma). */
export function SeletorLoja() {
  const t = useTenant();
  const atual = getLoja();
  const outras = (t.lojas || []).filter((l) => l.id !== atual && l.active !== false);
  if (!MULTI || !outras.length) return null;
  return (
    <div className="troca-seletor no-print">
      <span className="troca-aqui">
        Loja aberta: <b>{t.loja?.name || "esta loja"}</b>
      </span>
      <span className="troca-botoes">
        {outras.map((l) => (
          <button key={l.id} type="button" onClick={() => irParaLoja(l.id, t.loja?.name || "esta loja")}>
            Lançar na {l.name || "outra loja"}
          </button>
        ))}
      </span>
    </div>
  );
}
