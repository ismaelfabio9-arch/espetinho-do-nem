// Configurações → Cardápio online (plano Premium): o dono liga o recebimento de pedidos de casa,
// põe a taxa de entrega (fixa) e se aceita retirada no balcão. Mostra o link e o QR Code para divulgar.
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { cardapioOnlineUrl } from "../loja";
import { useRecurso } from "../recursos";
import { mesasApi } from "../tenant";
import { moeda, salvarEntrega, useEntrega } from "../utils/entrega";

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

// Cadastro de pagamento online (Pix) pela paggpix. O dono preenche o formulário da paggpix aqui
// mesmo (aprovação em minutos). O recebimento no pedido entra quando a integração com a API ficar
// pronta; por enquanto, este card é o passo do cadastro.
const PAGGPIX_FORM_URL = "https://webforms.pipedrive.com/f/6W8B7oh6DFBHzl8tCeNOA20aX9VXjLmoYqAexmiq8Fc9GcTezvomRqNBQyCezA7SuL";

// Formulário da paggpix (Pipedrive Web Forms): carrega o script e embute o formulário no card.
function PaggpixForm() {
  useEffect(() => {
    const s = document.createElement("script");
    s.src = "https://webforms.pipedrive.com/f/loader";
    s.async = true;
    document.body.appendChild(s);
    return () => {
      try {
        document.body.removeChild(s);
      } catch {
        /* já removido */
      }
    };
  }, []);
  return <div className="pipedriveWebForms" data-pd-webforms={PAGGPIX_FORM_URL} style={{ marginTop: 10 }} />;
}

// Mostra o documento (CPF/CNPJ) com pontuação, só pra leitura.
function formatDoc(d) {
  const s = String(d || "").replace(/\D/g, "");
  if (s.length === 11) return s.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
  if (s.length === 14) return s.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");
  return s;
}

function PagamentoOnlineConfig() {
  const [aberto, setAberto] = useState(false);
  const [status, setStatus] = useState(null); // { disponivel, temDocumento, aprovado, desligadoManual, ligado, documento }
  const [msg, setMsg] = useState("");
  const [doc, setDoc] = useState("");
  const [salvandoDoc, setSalvandoDoc] = useState(false);

  async function carregar() {
    try {
      const r = await mesasApi("_pagamento", { acao: "status" });
      if (r && r.ok) {
        setStatus(r);
        setDoc(formatDoc(r.documento || ""));
      }
    } catch {
      /* sem status: mostra o cadastro normal */
    }
  }
  useEffect(() => {
    carregar();
  }, []);

  async function alternar(ligar) {
    setMsg("");
    try {
      await mesasApi("_pagamento", { acao: ligar ? "ligar" : "desligar" });
      await carregar();
    } catch {
      setMsg("Não foi possível agora. Tente de novo.");
    }
  }

  async function salvarDoc() {
    setMsg("");
    setSalvandoDoc(true);
    try {
      const r = await mesasApi("_pagamento", { acao: "documento", documento: doc });
      if (r && r.ok) {
        setStatus(r);
        setDoc(formatDoc(r.documento || ""));
        setMsg(r.aprovado ? "Documento salvo e aprovado! Pagamento online liberado." : "Documento salvo!");
      }
    } catch (e) {
      setMsg((e && e.message) || "Não foi possível salvar agora. Tente de novo.");
    }
    setSalvandoDoc(false);
    setTimeout(() => setMsg(""), 4000);
  }

  const editorDocumento = (
    <div className="taxas-form" style={{ marginTop: 8 }}>
      <label>
        CNPJ ou CPF que recebe o Pix (o mesmo aprovado na paggpix)
        <input
          inputMode="numeric"
          placeholder="Ex.: 00.000.000/0000-00"
          value={doc}
          onChange={(e) => setDoc(e.target.value)}
        />
      </label>
      <p className="taxas-ajuda">Tem que ser exatamente o documento aprovado pela paggpix. Se a aprovação foi no CNPJ, use o CNPJ (não o CPF).</p>
      <div className="taxas-botoes">
        <button type="button" className="btn-verde" onClick={salvarDoc} disabled={salvandoDoc}>
          {salvandoDoc ? "Salvando..." : "Salvar documento"}
        </button>
      </div>
    </div>
  );

  const cadastro = (
    <>
      {!aberto ? (
        <button type="button" className="taxas-editar" onClick={() => setAberto(true)}>
          {status && status.temDocumento ? "Ver cadastro na paggpix" : "Fazer cadastro na paggpix"}
        </button>
      ) : (
        <>
          <p className="taxas-ajuda">Preencha os dados do seu restaurante. A aprovação sai em minutos. Qualquer dúvida, fale com a IFTech.</p>
          <PaggpixForm />
        </>
      )}
    </>
  );

  let corpo;
  if (status && status.ligado) {
    corpo = (
      <>
        <p>Ligado: o cliente paga no Pix pelo cardápio e o pedido cai no painel sozinho, com o dinheiro direto na sua conta.</p>
        <button type="button" className="taxas-editar" onClick={() => alternar(false)}>
          Desligar pagamento online
        </button>
      </>
    );
  } else if (status && status.aprovado && status.desligadoManual) {
    corpo = (
      <>
        <p>Pagamento online desligado por você. Pode religar quando quiser.</p>
        <button type="button" className="taxas-editar" onClick={() => alternar(true)}>
          Ligar pagamento online
        </button>
      </>
    );
  } else if (status && !status.disponivel) {
    corpo = <p>O pagamento online ainda está sendo ligado pela IFTech. Em breve você poderá receber Pix pelo cardápio.</p>;
  } else if (status && status.disponivel && !status.temDocumento) {
    corpo = (
      <>
        <p>Pra ligar o Pix online, informe o CPF ou CNPJ da sua loja — o mesmo que você usou (ou vai usar) no cadastro da paggpix.</p>
        {editorDocumento}
        {cadastro}
      </>
    );
  } else if (status && status.disponivel && status.temDocumento && !status.aprovado) {
    corpo = (
      <>
        <p>
          Documento atual da loja: <strong>{formatDoc(status.documento)}</strong>. A paggpix ainda não aprovou esse documento.
          Se a sua aprovação saiu em outro documento (por exemplo no CNPJ, e a loja está com o CPF), corrija aqui que o Pix liga sozinho.
        </p>
        {editorDocumento}
        {cadastro}
      </>
    );
  } else {
    corpo = (
      <>
        <p>Receba o Pix do cliente direto na sua conta, com o pedido caindo no painel sozinho quando o pagamento cai. O primeiro passo é o cadastro na paggpix — a aprovação sai em minutos, e o recebimento liga sozinho depois.</p>
        {cadastro}
      </>
    );
  }

  return (
    <div className="config-card taxas-card">
      <div className="config-icon">💳</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <h2>Pagamento online (Pix)</h2>
        {corpo}
        {status && !status.ligado && (
          <p className="taxas-ajuda" style={{ marginTop: 6, opacity: 0.8 }}>
            Situação: sistema {status.disponivel ? "pronto" : "não ligado"} · documento da loja {status.temDocumento ? "ok" : "faltando"} · aprovação {status.aprovado ? "ok" : "pendente"}
          </p>
        )}
        {msg && <strong className="taxas-msg">{msg}</strong>}
      </div>
    </div>
  );
}
