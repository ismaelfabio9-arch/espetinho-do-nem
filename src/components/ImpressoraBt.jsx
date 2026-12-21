// Impressora Bluetooth deste aparelho: o cartão nas Configurações da impressora e o aviso no Painel
// quando ela ficou desconectada (o navegador só deixa conectar com um toque).
import { useEffect, useState } from "react";
import { btConectada, btConectar, btDesconectar, btErro, btImprimirCanvas, btNomeSalvo, btOuvir, btReconectar, btSuportado } from "../utils/impressoraBt";
import { cupomEmCanvas } from "../utils/print";
import { isInstalled } from "../utils/installPrompt";
import "./ImpressoraBt.css";

function useBt() {
  const [, set] = useState(0);
  useEffect(() => btOuvir(() => set((n) => n + 1)), []);
  return { conectada: btConectada(), nome: btNomeSalvo(), erroFundo: btErro() };
}

export function CartaoImpressoraBt({ larguraPapel = "58mm", nomeLoja = "" }) {
  const { conectada, nome, erroFundo } = useBt();
  const [ocupado, setOcupado] = useState("");
  const [erro, setErro] = useState("");
  async function fazer(qual, fn) {
    setErro("");
    setOcupado(qual);
    try {
      await fn();
    } catch (e) {
      if (e?.name !== "NotFoundError") setErro(e?.message || "Não deu certo. Tente de novo.");
    }
    setOcupado("");
  }
  const teste = () =>
    btImprimirCanvas(
      cupomEmCanvas(
        `<div class="linha-central grande">${nomeLoja || "Teste de impressão"}</div><div class="separador"></div><div class="linha-central">Impressora Bluetooth funcionando</div><div class="linha-central pequeno">${new Date().toLocaleString("pt-BR")}</div>`,
        larguraPapel
      )
    );
  return (
    <div className="config-card impressora-card bt-card">
      <div className="config-icon">🔗</div>
      <div style={{ flex: 1 }}>
        <h2>Impressora Bluetooth neste aparelho</h2>
        <p>Imprime a comanda direto da impressora térmica Bluetooth, sem internet e sem computador. Chrome no Android ou no computador.</p>
        {!btSuportado() ? (
          <p className="bt-aviso">Este aparelho não deixa o navegador usar Bluetooth (no iPhone não funciona). Use o Chrome no Android.</p>
        ) : (
          <>
            <p className={`bt-status ${conectada ? "ok" : nome ? "off" : ""}`}>
              {conectada ? `Conectada: ${nome}` : nome ? `${nome} desconectada` : "Nenhuma impressora conectada"}
            </p>
            {!conectada && !nome && isInstalled() && (
              <p className="bt-aviso">
                Pelo app instalado (ícone), a caixa de escolher a impressora pode fechar o app no meio. Se isso
                acontecer, abra o sistema pelo link normal do navegador (não pelo ícone) só para parear uma vez —
                depois disso o app reconecta sozinho, sem precisar escolher de novo.
              </p>
            )}
            <div className="bt-botoes">
              {!conectada && (
                <button type="button" className="bt-btn principal" disabled={!!ocupado} onClick={() => fazer("conectar", async () => (nome && (await btReconectar())) || btConectar())}>
                  {ocupado === "conectar" ? "Conectando…" : nome ? "Conectar de novo" : "Conectar impressora"}
                </button>
              )}
              {conectada && (
                <button type="button" className="bt-btn principal" disabled={!!ocupado} onClick={() => fazer("teste", teste)}>
                  {ocupado === "teste" ? "Imprimindo…" : "Imprimir teste"}
                </button>
              )}
              {(conectada || nome) && (
                <button type="button" className="bt-btn" disabled={!!ocupado} onClick={() => btDesconectar()}>
                  Esquecer impressora
                </button>
              )}
              {conectada && (
                <button type="button" className="bt-btn" disabled={!!ocupado} onClick={() => fazer("outra", btConectar)}>
                  Trocar
                </button>
              )}
            </div>
            {(erro || erroFundo) && <p className="bt-aviso">{erro || erroFundo}</p>}
          </>
        )}
      </div>
    </div>
  );
}

/** Painel: a impressora Bluetooth deste aparelho caiu (ou o sistema foi reaberto): um toque reconecta. */
export function AvisoImpressoraBt() {
  const { conectada, nome, erroFundo } = useBt();
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  useEffect(() => {
    if (nome && !btConectada()) btReconectar();
  }, [nome]);
  if (!nome || conectada || !btSuportado()) return null;
  return (
    <div className="bt-faixa" role="status">
      <span>
        Impressora <b>{nome}</b> desconectada.
        {(erro || erroFundo) && <span className="bt-faixa-erro"> {erro || erroFundo}</span>}
      </span>
      <button
        type="button"
        disabled={ocupado}
        onClick={async () => {
          setOcupado(true);
          setErro("");
          try {
            if (!(await btReconectar())) await btConectar();
          } catch (e) {
            if (e?.name !== "NotFoundError") setErro(e?.message || "Não deu certo. Tente de novo.");
          }
          setOcupado(false);
        }}
      >
        {ocupado ? "Conectando…" : "Conectar impressora"}
      </button>
    </div>
  );
}
