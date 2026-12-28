// Configurações → WhatsApp automático: o dono conecta o WhatsApp da loja lendo um QR Code (sem cadastro
// da IFTech) e o sistema avisa o cliente sozinho quando o pedido de entrega/retirada muda de situação.
import { useEffect, useRef, useState } from "react";
import { mesasApi } from "../tenant";
import { mostrarFone } from "../utils/contato";
import { lerHorarios, salvarHorarios, useEntrega } from "../utils/entrega";

// O que dá para pôr na mensagem: o dono toca no botão e o sistema põe o código certo no lugar do
// cursor (ninguém precisa saber digitar as chaves). O exemplo mostra como o cliente vai receber.
const VARIAVEIS = [
  ["cliente", "Nome do cliente", "Maria"],
  ["loja", "Nome da loja", "Sua Loja"],
  ["pedido", "Nº do pedido", "#12"],
  ["total", "Total", "R$ 45,90"],
  ["itens", "Itens do pedido", "2x Espetinho de carne, 1x Refrigerante"],
  ["endereco", "Endereço de entrega", "Rua das Flores, 120 - Centro"],
  ["link", "Link", "https://iftechpe.com.br/..."],
];
const SO_CARDAPIO = ["cliente", "loja", "link"];

function exemploDe(texto, chaves) {
  const ex = Object.fromEntries(VARIAVEIS.filter(([k]) => chaves.includes(k)).map(([k, , v]) => [k, v]));
  return String(texto || "").replace(/\{(\w+)\}/g, (todo, k) => (k in ex ? ex[k] : todo));
}

/** Caixa da mensagem com os botões "Nome do cliente", "Nº do pedido"... e o exemplo de como fica. */
function CampoMensagem({ rotulo, valor, mudar, chaves = VARIAVEIS.map(([k]) => k) }) {
  const ref = useRef(null);
  function por(k) {
    const el = ref.current;
    const t = String(valor || "");
    const ini = el ? el.selectionStart ?? t.length : t.length;
    const fim = el ? el.selectionEnd ?? t.length : t.length;
    const antes = t.slice(0, ini);
    const pedaco = (antes && !/\s$/.test(antes) ? " " : "") + `{${k}}`;
    const novo = (antes + pedaco + t.slice(fim)).slice(0, 1000);
    mudar(novo);
    requestAnimationFrame(() => {
      if (!ref.current) return;
      const pos = Math.min(novo.length, antes.length + pedaco.length);
      ref.current.focus();
      ref.current.setSelectionRange(pos, pos);
    });
  }
  const exemplo = exemploDe(valor, chaves);
  return (
    <div className="wa-campo">
      <textarea ref={ref} aria-label={rotulo} rows={3} maxLength={1000} value={valor || ""} onChange={(x) => mudar(x.target.value)} />
      <div className="wa-chips" aria-label="Pôr na mensagem">
        <span>Tocar para pôr:</span>
        {VARIAVEIS.filter(([k]) => chaves.includes(k)).map(([k, nome]) => (
          <button key={k} type="button" className="wa-chip" onClick={() => por(k)}>
            + {nome}
          </button>
        ))}
      </div>
      {exemplo.trim() && (
        <div className="wa-exemplo">
          <small>Como o cliente recebe:</small>
          <p>{exemplo}</p>
        </div>
      )}
    </div>
  );
}

// Respostas automáticas do robô (o servidor monta o texto com o que está no sistema).
const RESPOSTAS = [
  ["aberto", "Tá aberto?", "confere o horário da loja"],
  ["horario", "Horário", "\"que horas fecha?\""],
  ["entrega", "Entrega e taxa", "\"faz entrega?\", \"qual a taxa?\""],
  ["pagamento", "Formas de pagamento", "\"aceita Pix? cartão?\""],
  ["endereco", "Onde fica", "manda a localização da loja no mapa"],
  ["pedido", "Cadê meu pedido?", "situação do pedido + link para acompanhar"],
  ["geral", "Qualquer outra mensagem", "\"oi\", \"boa noite\", áudio, foto: responde com o link do cardápio"],
];
const DIAS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

// Horário de funcionamento da loja: o robô só responde as perguntas com a loja aberta (fechada, ele
// manda o horário). É o mesmo horário do cardápio online.
function HorarioLoja() {
  const entrega = useEntrega();
  const [form, setForm] = useState(null);
  const [msg, setMsg] = useState("");
  const h = lerHorarios(entrega);
  const tem = h.usar && Object.values(h.semana).some((l) => l.length);
  if (!entrega.carregado) return null;
  const abrir = () => setForm({ usar: true, semana: Object.fromEntries(Array.from({ length: 7 }, (_, d) => [d, (h.semana[d] || []).map((r) => ({ ...r }))])) });
  const setDia = (d, lista) => setForm((f) => ({ ...f, semana: { ...f.semana, [d]: lista } }));
  async function salvar() {
    try {
      await salvarHorarios(form);
      setForm(null);
      setMsg("Horário salvo!");
    } catch {
      setMsg("Não deu para salvar. Tente de novo.");
    }
  }
  return (
    <div className="wa-aviso">
      <b>Horário da loja</b>
      {!form && (
        <p className="taxas-ajuda">
          {tem
            ? "O robô só responde com a loja aberta. Fechada, ele manda o horário."
            : "Coloque o horário: sem ele o robô não sabe quando a loja está fechada e responde a qualquer hora."}{" "}
          <button type="button" className="wa-link" onClick={abrir}>{tem ? "Mudar horário" : "Colocar horário"}</button>
        </p>
      )}
      {form && (
        <div className="horario-semana">
          {DIAS.map((nome, d) => (
            <div className="horario-dia" key={d}>
              <div className="horario-dia-topo">
                <strong>{nome}</strong>
                {(form.semana[d] || []).length === 0 ? <span className="horario-fechado">Fechado</span> : null}
                {d === 1 && (form.semana[1] || []).length > 0 && (
                  <button type="button" className="horario-copiar" onClick={() => setForm((f) => ({ ...f, semana: Object.fromEntries(Array.from({ length: 7 }, (_, k) => [k, (f.semana[1] || []).map((r) => ({ ...r }))])) }))}>Copiar p/ todos os dias</button>
                )}
              </div>
              {(form.semana[d] || []).map((r, i) => (
                <div className="horario-faixa" key={i}>
                  <input type="time" value={r.de} onChange={(e) => setDia(d, form.semana[d].map((x, k) => (k === i ? { ...x, de: e.target.value } : x)))} aria-label={`${nome}: abre`} />
                  <span>às</span>
                  <input type="time" value={r.ate} onChange={(e) => setDia(d, form.semana[d].map((x, k) => (k === i ? { ...x, ate: e.target.value } : x)))} aria-label={`${nome}: fecha`} />
                  <button type="button" onClick={() => setDia(d, form.semana[d].filter((_, k) => k !== i))} aria-label="Tirar horário">✕</button>
                </div>
              ))}
              {(form.semana[d] || []).length < 3 && (
                <button type="button" className="horario-add" onClick={() => setDia(d, [...(form.semana[d] || []), { de: "", ate: "" }])}>+ horário</button>
              )}
            </div>
          ))}
          <p className="taxas-ajuda">Dia sem horário = fechado. Pra virar a madrugada, use por exemplo 18:00 às 02:00.</p>
          <div className="taxas-botoes">
            <button type="button" onClick={() => setForm(null)}>Cancelar</button>
            <button type="button" className="btn-verde" onClick={salvar}>Salvar horário</button>
          </div>
        </div>
      )}
      {msg && <small>{msg}</small>}
    </div>
  );
}

/** O cartão continua na tela quando algo falha, dizendo o motivo, em vez de desaparecer. */
function AvisoWhats({ texto }) {
  return (
    <div className="config-card taxas-card">
      <div className="config-icon">🤖</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <h2>WhatsApp automático</h2>
        <p>Avisa o cliente pelo WhatsApp da loja quando o pedido é recebido, fica pronto e é entregue.</p>
        <p className="wa-indisponivel">{texto}</p>
      </div>
    </div>
  );
}

export default function WhatsAppAuto() {
  const [cfg, setCfg] = useState(null);
  // Por que o cartão não pôde carregar. O cartão nunca some em silêncio: sem isso, uma falha no
  // servidor chegava ao dono como "a IFTech tirou a função".
  const [falhou, setFalhou] = useState("");
  const [qr, setQr] = useState("");
  // Sem outro celular para ler o QR: conecta pelo número com um código de 8 letras.
  const [codigo, setCodigo] = useState("");
  // Quando o código atual apareceu: o WhatsApp troca o código a cada ~45 s e o anterior deixa de valer.
  const [codigoDesde, setCodigoDesde] = useState(0);
  const [agora, setAgora] = useState(Date.now());
  const [peloNumero, setPeloNumero] = useState(false);
  const [numeroLoja, setNumeroLoja] = useState("");
  const [copiado, setCopiado] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [avisos, setAvisos] = useState(null);
  const [resposta, setResposta] = useState(null);
  const [respostas, setRespostas] = useState(null);
  const [teste, setTeste] = useState("");
  const espera = useRef(null);

  function aplicar(r) {
    setCfg(r);
    setAvisos((a) => a || r.avisos);
    setResposta((x) => x || r.resposta || null);
    setRespostas((x) => x || r.respostas || null);
    if (r.conectado) {
      setQr("");
      setCodigo("");
      setPeloNumero(false);
    }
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
    mesasApi("_whatsapp", { op: "estado" }).then(aplicar, (e) => {
      setCfg(false);
      setFalhou(String(e?.message || "").trim() || "Não deu para falar com o servidor do WhatsApp.");
    });
    return () => clearInterval(espera.current);
  }, []);

  async function conferir() {
    const r = await mesasApi("_whatsapp", { op: "estado", ...(codigo ? { codigo: true } : {}) }).catch(() => null);
    // O WhatsApp troca o código a cada ~45 s: mostra sempre o que vale agora e desde quando.
    if (r?.codigo && !r.conectado)
      setCodigo((c) => {
        if (c !== r.codigo) setCodigoDesde(Date.now());
        return r.codigo;
      });
    if (r?.conectado) {
      clearInterval(espera.current);
      aplicar(r);
      setMsg("WhatsApp conectado! Os avisos já estão ligados.");
    }
  }

  // Relógio do código (quanto tempo ele ainda vale).
  useEffect(() => {
    if (!codigo) return undefined;
    const t = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(t);
  }, [codigo]);

  // Enquanto o QR (ou o código) está na tela, confere a cada 3 s se o celular já conectou (até 3 minutos).
  useEffect(() => {
    clearInterval(espera.current);
    if (!qr && !codigo) return;
    const ate = Date.now() + 300000;
    espera.current = setInterval(async () => {
      if (Date.now() > ate) {
        clearInterval(espera.current);
        setQr("");
        setCodigo("");
        setMsg("O código expirou. Toque em Conectar de novo.");
        return;
      }
      await conferir();
    }, 3000);
    // Voltou do WhatsApp para cá: confere na hora (o código pode ter trocado enquanto estava fora).
    const voltou = () => document.visibilityState === "visible" && conferir();
    document.addEventListener("visibilitychange", voltou);
    return () => {
      clearInterval(espera.current);
      document.removeEventListener("visibilitychange", voltou);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qr, !!codigo]);

  if (cfg === null && !falhou) return null;
  if (cfg === false || (!cfg.servidor && !cfg.pelaIftech))
    return (
      <AvisoWhats
        texto={
          falhou
            ? `Não deu para falar com o servidor do WhatsApp: ${falhou}`
            : "O WhatsApp automático ainda não foi ligado pela IFTech nesta loja. Fale com a IFTech."
        }
      />
    );
  const codigoResta = codigo ? Math.max(0, Math.round((codigoDesde + 42000 - agora) / 1000)) : 0;

  async function conectar() {
    const r = await chamar("conectar");
    if (r && !r.conectado) {
      if (r.qr) setQr(r.qr);
      else setMsg("Não veio o código. Toque em Conectar de novo.");
    }
  }
  async function copiarCodigo() {
    const texto = codigo.replace("-", "");
    try {
      await navigator.clipboard.writeText(texto);
    } catch {
      // Navegador sem acesso à área de transferência: seleciona para copiar na mão.
      const el = document.createElement("textarea");
      el.value = texto;
      document.body.appendChild(el);
      el.select();
      document.execCommand("copy");
      el.remove();
    }
    setCopiado(codigo);
  }
  async function pedirCodigo() {
    const d = numeroLoja.replace(/\D/g, "");
    if (d.length < 10) return setMsg("Digite o número do WhatsApp da loja com DDD.");
    setMsg("");
    const r = await chamar("codigo", { numero: d });
    if (r?.codigo) {
      setQr("");
      setCodigo(r.codigo);
      setCodigoDesde(Date.now());
    }
  }
  async function desconectar() {
    if (!window.confirm("Desconectar o WhatsApp? Os clientes deixam de receber os avisos até você conectar de novo.")) return;
    await chamar("desconectar");
  }
  async function salvar() {
    const r = await chamar("salvar", { avisos, ...(resposta ? { resposta } : {}), ...(respostas ? { respostas } : {}) });
    if (r) {
      setAvisos(r.avisos);
      if (r.resposta) setResposta(r.resposta);
      if (r.respostas) setRespostas(r.respostas);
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
        ) : codigo ? (
          <div className="wa-qr">
            <ol>
              <li>
                <b>Primeiro</b> abra o WhatsApp <b>do número que você digitou</b> (se o celular tem o WhatsApp normal e o Business, abra o do número da loja) e deixe na tela <b>Insira o código</b>: toque no aviso que chegou, ou ⋮ → <b>Aparelhos conectados</b> → <b>Conectar um aparelho</b> → <b>Conectar com número de telefone</b>.
              </li>
              <li>Volte aqui, veja o código e digite lá <b>antes do tempo acabar</b>. Depois de digitar, aqui muda sozinho para conectado.</li>
            </ol>
            {codigoResta >= 15 ? (
              <>
                <p className="wa-codigo" aria-label="Código para conectar">{codigo}</p>
                <p className="wa-tempo">Vale por mais <b>{codigoResta} s</b></p>
                <button type="button" className="btn-verde" onClick={copiarCodigo}>{copiado === codigo ? "Código copiado" : "Copiar código"}</button>
              </>
            ) : (
              <p className="wa-tempo espera">Esse código vai trocar agora. Espere o próximo{codigoResta > 0 ? ` (${codigoResta} s)` : "…"} e digite o novo.</p>
            )}
            <p className="taxas-ajuda">O WhatsApp troca o código a cada 45 segundos e o anterior deixa de valer: se aparecer &quot;Não foi possível conectar&quot;, toque em OK e digite o código que está aqui agora.</p>
            <button type="button" className="wa-contorno" disabled={busy} onClick={pedirCodigo}>Gerar outro código</button>
          </div>
        ) : peloNumero ? (
          <div className="wa-numero">
            <label>
              Número do WhatsApp da loja (com DDD)
              <input type="tel" inputMode="numeric" placeholder="81 99999-9999" value={numeroLoja} onChange={(e) => setNumeroLoja(e.target.value)} />
            </label>
            <div className="wa-opcoes">
              <button type="button" className="btn-verde" disabled={busy} onClick={pedirCodigo}>{busy ? "Gerando…" : "Receber código"}</button>
              <button type="button" className="wa-contorno" disabled={busy} onClick={() => setPeloNumero(false)}>Voltar</button>
            </div>
          </div>
        ) : (
          <div className="wa-opcoes">
            <button type="button" className="btn-verde" disabled={busy} onClick={conectar}>{busy ? "Abrindo…" : "Conectar com QR Code"}</button>
            <button type="button" className="wa-contorno" disabled={busy} onClick={() => setPeloNumero(true)}>
              Conectar pelo número
              <small>Sem outro celular para ler o QR Code</small>
            </button>
          </div>
        )}

        {(cfg.conectado || cfg.pelaIftech) && avisos && (
          <div className="wa-avisos">
            {eventos.map((e) => (
              <div key={e.id} className="wa-aviso">
                <label>
                  <input type="checkbox" checked={!!avisos[e.id]?.on} onChange={(x) => mudar(e.id, "on", x.target.checked)} /> <b>{e.nome}</b> <span>({e.quando})</span>
                </label>
                {avisos[e.id]?.on && <CampoMensagem rotulo={`Mensagem: ${e.nome}`} valor={avisos[e.id]?.texto} mudar={(v) => mudar(e.id, "texto", v)} />}
              </div>
            ))}
            {resposta && !cfg.pelaIftech && (
              <div className="wa-aviso">
                <label>
                  <input type="checkbox" checked={!!resposta.on} onChange={(x) => setResposta({ ...resposta, on: x.target.checked })} /> <b>Mandar o cardápio</b> <span>(quando o cliente pergunta "o que tem?", "cardápio", "preço")</span>
                </label>
                {resposta.on && <CampoMensagem rotulo="Mensagem: mandar o cardápio" valor={resposta.texto} mudar={(v) => setResposta({ ...resposta, texto: v })} chaves={SO_CARDAPIO} />}
              </div>
            )}
            {respostas && !cfg.pelaIftech && (
              <>
                <p className="taxas-ajuda">
                  <b>Respostas automáticas.</b> O robô responde o cliente na hora. Se alguém da loja estiver conversando com ele, o robô espera 1 minuto: se ninguém da equipe responder, ele avisa que já já alguém responde. Conversa já iniciada recebe "Recebemos sua mensagem" em vez da saudação.
                </p>
                {RESPOSTAS.map(([id, nome, quando]) => (
                  <div key={id} className="wa-aviso">
                    <label>
                      <input type="checkbox" checked={respostas[id] !== false} onChange={(x) => setRespostas({ ...respostas, [id]: x.target.checked })} /> <b>{nome}</b> <span>({quando})</span>
                    </label>
                  </div>
                ))}
                <HorarioLoja />
              </>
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
