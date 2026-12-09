// Configurações → Cardápio online (plano Premium): o dono liga o recebimento de pedidos de casa,
// põe a taxa de entrega (fixa) e se aceita retirada no balcão. Mostra o link e o QR Code para divulgar.
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { cardapioOnlineUrl } from "../loja";
import { useRecurso } from "../recursos";
import { moeda, salvarEntrega, useEntrega } from "../utils/entrega";
import { mesasApi } from "../tenant";

export default function CardapioOnlineConfig() {
  const ligadoNoPlano = useRecurso("pedido-online");
  const entrega = useEntrega();
  const [form, setForm] = useState(null);
  const [aberto, setAberto] = useState(false);
  const [msg, setMsg] = useState("");
  const [qr, setQr] = useState("");
  const url = cardapioOnlineUrl();
  useEffect(() => {
    if (!aberto) setForm({ ligado: entrega.ligado, taxa: entrega.taxa ? moeda(entrega.taxa) : "", retirada: entrega.retirada });
  }, [entrega, aberto]);
  useEffect(() => {
    if (url && ligadoNoPlano) QRCode.toDataURL(url, { margin: 1, width: 360 }).then(setQr, () => setQr(""));
  }, [url, ligadoNoPlano]);
  if (!url) return null;
  // Fora do plano da loja: nem aparece.
  if (!ligadoNoPlano) return null;
  async function salvar() {
    try {
      await salvarEntrega(form);
      setMsg("Cardápio online salvo!");
      setAberto(false);
    } catch {
      setMsg("Não foi possível salvar. Confira a internet.");
    }
    setTimeout(() => setMsg(""), 2500);
  }
  async function copiar() {
    try {
      await navigator.clipboard.writeText(url);
      setMsg("Link copiado!");
    } catch {
      setMsg(url);
    }
    setTimeout(() => setMsg(""), 3000);
  }
  return (
    <>
    <div className="config-card taxas-card">
      <div className="config-icon">🛵</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <h2>Cardápio online</h2>
        <p>
          {entrega.ligado
            ? `Recebendo pedidos de casa · entrega R$ ${moeda(entrega.taxa)}${entrega.retirada ? " · retirada no balcão" : ""}`
            : "Desligado: o link mostra que a loja não está recebendo pedidos agora."}
        </p>
        {!aberto ? (
          <button type="button" className="taxas-editar" onClick={() => setAberto(true)}>
            Configurar
          </button>
        ) : (
          <div className="taxas-form">
            <label className="taxas-passar">
              <input type="checkbox" checked={form.ligado} onChange={(e) => setForm({ ...form, ligado: e.target.checked })} />
              Receber pedidos de casa agora
            </label>
            <div className="taxas-linha">
              <label>
                Taxa de entrega (R$)
                <input inputMode="decimal" placeholder="Ex.: 5,00" value={form.taxa} onChange={(e) => setForm({ ...form, taxa: e.target.value })} />
              </label>
            </div>
            <label className="taxas-passar">
              <input type="checkbox" checked={form.retirada} onChange={(e) => setForm({ ...form, retirada: e.target.checked })} />
              Aceitar retirada no balcão (sem taxa)
            </label>
            <p className="taxas-ajuda">O cliente paga na entrega (dinheiro, Pix ou cartão). O pedido aparece em Pedidos, com o aviso de pedido novo.</p>
            <div className="taxas-botoes">
              <button type="button" onClick={() => setAberto(false)}>Cancelar</button>
              <button type="button" className="btn-verde" onClick={salvar}>Salvar</button>
            </div>
          </div>
        )}
        <div className="online-link">
          <p className="online-url">{url}</p>
          <div className="taxas-botoes">
            <button type="button" onClick={copiar}>Copiar link</button>
            <a href={url} target="_blank" rel="noreferrer" className="online-abrir">Abrir</a>
          </div>
          {qr && <img src={qr} alt="QR Code do cardápio online" className="online-qr" />}
        </div>
        {msg && <strong className="taxas-msg">{msg}</strong>}
      </div>
    </div>
    <PagamentoOnlineConfig />
    </>
  );
}

// Pagamento online por Pix: a cobrança é feita na conta Asaas do próprio restaurante e, quando o
// cliente paga, o pedido cai no painel sozinho (aprovação automática). Só o dono vê e configura.
function PagamentoOnlineConfig() {
  const [status, setStatus] = useState(null); // null = carregando; false = sem permissão (não é dono)
  const [aberto, setAberto] = useState(false);
  const [chave, setChave] = useState("");
  const [ambiente, setAmbiente] = useState("producao");
  const [documento, setDocumento] = useState("");
  const [msg, setMsg] = useState("");
  const [erroCampo, setErroCampo] = useState("");
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    let vivo = true;
    mesasApi("_pagamento", { acao: "status" })
      .then((r) => vivo && setStatus(r))
      .catch(() => vivo && setStatus(false));
    return () => {
      vivo = false;
    };
  }, []);

  if (status === null || status === false) return null;

  async function salvar() {
    setMsg("");
    setErroCampo("");
    setSalvando(true);
    try {
      const r = await mesasApi("_pagamento", { acao: "salvar", chave: chave.trim(), ambiente, documento });
      setStatus({ ...status, ligado: true, ambiente: r.ambiente, temChave: true });
      setChave("");
      setAberto(false);
      setMsg("Pagamento online ligado!");
    } catch (e) {
      setErroCampo(e.field || "");
      setMsg(e.message || "Não foi possível salvar agora.");
    }
    setSalvando(false);
    setTimeout(() => setMsg(""), 4000);
  }
  async function desligar() {
    setMsg("");
    try {
      await mesasApi("_pagamento", { acao: "desligar" });
      setStatus({ ...status, ligado: false });
      setMsg("Pagamento online desligado.");
    } catch (e) {
      setMsg(e.message || "Não foi possível agora.");
    }
    setTimeout(() => setMsg(""), 3000);
  }

  const ligado = status.ligado === true;
  return (
    <div className="config-card taxas-card">
      <div className="config-icon">💳</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <h2>Pagamento online (Pix)</h2>
        <p>
          {!status.disponivel
            ? "Ainda não liberado pela IFTech. Fale com o suporte para ativar o Pix online nesta loja."
            : ligado
              ? `Ligado · o cliente paga o Pix na sua conta Asaas (${status.ambiente === "producao" ? "produção" : "testes"}) e o pedido cai no painel sozinho quando o pagamento cai.`
              : "Desligado: no cardápio, o Pix é pago na entrega. Ligue para o cliente pagar na hora e o pedido ser aprovado automaticamente."}
        </p>

        {status.disponivel && !aberto ? (
          <div className="taxas-botoes">
            <button type="button" className="taxas-editar" onClick={() => setAberto(true)}>
              {ligado ? "Trocar a chave" : "Ligar pagamento online"}
            </button>
            {ligado && (
              <button type="button" onClick={desligar}>
                Desligar
              </button>
            )}
          </div>
        ) : null}

        {status.disponivel && aberto ? (
          <div className="taxas-form">
            <p className="taxas-ajuda">
              Crie a chave no seu Asaas em <strong>Integrações → Chave de API</strong> e cole aqui. A chave fica guardada só no servidor da IFTech, cifrada; ninguém mais vê.
            </p>
            <div className="taxas-linha">
              <label>
                Chave de API do Asaas
                <input type="password" autoComplete="off" placeholder="$aact_..." value={chave} onChange={(e) => setChave(e.target.value)} style={erroCampo === "chave" ? { borderColor: "#dc2626" } : undefined} />
              </label>
            </div>
            <div className="taxas-linha">
              <label>
                CNPJ ou CPF do restaurante
                <input inputMode="numeric" placeholder="Só números" value={documento} onChange={(e) => setDocumento(e.target.value)} style={erroCampo === "documento" ? { borderColor: "#dc2626" } : undefined} />
              </label>
            </div>
            <label className="taxas-passar">
              <input type="checkbox" checked={ambiente === "producao"} onChange={(e) => setAmbiente(e.target.checked ? "producao" : "sandbox")} />
              Receber de verdade (produção). Desmarque para testar no sandbox do Asaas.
            </label>
            <div className="taxas-botoes">
              <button type="button" onClick={() => { setAberto(false); setChave(""); setErroCampo(""); }}>
                Cancelar
              </button>
              <button type="button" className="btn-verde" disabled={salvando} onClick={salvar}>
                {salvando ? "Conferindo…" : "Salvar e conferir"}
              </button>
            </div>
          </div>
        ) : null}
        {msg && <strong className="taxas-msg">{msg}</strong>}
      </div>
    </div>
  );
}
