// Configurações → WhatsApp automático: o dono conecta o WhatsApp da loja lendo um QR Code (sem cadastro
// da IFTech) e o sistema avisa o cliente sozinho quando o pedido de entrega/retirada muda de situação.
import { useEffect, useRef, useState } from "react";
import { mesasApi } from "../tenant";
import { mostrarFone } from "../utils/contato";

const VARIAVEIS = "{cliente} {loja} {pedido} {total} {itens} {endereco} {link}";

export default function WhatsAppAuto() {
  const [cfg, setCfg] = useState(null);
  const [qr, setQr] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [avisos, setAvisos] = useState(null);
  const [resposta, setResposta] = useState(null);
  const [teste, setTeste] = useState("");
  const espera = useRef(null);

  function aplicar(r) {
    setCfg(r);
    setAvisos((a) => a || r.avisos);
    setResposta((x) => x || r.resposta || null);
    if (r.conectado) setQr("");
  }
  async function chamar(op, extra) {
    setBusy(true);
    setMsg("");
    try {
      const r = await mesasApi("_whatsapp", { op, ...extra });
      aplicar(r);
      return r;
    } catch (e) {
      setMsg(e.message);
      return null;
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    mesasApi("_whatsapp", { op: "estado" }).then(aplicar, () => setCfg(false));
    return () => clearInterval(espera.current);
  }, []);

  // Enquanto o QR está na tela, confere a cada 3 s se o celular já leu (até 3 minutos).
  useEffect(() => {
    clearInterval(espera.current);
    if (!qr) return;
    const ate = Date.now() + 180000;
    espera.current = setInterval(async () => {
      if (Date.now() > ate) {
        clearInterval(espera.current);
        setQr("");
        setMsg("O código expirou. Toque em Conectar de novo.");
        return;
      }
      const r = await mesasApi("_whatsapp", { op: "estado" }).catch(() => null);
      if (r?.conectado) {
        clearInterval(espera.current);
        aplicar(r);
        setMsg("WhatsApp conectado! Os avisos já estão ligados.");
      }
    }, 3000);
    return () => clearInterval(espera.current);
  }, [qr]);

  if (!cfg || (!cfg.servidor && !cfg.pelaIftech)) return null;

  async function conectar() {
    const r = await chamar("conectar");
    if (r && !r.conectado) {
      if (r.qr) setQr(r.qr);
      else setMsg("Não veio o código. Toque em Conectar de novo.");
    }
  }
  async function desconectar() {
    if (!window.confirm("Desconectar o WhatsApp? Os clientes deixam de receber os avisos até você conectar de novo.")) return;
    await chamar("desconectar");
  }
  async function salvar() {
    const r = await chamar("salvar", { avisos, ...(resposta ? { resposta } : {}) });
    if (r) {
      setAvisos(r.avisos);
      if (r.resposta) setResposta(r.resposta);
      setMsg("Mensagens salvas!");
    }
  }
  async function mandarTeste() {
    const r = await chamar("teste", { numero: teste });
    if (r) setMsg("Teste enviado! Confira o WhatsApp desse número.");
  }
  const mudar = (id, campo, valor) => setAvisos((a) => ({ ...a, [id]: { ...a[id], [campo]: valor } }));
  const eventos = (cfg.eventos || []).filter((e) => e.id !== "saiu");

  return (
    <div className="config-card taxas-card">
      <div className="config-icon">🤖</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <h2>WhatsApp automático</h2>
        <p>Avisa o cliente pelo WhatsApp da loja quando o pedido de entrega ou retirada é recebido, fica pronto e é entregue, e manda o cardápio para quem pergunta o que tem.</p>

        {cfg.pelaIftech ? (
          <strong>Ligado pela IFTech.</strong>
        ) : cfg.conectado ? (
          <p className="wa-ok">
            ✅ Conectado{cfg.numero ? ` ao ${mostrarFone(cfg.numero.replace(/^55/, ""))}` : ""}.{" "}
            <button type="button" className="wa-link" disabled={busy} onClick={desconectar}>Desconectar</button>
          </p>
        ) : qr ? (
          <div className="wa-qr">
            <img src={qr.startsWith("data:") ? qr : `data:image/png;base64,${qr}`} alt="QR Code para conectar o WhatsApp" />
            <ol>
              <li>No celular da loja, abra o WhatsApp.</li>
              <li>Toque em ⋮ (ou Configurações) → <b>Aparelhos conectados</b> → <b>Conectar um aparelho</b>.</li>
              <li>Aponte a câmera para este código.</li>
            </ol>
            <button type="button" className="wa-link" disabled={busy} onClick={conectar}>Gerar outro código</button>
          </div>
        ) : (
          <button type="button" className="btn-verde" disabled={busy} onClick={conectar}>{busy ? "Abrindo…" : "Conectar WhatsApp"}</button>
        )}

        {(cfg.conectado || cfg.pelaIftech) && avisos && (
          <div className="wa-avisos">
            {eventos.map((e) => (
              <div key={e.id} className="wa-aviso">
                <label>
                  <input type="checkbox" checked={!!avisos[e.id]?.on} onChange={(x) => mudar(e.id, "on", x.target.checked)} /> <b>{e.nome}</b> <span>({e.quando})</span>
                </label>
                {avisos[e.id]?.on && <textarea aria-label={`Mensagem: ${e.nome}`} rows={2} maxLength={1000} value={avisos[e.id]?.texto || ""} onChange={(x) => mudar(e.id, "texto", x.target.value)} />}
              </div>
            ))}
            <small>Pode usar: {VARIAVEIS}</small>
            {resposta && !cfg.pelaIftech && (
              <div className="wa-aviso">
                <label>
                  <input type="checkbox" checked={!!resposta.on} onChange={(x) => setResposta({ ...resposta, on: x.target.checked })} /> <b>Mandar o cardápio</b> <span>(quando o cliente pergunta "o que tem?", "cardápio", "preço")</span>
                </label>
                {resposta.on && <textarea aria-label="Mensagem: mandar o cardápio" rows={2} maxLength={1000} value={resposta.texto || ""} onChange={(x) => setResposta({ ...resposta, texto: x.target.value })} />}
                {resposta.on && <small>Pode usar: {"{cliente} {loja} {link}"}. A mesma pessoa recebe no máximo uma vez a cada 3 horas, e o sistema fica quieto se alguém da loja estiver respondendo pelo celular.</small>}
              </div>
            )}
            <button type="button" className="btn-verde" disabled={busy} onClick={salvar}>Salvar mensagens</button>
            {cfg.conectado && (
              <div className="whats-loja-linha">
                <input aria-label="Número para o teste" inputMode="tel" placeholder="Seu número para teste" maxLength={20} value={teste} onChange={(x) => setTeste(x.target.value)} />
                <button type="button" className="btn-verde" disabled={busy} onClick={mandarTeste}>Testar</button>
              </div>
            )}
          </div>
        )}
        {msg && <strong className="wa-msg">{msg}</strong>}
      </div>
    </div>
  );
}
