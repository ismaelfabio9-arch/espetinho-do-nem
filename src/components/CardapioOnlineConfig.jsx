// Configurações → Cardápio online (plano Premium): o dono liga o recebimento de pedidos de casa,
// põe a taxa de entrega (fixa) e se aceita retirada no balcão. Mostra o link e o QR Code para divulgar.
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { cardapioOnlineUrl } from "../loja";
import { useRecurso } from "../recursos";
import { mesasApi } from "../tenant";
import { horariosPelaMetade, mapaDaLoja, moeda, pegarPosicao, salvarEntrega, textoHorariosPelaMetade, useEntrega } from "../utils/entrega";

export default function CardapioOnlineConfig() {
  const ligadoNoPlano = useRecurso("pedido-online");
  const entrega = useEntrega();
  const [form, setForm] = useState(null);
  const [aberto, setAberto] = useState(false);
  const [msg, setMsg] = useState("");
  const [qr, setQr] = useState("");
  const url = cardapioOnlineUrl();
  const [geo, setGeo] = useState("");
  // Apelido (link curto): iftechpe.com.br/<apelido>. Mostra e deixa o dono escolher/trocar.
  const [apelido, setApelido] = useState("");
  const [apelidoSalvo, setApelidoSalvo] = useState(null); // null = ainda carregando
  const [apelidoUrl, setApelidoUrl] = useState("");
  const [apelidoMsg, setApelidoMsg] = useState("");
  const [salvandoApelido, setSalvandoApelido] = useState(false);
  useEffect(() => {
    let vivo = true;
    mesasApi("mesa-apelido", {})
      .then((r) => {
        if (!vivo) return;
        setApelidoSalvo(r.apelido || "");
        setApelido(r.apelido || "");
        setApelidoUrl(r.url || "");
      })
      .catch(() => vivo && setApelidoSalvo(""));
    return () => {
      vivo = false;
    };
  }, []);
  async function salvarApelido() {
    setApelidoMsg("");
    setSalvandoApelido(true);
    try {
      const r = await mesasApi("mesa-apelido", { apelido });
      setApelidoSalvo(r.apelido || "");
      setApelido(r.apelido || "");
      setApelidoUrl(r.url || "");
      setApelidoMsg(r.apelido ? "Link curto salvo!" : "Link curto removido.");
    } catch (e) {
      setApelidoMsg((e && e.message) || "Não foi possível salvar agora.");
    }
    setSalvandoApelido(false);
    setTimeout(() => setApelidoMsg(""), 4000);
  }
  async function copiarApelido() {
    try {
      await navigator.clipboard.writeText(apelidoUrl);
      setApelidoMsg("Link curto copiado!");
    } catch {
      setApelidoMsg(apelidoUrl);
    }
    setTimeout(() => setApelidoMsg(""), 3000);
  }
  useEffect(() => {
    if (!aberto)
      setForm({
        ligado: entrega.ligado,
        retirada: entrega.retirada,
        pagoAntes: entrega.pagoAntes,
        cartaoNaEntrega: entrega.cartaoNaEntrega,
        modoTaxa: entrega.modoTaxa,
        taxa: entrega.taxa ? moeda(entrega.taxa) : "",
        loja: entrega.loja,
        endereco: entrega.endereco || "",
        faixas: entrega.faixas.length
          ? entrega.faixas.map((f) => ({ ateKm: String(f.ateKm), valor: moeda(f.valor) }))
          : [{ ateKm: "", valor: "" }],
        horarios: {
          usar: entrega.horarios?.usar === true,
          semana: Object.fromEntries(Array.from({ length: 7 }, (_, d) => [d, (entrega.horarios?.semana?.[d] || []).map((r) => ({ de: r.de, ate: r.ate }))])),
        },
      });
  }, [entrega, aberto]);
  function pegarLocalLoja() {
    setGeo("Pegando a localização…");
    pegarPosicao({
      semGps: () => setGeo("Este aparelho não tem GPS. Escreva o endereço da loja acima (já aparece no mapa para o cliente)."),
      sucesso: (p) => {
        setForm((f) => ({ ...f, loja: { lat: p.coords.latitude, lng: p.coords.longitude } }));
        setGeo("Localização marcada. Agora toque em Salvar.");
      },
      erro: (err) => {
        const m =
          err && err.code === 1
            ? "A localização está bloqueada. Libere a localização para o navegador nas permissões do celular e toque de novo."
            : err && err.code === 3
              ? "Demorou demais para achar o GPS. Ligue a localização do celular e tente de novo."
              : "Não deu pra pegar o GPS. Ligue a localização do celular e tente de novo, estando na loja.";
        setGeo(m);
      },
    });
  }
  const mudaFaixa = (i, campo, v) => setForm((f) => ({ ...f, faixas: f.faixas.map((x, k) => (k === i ? { ...x, [campo]: v } : x)) }));
  const addFaixa = () => setForm((f) => ({ ...f, faixas: [...f.faixas, { ateKm: "", valor: "" }].slice(0, 8) }));
  const tiraFaixa = (i) => setForm((f) => ({ ...f, faixas: f.faixas.filter((_, k) => k !== i) }));
  // Horário de funcionamento
  const setDiaLista = (f, d, lista) => ({ ...f, horarios: { ...f.horarios, semana: { ...f.horarios.semana, [d]: lista } } });
  const usarHorario = (v) => setForm((f) => ({ ...f, horarios: { ...f.horarios, usar: v } }));
  const addRange = (d) => setForm((f) => setDiaLista(f, d, [...(f.horarios.semana[d] || []), { de: "", ate: "" }].slice(0, 3)));
  const tiraRange = (d, i) => setForm((f) => setDiaLista(f, d, (f.horarios.semana[d] || []).filter((_, k) => k !== i)));
  const mudaRange = (d, i, campo, v) => setForm((f) => setDiaLista(f, d, (f.horarios.semana[d] || []).map((r, k) => (k === i ? { ...r, [campo]: v } : r))));
  const copiarParaTodos = (d) => setForm((f) => ({ ...f, horarios: { ...f.horarios, semana: Object.fromEntries(Array.from({ length: 7 }, (_, k) => [k, (f.horarios.semana[d] || []).map((r) => ({ ...r }))])) } }));
  useEffect(() => {
    const alvo = apelidoUrl || url;
    if (alvo && ligadoNoPlano) QRCode.toDataURL(alvo, { margin: 1, width: 360 }).then(setQr, () => setQr(""));
  }, [url, apelidoUrl, ligadoNoPlano]);
  if (!url) return null;
  // Fora do plano da loja: nem aparece.
  if (!ligadoNoPlano) return null;
  async function salvar() {
    if (form.modoTaxa === "km" && form.ligado) {
      if (!form.loja) {
        setMsg("Na entrega por distância, toque em “Marcar a localização da loja” (estando na loja) antes de salvar.");
        return setTimeout(() => setMsg(""), 3500);
      }
      const temFaixa = form.faixas.some((f) => Number(String(f.ateKm).replace(",", ".")) > 0 && Number(String(f.valor).replace(",", ".")) > 0);
      if (!temFaixa) {
        setMsg("Preencha pelo menos uma faixa: até quantos km e quanto custa.");
        return setTimeout(() => setMsg(""), 3500);
      }
    }
    // Horário pela metade fecha o dia inteiro no cardápio, calado. Melhor não salvar.
    const horaRuim = horariosPelaMetade(form.horarios);
    if (horaRuim.length) {
      setMsg(textoHorariosPelaMetade(horaRuim));
      return setTimeout(() => setMsg(""), 7000);
    }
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
            ? `Recebendo pedidos de casa · entrega ${entrega.modoTaxa === "km" ? "por distância (km)" : `R$ ${moeda(entrega.taxa)}`}${entrega.retirada ? " · retirada no balcão" : ""}`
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
            <div className="loc-loja">
              <b>Endereço da loja</b>
              <input value={form.endereco || ""} maxLength={200} onChange={(e) => setForm({ ...form, endereco: e.target.value })} placeholder="Rua, número, bairro, cidade" aria-label="Endereço da loja" />
              <button type="button" className="loc-btn" onClick={pegarLocalLoja}>
                {form.loja ? "Atualizar a localização (estando na loja)" : "Marcar a localização da loja (estando na loja)"}
              </button>
              {form.loja && (
                <p className="loc-ok">
                  ✓ Localização marcada ·{" "}
                  <a href={mapaDaLoja(form)} target="_blank" rel="noopener noreferrer">Ver no mapa</a>
                </p>
              )}
              {geo && <p className="taxas-ajuda">{geo}</p>}
              <p className="taxas-ajuda">Aparece no cardápio para o cliente, no botão “Como chegar”. Na entrega por distância, a taxa é calculada a partir da localização marcada.</p>
            </div>
            <div className="online-opcoes" role="radiogroup" aria-label="Como cobrar a entrega">
              {[["fixa", "Taxa fixa"], ["km", "Por distância (km)"]].map(([v, t]) => (
                <button type="button" key={v} className={form.modoTaxa === v ? "ativo" : ""} aria-pressed={form.modoTaxa === v} onClick={() => setForm({ ...form, modoTaxa: v })}>
                  {t}
                </button>
              ))}
            </div>
            {form.modoTaxa === "km" ? (
              <>
                <p className="taxas-ajuda">Faixas de entrega — o cliente paga a taxa da primeira faixa que alcançar a distância dele. Acima da última faixa, a loja fica fora da área (o cliente não consegue pedir entrega).</p>
                {form.faixas.map((f, i) => (
                  <div className="taxas-linha" key={i} style={{ alignItems: "flex-end", gap: 8 }}>
                    <label style={{ flex: 1 }}>
                      Até (km)
                      <input inputMode="decimal" placeholder="Ex.: 3" value={f.ateKm} onChange={(e) => mudaFaixa(i, "ateKm", e.target.value)} />
                    </label>
                    <label style={{ flex: 1 }}>
                      Taxa (R$)
                      <input inputMode="decimal" placeholder="Ex.: 5,00" value={f.valor} onChange={(e) => mudaFaixa(i, "valor", e.target.value)} />
                    </label>
                    {form.faixas.length > 1 && (
                      <button type="button" onClick={() => tiraFaixa(i)} aria-label="Tirar faixa" style={{ padding: "0 12px" }}>✕</button>
                    )}
                  </div>
                ))}
                {form.faixas.length < 8 && (
                  <button type="button" onClick={addFaixa} style={{ alignSelf: "flex-start" }}>+ Adicionar faixa</button>
                )}
              </>
            ) : (
              <div className="taxas-linha">
                <label>
                  Taxa de entrega (R$)
                  <input inputMode="decimal" placeholder="Ex.: 5,00" value={form.taxa} onChange={(e) => setForm({ ...form, taxa: e.target.value })} />
                </label>
              </div>
            )}
            <label className="taxas-passar">
              <input type="checkbox" checked={form.retirada} onChange={(e) => setForm({ ...form, retirada: e.target.checked })} />
              Aceitar retirada no balcão (sem taxa)
            </label>
            <p className="taxas-ajuda">O cliente paga na entrega (dinheiro, Pix ou cartão). O pedido aparece em Pedidos, com o aviso de pedido novo.</p>
            <div className="taxas-divisor" />
            <label className="taxas-passar">
              <input type="checkbox" checked={form.cartaoNaEntrega} onChange={(e) => setForm({ ...form, cartaoNaEntrega: e.target.checked })} />
              O entregador leva maquininha (aceitar cartão na entrega)
            </label>
            <p className="taxas-ajuda">
              Ligado: quem pede para entregar também pode escolher <b>Cartão</b>, e o entregador passa na maquininha
              na porta do cliente. Desligado, a entrega só oferece dinheiro e Pix. Na retirada no balcão o cartão
              aparece de qualquer jeito.
            </p>
            <div className="taxas-divisor" />
            <label className="taxas-passar">
              <input type="checkbox" checked={form.pagoAntes} onChange={(e) => setForm({ ...form, pagoAntes: e.target.checked })} />
              Só aceitar pedido pago antes (Pix online)
            </label>
            <p className="taxas-ajuda">
              Ligado: o cardápio não oferece mais dinheiro nem cartão. O cliente paga o Pix na hora e o pedido só
              aparece em Pedidos quando o dinheiro cai na sua conta — ninguém mais some com o pedido feito.
              Precisa do <b>Pagamento online (Pix)</b> aprovado na paggpix, logo abaixo nesta tela; sem ele a loja
              fica sem nenhuma forma de pagamento e não entra pedido nenhum.
            </p>
            <div className="taxas-divisor" />
            <label className="taxas-passar">
              <input type="checkbox" checked={form.horarios.usar} onChange={(e) => usarHorario(e.target.checked)} />
              Abrir e fechar sozinho no horário de funcionamento
            </label>
            {form.horarios.usar ? (
              <div className="horario-semana">
                <p className="taxas-ajuda">Fora do horário o cliente vê o cardápio, mas não consegue fazer pedido (aparece “Fechado agora · Abre às…”). Dia sem horário = fechado. Pra virar a madrugada, use por exemplo 18:00 às 02:00.</p>
                {["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"].map((nome, d) => (
                  <div className="horario-dia" key={d}>
                    <div className="horario-dia-topo">
                      <strong>{nome}</strong>
                      {(form.horarios.semana[d] || []).length === 0 ? <span className="horario-fechado">Fechado</span> : null}
                      {d === 1 && (form.horarios.semana[1] || []).length > 0 && (
                        <button type="button" className="horario-copiar" onClick={() => copiarParaTodos(1)}>Copiar p/ todos os dias</button>
                      )}
                    </div>
                    {(form.horarios.semana[d] || []).map((r, i) => (
                      <div className="horario-faixa" key={i}>
                        <input type="time" value={r.de} onChange={(e) => mudaRange(d, i, "de", e.target.value)} aria-label={`${nome}: abre`} />
                        <span>às</span>
                        <input type="time" value={r.ate} onChange={(e) => mudaRange(d, i, "ate", e.target.value)} aria-label={`${nome}: fecha`} />
                        <button type="button" onClick={() => tiraRange(d, i)} aria-label="Tirar horário">✕</button>
                      </div>
                    ))}
                    {(form.horarios.semana[d] || []).length < 3 && (
                      <button type="button" className="horario-add" onClick={() => addRange(d)}>+ horário</button>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="taxas-ajuda">Sem horário automático: a loja fica aberta enquanto “Receber pedidos de casa agora” estiver ligado.</p>
            )}
            <div className="taxas-botoes">
              <button type="button" onClick={() => setAberto(false)}>Cancelar</button>
              <button type="button" className="btn-verde" onClick={salvar}>Salvar</button>
            </div>
            {msg && <strong className="taxas-msg">{msg}</strong>}
          </div>
        )}
        <div className="online-link">
          <div className="online-apelido">
            <strong>Link curto (mais fácil de divulgar)</strong>
            {apelidoSalvo ? (
              <>
                <p className="online-url">{apelidoUrl}</p>
                <div className="taxas-botoes">
                  <button type="button" onClick={copiarApelido}>Copiar link curto</button>
                  <a href={apelidoUrl} target="_blank" rel="noreferrer" className="online-abrir">Abrir</a>
                </div>
              </>
            ) : (
              <p className="taxas-ajuda">Crie um apelido (ex.: miiburguer) e seu link vira <code>iftechpe.com.br/seuapelido</code> — sem o código.</p>
            )}
            <div className="taxas-linha" style={{ alignItems: "flex-end", gap: 8 }}>
              <label style={{ flex: 1 }}>
                Apelido da loja
                <div className="online-apelido-in">
                  <span>iftechpe.com.br/</span>
                  <input value={apelido} onChange={(e) => setApelido(e.target.value)} placeholder="miiburguer" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
                </div>
              </label>
              <button type="button" className="btn-verde" onClick={salvarApelido} disabled={salvandoApelido || apelido === (apelidoSalvo || "")} style={{ padding: "0 14px" }}>
                {salvandoApelido ? "Salvando…" : "Salvar"}
              </button>
            </div>
            <p className="taxas-ajuda">Só letras e números, pode ter hífen (ex.: mii-burguer). Se já estiver em uso por outra loja, escolha outro.</p>
            {apelidoMsg && <strong className="taxas-msg">{apelidoMsg}</strong>}
          </div>
          <details className="online-link-longo">
            <summary>Link completo (com o código)</summary>
            <p className="online-url">{url}</p>
            <div className="taxas-botoes">
              <button type="button" onClick={copiar}>Copiar link</button>
              <a href={url} target="_blank" rel="noreferrer" className="online-abrir">Abrir</a>
            </div>
          </details>
          {qr && <img src={qr} alt="QR Code do cardápio online" className="online-qr" />}
        </div>
        {msg && <strong className="taxas-msg">{msg}</strong>}
      </div>
    </div>
    </>
  );
}

// Cadastro de pagamento online (Pix) pela paggpix. O dono abre o formulário da paggpix (aprovação em
// minutos). Abrir em outra aba é mais confiável no celular do que embutir o formulário no card.
const PAGGPIX_FORM_URL = "https://webforms.pipedrive.com/f/6W8B7oh6DFBHzl8tCeNOA20aX9VXjLmoYqAexmiq8Fc9GcTezvomRqNBQyCezA7SuL";

// Mostra o documento (CPF/CNPJ) com pontuação, só pra leitura.
function formatDoc(d) {
  const s = String(d || "").replace(/\D/g, "");
  if (s.length === 11) return s.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
  if (s.length === 14) return s.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");
  return s;
}

// Pagamento online (Pix/paggpix): é de todas as lojas do Sistema de Mesas, não só do plano Premium
// (quem fecha a conta recebe pelo Pix em qualquer plano) — por isso fica fora do "if (!ligadoNoPlano)" acima.
export function PagamentoOnlineConfig() {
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
      <a href={PAGGPIX_FORM_URL} target="_blank" rel="noreferrer" className="taxas-editar" style={{ display: "inline-block", textDecoration: "none" }}>
        {status && status.temDocumento ? "Abrir o cadastro na paggpix" : "Fazer o cadastro na paggpix"}
      </a>
      <p className="taxas-ajuda">Abre o formulário da paggpix em outra aba. A aprovação sai em minutos; depois o recebimento liga sozinho. Qualquer dúvida, fale com a IFTech.</p>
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
