// Nota fiscal (função "só pra quem pediu"): a loja emite NF-e (venda para empresa) e NFC-e (cupom do
// consumidor) pela conta dela no Notaas. A chave da API fica no servidor (o celular nunca vê a chave).
// - NotaFiscalArea (/nota): Nova nota · Notas · Clientes · Produtos (NCM). A conta do Notaas da loja
//   quem cadastra é a IFTech (Admin → Central da Loja).
// - FormNota: escolhe os itens tocando (cardápio + itens só da nota), sugere o NCM sozinho, busca a
//   empresa pelo CNPJ e guarda o cliente para a próxima nota.
// - EmitirNota: a mesma tela numa janela, aberta no Histórico de pedidos com os itens da venda.
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { addDoc, collection, deleteDoc, doc, limit, onSnapshot, orderBy, query, setDoc, where } from "../firestore";
import { auth, db } from "../firebase";
import { L, getLoja } from "../loja";
import { mesasApi, useSouDono } from "../tenant";
import Area from "./Area";
import { partesDoItem } from "../utils/montagem";
import { sugerirNcm, tirarAcento } from "../utils/ncm";
import { moeda, qtdItem } from "../utils/tipoVenda";
import "./NotaFiscal.css";

const UFS = "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" ");
const FORMAS = ["Dinheiro", "Pix", "Crédito", "Débito", "Boleto", "A prazo"];
const so = (v) => String(v || "").replace(/\D/g, "");
const r2 = (n) => Math.round(Number(n || 0) * 100) / 100;
const api = (corpo) => mesasApi("_nota", corpo);
const DEST_VAZIO = { doc: "", nome: "", ie: "", email: "", logradouro: "", numero: "", complemento: "", bairro: "", cidade: "", uf: "", cep: "" };
const novoId = () => `avulsa-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

function formatarDoc(v) {
  const d = so(v);
  if (d.length === 11) return d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
  if (d.length === 14) return d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");
  return v;
}

const STATUS = {
  queued: ["Enviando…", "espera"],
  processing: ["Enviando…", "espera"],
  issued: ["Autorizada", "ok"],
  error: ["Recusada", "erro"],
  cancelled: ["Cancelada", "cancelada"],
  inutilized: ["Inutilizada", "cancelada"],
};

/** Abre o DANFE (PDF) ou baixa o XML da nota. */
export async function abrirArquivoNota(invoiceId, tipo = "danfe") {
  // A aba abre já no toque (senão o celular bloqueia); o PDF entra nela quando chegar.
  const aba = tipo === "danfe" ? window.open("", "_blank") : null;
  try {
    const res = await fetch("/mesas/api/_nota", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${(await auth.currentUser?.getIdToken()) || ""}`, "X-Loja": getLoja() || "" },
      body: JSON.stringify({ op: "arquivo", invoiceId, tipo }),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      throw new Error(d.error || "Não deu para abrir a nota agora.");
    }
    const url = URL.createObjectURL(await res.blob());
    if (aba) aba.location.href = url;
    else {
      const a = document.createElement("a");
      a.href = url;
      a.download = `nota-${invoiceId.slice(0, 8)}.xml`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (e) {
    aba?.close();
    throw e;
  }
}

/** Lista de uma coleção da loja, em ordem de nome. */
function useColecao(nome) {
  const [lista, setLista] = useState(null);
  useEffect(
    () =>
      onSnapshot(
        collection(db, ...L(), nome),
        (s) => setLista(s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => String(a.nome || "").localeCompare(String(b.nome || "")))),
        () => setLista([])
      ),
    [nome]
  );
  return lista;
}

function Selo({ status }) {
  const [txt, cls] = STATUS[status] || [status || "—", "espera"];
  return <span className={`nf-selo ${cls}`}>{txt}</span>;
}

function useEstadoNota() {
  const [estado, setEstado] = useState(null);
  useEffect(() => {
    api({ op: "estado" })
      .then(setEstado)
      .catch((e) => setEstado({ erro: e.message }));
  }, []);
  return [estado];
}

// ------------------------------------------------------------------ Área "Nota fiscal"

export function NotaFiscalArea() {
  const souDono = useSouDono();
  const [estado] = useEstadoNota();
  const semConta = estado && !estado.erro && !estado.configurado;
  return (
    <Area
      titulo="Nota fiscal"
      icone="🧾"
      texto={estado?.erro || (semConta ? "A IFTech está preparando a nota fiscal da sua loja. Enquanto isso, já dá para cadastrar clientes e o NCM dos produtos." : "")}
      padrao="nova"
      abas={[
        { id: "nova", nome: "Nova nota", tela: () => <div className="container nf-pagina"><FormNota /></div> },
        { id: "notas", nome: "Notas", tela: () => <div className="container nf-pagina"><NotasEmitidas souDono={souDono} /></div> },
        { id: "clientes", nome: "Clientes", tela: () => <div className="container nf-pagina"><ClientesNota /></div> },
        { id: "produtos", nome: "Produtos (NCM)", tela: () => <div className="container nf-pagina"><CodigosProdutos /></div> },
      ]}
    />
  );
}

/** Cartão das Configurações: mostra se está ligada e leva para a área da nota. */
export function ConfigNotaFiscal() {
  const [estado] = useEstadoNota();
  if (!estado) return null;
  return (
    <div className="config-card nf-card">
      <div className="config-icon">🧾</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <h2>Nota fiscal</h2>
        <p>
          {estado.erro ||
            (estado.configurado
              ? "Pronta para usar. Emita notas, veja as emitidas e os clientes salvos na área Nota fiscal."
              : "A IFTech está preparando a nota fiscal da sua loja.")}
        </p>
        {!estado.erro && (
          <div className="nf-abas">
            <Link to="/nota" className="nf-link ativo">
              Abrir Nota fiscal
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Produtos (NCM)

function CodigosProdutos() {
  const produtos = useColecao("produtos") || [];
  const extras = useColecao("notaItens") || [];
  const [filtro, setFiltro] = useState("");
  const [salvo, setSalvo] = useState("");
  const [msg, setMsg] = useState("");
  const todos = [...produtos.map((p) => ({ ...p, col: "produtos" })), ...extras.map((p) => ({ ...p, col: "notaItens", soNota: true }))];
  const semNcm = todos.filter((p) => so(p.ncm).length !== 8);
  const comSugestao = semNcm.map((p) => [p, sugerirNcm(p.nome, p.categoria)]).filter(([, s]) => s);
  const f = tirarAcento(filtro);
  const lista = todos.filter((p) => !f || tirarAcento(p.nome).includes(f));

  async function gravar(p, dados) {
    await setDoc(doc(db, ...L(), p.col, p.id), dados, { merge: true });
    setSalvo(p.col + p.id);
    setTimeout(() => setSalvo(""), 1200);
  }

  async function preencherTodos() {
    await Promise.all(comSugestao.map(([p, s]) => setDoc(doc(db, ...L(), p.col, p.id), { ncm: s.ncm, st: s.st, ncmSugerido: true }, { merge: true })));
    setMsg(`${comSugestao.length} ${comSugestao.length === 1 ? "produto preenchido" : "produtos preenchidos"} pela sugestão. Confira com o contador.`);
  }

  return (
    <div className="nf-bloco">
      <p className="nf-ajuda">
        Cada produto precisa do <b>NCM</b> (8 números) para sair na nota. <b>ST</b> marca o que já vem com o imposto pago na compra (refrigerante, cerveja, água, sorvete). O sistema
        sugere pelo nome; confirme com o seu contador.
        {semNcm.length > 0 && <b className="nf-falta"> {semNcm.length} sem NCM.</b>}
      </p>
      {comSugestao.length > 0 && (
        <button type="button" className="btn-verde nf-largo" onClick={preencherTodos}>
          Preencher {comSugestao.length} {comSugestao.length === 1 ? "produto" : "produtos"} automático
        </button>
      )}
      {msg && <p className="nf-msg">{msg}</p>}
      <input className="nf-busca" placeholder="Procurar produto" value={filtro} onChange={(e) => setFiltro(e.target.value)} />
      <div className="nf-produtos">
        {lista.map((p) => {
          const sug = so(p.ncm).length === 8 ? null : sugerirNcm(p.nome, p.categoria);
          return (
            <div key={p.col + p.id} className="nf-produto">
              <span className="nf-produto-nome">
                {p.nome}
                {p.soNota && <small className="nf-etiqueta">só na nota</small>}
                {salvo === p.col + p.id && <span className="nf-salvo"> ✓</span>}
                {sug && (
                  <button type="button" className="nf-sugestao" onClick={() => gravar(p, { ncm: sug.ncm, st: sug.st, ncmSugerido: true })}>
                    Usar {sug.ncm} ({sug.rotulo})
                  </button>
                )}
              </span>
              <input
                key={p.ncm || ""}
                inputMode="numeric"
                maxLength={10}
                placeholder="NCM"
                defaultValue={p.ncm || ""}
                className={so(p.ncm).length === 8 ? "" : "nf-vazio"}
                onBlur={(e) => {
                  const v = so(e.target.value).slice(0, 8);
                  if (v !== so(p.ncm)) gravar(p, { ncm: v, ncmSugerido: false });
                }}
              />
              <label className="nf-st" title="Imposto já pago na compra (substituição tributária)">
                <input type="checkbox" checked={p.st === true} onChange={(e) => gravar(p, { st: e.target.checked })} /> ST
              </label>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Notas emitidas

function NotasEmitidas({ souDono }) {
  const [notas, setNotas] = useState(null);
  const [msg, setMsg] = useState("");
  const [ocupado, setOcupado] = useState("");
  const [filtro, setFiltro] = useState("");
  useEffect(
    () =>
      onSnapshot(
        query(collection(db, ...L(), "notas"), orderBy("criadoEm", "desc"), limit(100)),
        (s) => setNotas(s.docs.map((d) => ({ id: d.id, ...d.data() }))),
        () => setNotas([])
      ),
    []
  );

  async function fazer(id, fn) {
    setOcupado(id);
    setMsg("");
    try {
      await fn();
    } catch (e) {
      setMsg(e.message);
    }
    setOcupado("");
  }

  if (!notas) return <p className="nf-ajuda">Carregando…</p>;
  if (!notas.length) return <p className="nf-ajuda">Nenhuma nota emitida ainda.</p>;
  const f = tirarAcento(filtro);
  const lista = notas.filter((n) => !f || tirarAcento(`${n.destNome} ${n.destDoc} ${n.numero}`).includes(f) || so(n.destDoc).includes(so(filtro) || "x"));
  return (
    <div className="nf-bloco">
      <input className="nf-busca" placeholder="Procurar por cliente, CNPJ ou número" value={filtro} onChange={(e) => setFiltro(e.target.value)} />
      {msg && <p className="nf-msg erro">{msg}</p>}
      {lista.map((n) => (
        <div key={n.id} className="nf-nota">
          <div className="nf-nota-topo">
            <b>
              {n.modelo === 55 ? "NF-e" : "NFC-e"}
              {n.numero ? ` nº ${n.numero}` : ""}
            </b>
            <Selo status={n.status} />
          </div>
          <small>
            {n.destNome || (n.modelo === 65 ? "Consumidor" : "")} · R$ {moeda(n.total)}
            {n.criadoEm ? ` · ${new Date(n.criadoEm).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}` : ""}
            {n.homologacao ? " · teste (sem valor fiscal)" : ""}
          </small>
          {n.status === "error" && n.motivo && <small className="nf-motivo">{n.motivo}</small>}
          <div className="nf-acoes">
            {(n.status === "issued" || n.status === "cancelled") && (
              <>
                <button type="button" disabled={!!ocupado} onClick={() => fazer(n.id, () => abrirArquivoNota(n.id, "danfe"))}>
                  PDF
                </button>
                <button type="button" disabled={!!ocupado} onClick={() => fazer(n.id, () => abrirArquivoNota(n.id, "xml"))}>
                  XML
                </button>
              </>
            )}
            {(n.status === "queued" || n.status === "processing") && (
              <button type="button" disabled={!!ocupado} onClick={() => fazer(n.id, () => api({ op: "status", invoiceId: n.id }))}>
                {ocupado === n.id ? "Conferindo…" : "Atualizar"}
              </button>
            )}
            {souDono && n.status === "issued" && (
              <button
                type="button"
                className="perigo"
                disabled={!!ocupado}
                onClick={() => {
                  const motivo = window.prompt("Por que cancelar esta nota? (pelo menos 15 letras)\nSó dá para cancelar até 24 horas depois de emitir.");
                  if (motivo) fazer(n.id, () => api({ op: "cancelar", invoiceId: n.id, motivo }));
                }}
              >
                {ocupado === n.id ? "Cancelando…" : "Cancelar"}
              </button>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ Clientes salvos

function dadosDoCliente(c) {
  return Object.fromEntries(Object.keys(DEST_VAZIO).map((k) => [k, String(c?.[k] || "")]));
}

async function guardarCliente(dest, extra = {}) {
  const d = so(dest.doc);
  if (d.length !== 11 && d.length !== 14) return;
  await setDoc(doc(db, ...L(), "notaClientes", d), { ...dadosDoCliente(dest), doc: d, cep: so(dest.cep), atualizadoEm: Date.now(), ...extra }, { merge: true });
}

function ClientesNota() {
  const clientes = useColecao("notaClientes");
  const [filtro, setFiltro] = useState("");
  const [editando, setEditando] = useState(null);
  const [msg, setMsg] = useState("");
  const [, setParams] = useSearchParams();

  if (!clientes) return <p className="nf-ajuda">Carregando…</p>;
  if (editando)
    return (
      <div className="nf-bloco nf-caixa">
        <h3 className="nf-titulo">{editando.id ? "Editar cliente" : "Novo cliente"}</h3>
        <CadastroCliente valor={editando} onChange={setEditando} clientes={clientes} completo />
        <button
          type="button"
          className="btn-verde nf-largo"
          disabled={![11, 14].includes(so(editando.doc).length) || !editando.nome.trim()}
          onClick={async () => {
            await guardarCliente(editando);
            setMsg("Cliente salvo.");
            setEditando(null);
          }}
        >
          Salvar cliente
        </button>
        <button type="button" className="nf-largo nf-contorno" onClick={() => setEditando(null)}>
          Voltar
        </button>
      </div>
    );
  const f = tirarAcento(filtro);
  const lista = clientes.filter((c) => !f || tirarAcento(`${c.nome} ${c.cidade}`).includes(f) || (so(filtro) && so(c.doc).includes(so(filtro))));
  return (
    <div className="nf-bloco">
      <p className="nf-ajuda">Quem recebe nota fica salvo aqui sozinho. Na próxima, é só escolher o cliente.</p>
      <button type="button" className="btn-verde nf-largo" onClick={() => setEditando({ ...DEST_VAZIO })}>
        + Novo cliente
      </button>
      {msg && <p className="nf-msg">{msg}</p>}
      <input className="nf-busca" placeholder="Procurar por nome, CPF ou CNPJ" value={filtro} onChange={(e) => setFiltro(e.target.value)} />
      {!lista.length && <p className="nf-ajuda">{clientes.length ? "Nenhum cliente com esse nome." : "Nenhum cliente salvo ainda."}</p>}
      {lista.map((c) => (
        <div key={c.id} className="nf-nota">
          <div className="nf-nota-topo">
            <b>{c.nome || formatarDoc(c.doc)}</b>
            <small>{so(c.doc).length === 14 ? "Empresa" : "Pessoa"}</small>
          </div>
          <small>
            {formatarDoc(c.doc)}
            {c.cidade ? ` · ${c.cidade}/${c.uf}` : ""}
            {c.notas ? ` · ${c.notas} ${c.notas === 1 ? "nota" : "notas"}` : ""}
          </small>
          <div className="nf-acoes">
            <button type="button" className="verde" onClick={() => setParams({ aba: "nova", cliente: c.id }, { replace: true })}>
              Emitir nota
            </button>
            <button type="button" onClick={() => setEditando({ ...dadosDoCliente(c), id: c.id })}>
              Editar
            </button>
            <button
              type="button"
              className="perigo"
              onClick={() => {
                if (window.confirm(`Apagar ${c.nome || "este cliente"} da lista?`)) deleteDoc(doc(db, ...L(), "notaClientes", c.id));
              }}
            >
              Apagar
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Dados de quem recebe a nota. Procura entre os clientes salvos pelo nome ou documento; com CNPJ
 * completo que ainda não está salvo, busca a empresa na Receita sozinho e preenche o endereço.
 */
function CadastroCliente({ valor, onChange, clientes, completo, onEscolher }) {
  const [busca, setBusca] = useState("");
  const [buscando, setBuscando] = useState(false);
  const [aviso, setAviso] = useState("");
  const buscado = useRef(so(valor.doc));
  const mudar = (campo) => (e) => onChange({ ...valor, [campo]: e.target.value });
  const d = so(valor.doc);

  useEffect(() => {
    if (d.length !== 14 || buscado.current === d) return;
    buscado.current = d;
    const salvo = (clientes || []).find((c) => so(c.doc) === d);
    if (salvo) {
      onChange({ ...dadosDoCliente(salvo), id: valor.id });
      setAviso("Cliente já salvo: dados preenchidos.");
      return;
    }
    setBuscando(true);
    setAviso("");
    api({ op: "cnpj", cnpj: d })
      .then((r) =>
        onChange({
          ...valor,
          nome: r.nome || valor.nome,
          logradouro: r.logradouro || valor.logradouro,
          numero: r.numero || valor.numero,
          bairro: r.bairro || valor.bairro,
          cidade: r.cidade || valor.cidade,
          uf: r.uf || valor.uf,
          cep: r.cep || valor.cep,
        })
      )
      .then(() => setAviso("Dados da empresa preenchidos pela Receita."))
      .catch((e) => setAviso(e.message))
      .finally(() => setBuscando(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d]);

  const f = tirarAcento(busca);
  const achados = busca.trim()
    ? (clientes || []).filter((c) => tirarAcento(c.nome).includes(f) || (so(busca) && so(c.doc).includes(so(busca)))).slice(0, 6)
    : [];

  return (
    <div className="nf-dest">
      {onEscolher && (clientes || []).length > 0 && (
        <div className="nf-procura">
          <input className="nf-busca" placeholder={`Procurar cliente salvo (${clientes.length})`} value={busca} onChange={(e) => setBusca(e.target.value)} />
          {achados.length > 0 && (
            <div className="nf-lista-escolha">
              {achados.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    buscado.current = so(c.doc);
                    onEscolher(c);
                    setBusca("");
                    setAviso("");
                  }}
                >
                  <b>{c.nome || formatarDoc(c.doc)}</b>
                  <small>
                    {formatarDoc(c.doc)}
                    {c.cidade ? ` · ${c.cidade}` : ""}
                  </small>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      <label className="nf-campo">
        {completo ? "CNPJ (ou CPF)" : "CPF ou CNPJ na nota (opcional)"}
        <input inputMode="numeric" value={valor.doc} onChange={mudar("doc")} placeholder={completo ? "Digite o CNPJ: o resto preenche sozinho" : "Só se o cliente pedir"} />
      </label>
      {(buscando || aviso) && <p className={`nf-msg ${aviso && !buscando && !/preenchid/.test(aviso) ? "erro" : ""}`}>{buscando ? "Buscando a empresa…" : aviso}</p>}
      <label className="nf-campo">
        {d.length === 14 ? "Razão social" : "Nome"}
        <input value={valor.nome} onChange={mudar("nome")} placeholder={completo ? "" : "Opcional"} />
      </label>
      {completo && (
        <>
          <label className="nf-campo">
            Inscrição estadual (se tiver)
            <input inputMode="numeric" value={valor.ie} onChange={mudar("ie")} placeholder="Deixe vazio se for isento" />
          </label>
          <div className="nf-linha">
            <label className="nf-campo" style={{ flex: 3 }}>
              Rua
              <input value={valor.logradouro} onChange={mudar("logradouro")} />
            </label>
            <label className="nf-campo" style={{ flex: 1 }}>
              Nº
              <input value={valor.numero} onChange={mudar("numero")} />
            </label>
          </div>
          <div className="nf-linha">
            <label className="nf-campo">
              Bairro
              <input value={valor.bairro} onChange={mudar("bairro")} />
            </label>
            <label className="nf-campo">
              CEP
              <input inputMode="numeric" value={valor.cep} onChange={mudar("cep")} />
            </label>
          </div>
          <div className="nf-linha">
            <label className="nf-campo" style={{ flex: 3 }}>
              Cidade
              <input value={valor.cidade} onChange={mudar("cidade")} />
            </label>
            <label className="nf-campo" style={{ flex: 1 }}>
              UF
              <select value={valor.uf} onChange={mudar("uf")}>
                <option value="">—</option>
                {UFS.map((u) => (
                  <option key={u}>{u}</option>
                ))}
              </select>
            </label>
          </div>
          <label className="nf-campo">
            E-mail para receber a nota (opcional)
            <input type="email" value={valor.email} onChange={mudar("email")} />
          </label>
        </>
      )}
    </div>
  );
}

function faltaNoDestinatario(dest) {
  const falta = [];
  if (so(dest.doc).length !== 14 && so(dest.doc).length !== 11) falta.push("CNPJ");
  if (!dest.nome.trim()) falta.push("nome");
  if (!dest.logradouro.trim()) falta.push("rua");
  if (!dest.numero.trim()) falta.push("número");
  if (!dest.bairro.trim()) falta.push("bairro");
  if (!dest.cidade.trim()) falta.push("cidade");
  if (!dest.uf) falta.push("UF");
  if (so(dest.cep).length !== 8) falta.push("CEP");
  return falta;
}

// ------------------------------------------------------------------ Emitir

/** Notas já emitidas por venda (para o Histórico mostrar "Nota nº X" no lugar do botão). */
export function useNotasDasVendas(ligado) {
  const [porVenda, setPorVenda] = useState({});
  useEffect(() => {
    if (!ligado) return undefined;
    return onSnapshot(
      query(collection(db, ...L(), "notas"), where("vendaId", "!=", null), limit(300)),
      (s) => {
        const m = {};
        for (const d of s.docs) {
          const n = { id: d.id, ...d.data() };
          if (n.status === "error" || n.status === "cancelled") continue;
          m[n.vendaId] = n;
        }
        setPorVenda(m);
      },
      () => setPorVenda({})
    );
  }, [ligado]);
  return porVenda;
}

function pagamentosDaVenda(v) {
  if (Array.isArray(v.pagamentos) && v.pagamentos.length) return v.pagamentos.map((p) => ({ forma: String(p.forma || ""), valor: Number(p.valor || 0) }));
  return [{ forma: String(v.formaPagamento || "Dinheiro"), valor: Number(v.total || 0) - Number(v.taxaEntrega || 0) }];
}

/** NCM e ST do item: o salvo no produto, senão a sugestão pelo nome. */
function fiscalDe(salvo, nome, categoria) {
  if (so(salvo?.ncm).length === 8) return { ncm: so(salvo.ncm), st: salvo.st === true, origem: salvo.ncmSugerido ? "sugerido" : "salvo" };
  const s = sugerirNcm(nome, categoria);
  if (s) return { ncm: s.ncm, st: s.st, origem: "sugerido", rotulo: s.rotulo };
  return { ncm: "", st: salvo?.st === true, origem: "falta" };
}

/**
 * Tela de emitir. Sem venda: nota avulsa (escolhe os itens tocando). Com venda (Histórico): os itens
 * e o pagamento vêm da venda e só o NCM pode mudar.
 */
export function FormNota({ venda = null, onFechar = null }) {
  const produtos = useColecao("produtos");
  const extras = useColecao("notaItens");
  const clientes = useColecao("notaClientes");
  const [params, setParams] = useSearchParams();
  const [modelo, setModelo] = useState(65);
  const [dest, setDest] = useState({ ...DEST_VAZIO });
  const [itens, setItens] = useState([]);
  const [forma, setForma] = useState("Dinheiro");
  const [enviando, setEnviando] = useState(false);
  const [msg, setMsg] = useState("");
  const [feito, setFeito] = useState(null);
  const vendaId = useRef(venda?.id || novoId());
  const prontoVenda = useRef(false);

  const porId = useMemo(() => Object.fromEntries((produtos || []).map((p) => [p.id, p])), [produtos]);
  const porNome = useMemo(() => Object.fromEntries((produtos || []).map((p) => [tirarAcento(p.nome).trim(), p])), [produtos]);

  // Itens da venda (Histórico), quando os produtos chegarem.
  useEffect(() => {
    if (!venda || !produtos || prontoVenda.current) return;
    prontoVenda.current = true;
    setItens(
      (venda.itens || []).map((i, k) => {
        const nome = String(partesDoItem(i).nome || i.nome || "");
        const p = porId[i.id] || porId[i.produtoId] || porNome[tirarAcento(nome).trim()] || porNome[tirarAcento(i.nome).trim()] || null;
        return { k: `v${k}`, ref: p ? { col: "produtos", id: p.id } : null, nome: String(i.nome || nome), qtd: qtdItem(i), preco: Number(i.preco || 0), kg: i.porKg === true, ...fiscalDe(p, nome, p?.categoria) };
      })
    );
  }, [venda, produtos, porId, porNome]);

  // Veio de Clientes → "Emitir nota".
  useEffect(() => {
    const c = params.get("cliente");
    if (venda || !c || !clientes) return;
    const achado = clientes.find((x) => x.id === c);
    if (achado) escolherCliente(achado);
    const p = new URLSearchParams(params);
    p.delete("cliente");
    setParams(p, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params, clientes, venda]);

  function escolherCliente(c) {
    setDest(dadosDoCliente(c));
    setModelo(so(c.doc).length === 14 && c.modelo !== 65 ? 55 : Number(c.modelo) === 55 ? 55 : 65);
  }

  function adicionar(p, col) {
    setItens((lista) => {
      const ja = lista.find((i) => i.ref?.col === col && i.ref?.id === p.id);
      if (ja) return lista.map((i) => (i === ja ? { ...i, qtd: r2(i.qtd + 1) } : i));
      return [...lista, { k: `${col}-${p.id}-${Date.now()}`, ref: { col, id: p.id }, nome: String(p.nome || ""), qtd: 1, preco: Number(p.preco || 0), kg: p.porKg === true, ...fiscalDe(p, p.nome, p.categoria) }];
    });
  }
  const mudarItem = (k, dados) => setItens((lista) => lista.map((i) => (i.k === k ? { ...i, ...dados } : i)));
  const tirarItem = (k) => setItens((lista) => lista.filter((i) => i.k !== k));

  const somaItens = r2(itens.reduce((s, i) => s + i.qtd * i.preco, 0));
  const total = venda ? r2(Number(venda.total || 0) - Number(venda.taxaEntrega || 0)) : somaItens;
  const desconto = venda ? Math.max(0, r2(somaItens - total)) : 0;
  const faltaNcm = itens.filter((i) => so(i.ncm).length !== 8);
  const sugeridos = itens.filter((i) => i.origem === "sugerido").length;
  const faltaDest = modelo === 55 ? faltaNoDestinatario(dest) : [];
  const docOk = !so(dest.doc) || [11, 14].includes(so(dest.doc).length);
  const itemRuim = itens.find((i) => !(i.qtd > 0) || !(i.preco > 0));
  const pode = itens.length > 0 && !faltaNcm.length && !faltaDest.length && docOk && !itemRuim && total > 0;

  async function emitir() {
    setEnviando(true);
    setMsg("");
    try {
      const r = await api({
        op: "emitir",
        modelo,
        vendaId: vendaId.current,
        itens: itens.map((i) => ({ nome: i.nome, qtd: i.qtd, preco: i.preco, ncm: so(i.ncm), st: i.st, kg: i.kg })),
        dest: so(dest.doc) ? { ...dest, doc: so(dest.doc), cep: so(dest.cep) } : null,
        pagamentos: venda ? pagamentosDaVenda(venda) : [{ forma, valor: total }],
        desconto,
      });
      setFeito(r);
      // O que foi usado nesta nota fica salvo para a próxima: NCM dos produtos e o cliente.
      const salvar = itens.filter((i) => i.ref && so(i.ncm).length === 8 && i.origem !== "salvo");
      await Promise.all([
        ...salvar.map((i) => setDoc(doc(db, ...L(), i.ref.col, i.ref.id), { ncm: so(i.ncm), st: i.st, ncmSugerido: i.origem === "sugerido" }, { merge: true })),
        so(dest.doc) && r.status !== "error"
          ? guardarCliente(dest, { modelo, ultimaNotaEm: Date.now(), notas: (Number(clientes?.find((c) => so(c.doc) === so(dest.doc))?.notas) || 0) + 1 })
          : null,
      ]).catch(() => {});
    } catch (e) {
      setMsg(e.message);
    }
    setEnviando(false);
  }

  function outraNota() {
    vendaId.current = novoId();
    setFeito(null);
    setItens([]);
    setDest({ ...DEST_VAZIO });
    setMsg("");
  }

  if (feito)
    return (
      <div className="nf-resultado">
        <Selo status={feito.status} />
        {feito.status === "issued" && (
          <>
            <h3>
              {modelo === 55 ? "NF-e" : "NFC-e"} nº {feito.numero} autorizada
            </h3>
            {feito.homologacao && <p className="nf-ajuda">Nota de teste (homologação): não tem valor fiscal.</p>}
            <div className="nf-acoes grande">
              <button type="button" className="btn-verde" onClick={() => abrirArquivoNota(feito.invoiceId, "danfe").catch((e) => setMsg(e.message))}>
                Abrir DANFE (PDF)
              </button>
              <button type="button" onClick={() => abrirArquivoNota(feito.invoiceId, "xml").catch((e) => setMsg(e.message))}>
                Baixar XML
              </button>
            </div>
          </>
        )}
        {feito.status === "error" && <p className="nf-msg erro">{feito.motivo || "A Sefaz recusou a nota."}</p>}
        {(feito.status === "queued" || feito.status === "processing") && <p className="nf-ajuda">A Sefaz ainda está processando. Veja na aba Notas daqui a pouco.</p>}
        {msg && <p className="nf-msg erro">{msg}</p>}
        {feito.status === "error" ? (
          <button type="button" className="nf-largo nf-contorno" onClick={() => setFeito(null)}>
            Voltar e corrigir
          </button>
        ) : onFechar ? (
          <button type="button" className="nf-largo nf-contorno" onClick={onFechar}>
            Fechar
          </button>
        ) : (
          <button type="button" className="btn-verde nf-largo" onClick={outraNota}>
            Emitir outra nota
          </button>
        )}
      </div>
    );

  return (
    <div className="nf-form">
      <div className="nf-tipo" role="radiogroup" aria-label="Tipo de nota">
        <button type="button" className={modelo === 65 ? "ativo" : ""} aria-pressed={modelo === 65} onClick={() => setModelo(65)}>
          Consumidor
          <small>NFC-e (cupom)</small>
        </button>
        <button type="button" className={modelo === 55 ? "ativo" : ""} aria-pressed={modelo === 55} onClick={() => setModelo(55)}>
          Empresa
          <small>NF-e (com CNPJ)</small>
        </button>
      </div>

      <section className="nf-secao">
        <h3>Cliente</h3>
        <CadastroCliente valor={dest} onChange={setDest} clientes={clientes} completo={modelo === 55} onEscolher={escolherCliente} />
      </section>

      <section className="nf-secao">
        <h3>{venda ? `Itens de ${venda.titulo || "venda"}` : "Itens"}</h3>
        {!venda && <EscolherItens produtos={produtos} extras={extras} onEscolher={adicionar} />}
        {itens.length > 0 && (
          <div className="nf-itens">
            {itens.map((i) => (
              <div key={i.k} className="nf-item">
                <div className="nf-item-topo">
                  <span className="nf-item-nome">{venda ? `${i.qtd}x ${i.nome}` : i.nome}</span>
                  {!venda && (
                    <button type="button" className="nf-tirar" aria-label={`Tirar ${i.nome}`} onClick={() => tirarItem(i.k)}>
                      ✕
                    </button>
                  )}
                </div>
                <div className="nf-item-linha">
                  {!venda && (
                    <>
                      <div className="nf-qtd">
                        <button type="button" aria-label="Menos" onClick={() => (i.qtd <= (i.kg ? 0.1 : 1) ? tirarItem(i.k) : mudarItem(i.k, { qtd: r2(i.qtd - 1) }))}>
                          −
                        </button>
                        <input inputMode="decimal" aria-label="Quantidade" value={i.qtdTxt ?? String(i.qtd).replace(".", ",")} onChange={(e) => mudarItem(i.k, { qtdTxt: e.target.value, qtd: Number(e.target.value.replace(",", ".")) || 0 })} onBlur={() => mudarItem(i.k, { qtdTxt: undefined })} />
                        <button type="button" aria-label="Mais" onClick={() => mudarItem(i.k, { qtd: r2(i.qtd + 1), qtdTxt: undefined })}>
                          +
                        </button>
                      </div>
                      <label className="nf-preco">
                        R$
                        <input inputMode="decimal" value={i.precoTxt ?? moeda(i.preco)} onChange={(e) => mudarItem(i.k, { precoTxt: e.target.value, preco: Number(e.target.value.replace(/\./g, "").replace(",", ".")) || 0 })} onBlur={() => mudarItem(i.k, { precoTxt: undefined })} />
                      </label>
                    </>
                  )}
                  <input
                    inputMode="numeric"
                    placeholder="NCM"
                    aria-label="NCM"
                    className={`nf-ncm ${so(i.ncm).length === 8 ? "" : "nf-vazio"}`}
                    value={i.ncm}
                    onChange={(e) => mudarItem(i.k, { ncm: so(e.target.value).slice(0, 8), origem: "digitado" })}
                  />
                  <button type="button" className={`nf-st-chip ${i.st ? "ativo" : ""}`} title="Imposto já pago na compra (substituição tributária)" onClick={() => mudarItem(i.k, { st: !i.st, origem: i.origem === "salvo" ? "digitado" : i.origem })}>
                    ST
                  </button>
                </div>
                {i.origem === "sugerido" && <small className="nf-dica">NCM sugerido{i.rotulo ? ` (${i.rotulo})` : ""}. Fica salvo no produto.</small>}
                {i.origem === "falta" && <small className="nf-dica erro">Não achei o NCM desse item. Digite os 8 números (o contador passa).</small>}
              </div>
            ))}
            {desconto > 0 && <p className="nf-ajuda">Desconto de R$ {moeda(desconto)} dividido entre os itens.</p>}
          </div>
        )}
      </section>

      {!venda && (
        <section className="nf-secao">
          <h3>Pagamento</h3>
          <div className="nf-formas">
            {FORMAS.map((f) => (
              <button key={f} type="button" className={forma === f ? "ativo" : ""} onClick={() => setForma(f)}>
                {f}
              </button>
            ))}
          </div>
        </section>
      )}

      {sugeridos > 0 && <p className="nf-ajuda">{sugeridos === 1 ? "1 NCM foi sugerido" : `${sugeridos} NCMs foram sugeridos`} pelo nome do produto. Se o contador passar outro, troque aqui ou em Produtos (NCM).</p>}
      {faltaDest.length > 0 && <p className="nf-msg erro">Para NF-e falta: {faltaDest.join(", ")}.</p>}
      {!docOk && <p className="nf-msg erro">CPF tem 11 números e CNPJ tem 14.</p>}
      {itemRuim && <p className="nf-msg erro">Confira a quantidade e o preço de {itemRuim.nome}.</p>}
      {msg && <p className="nf-msg erro">{msg}</p>}
      <button type="button" className="btn-verde nf-largo nf-emitir" disabled={enviando || !pode} onClick={emitir}>
        {enviando ? "Enviando para a Sefaz…" : itens.length ? `Emitir ${modelo === 55 ? "NF-e" : "NFC-e"} · R$ ${moeda(total)}` : "Escolha os itens da nota"}
      </button>
    </div>
  );
}

/** Escolher tocando: produtos do cardápio e itens só da nota; "+ Item novo" quando não tiver. */
function EscolherItens({ produtos, extras, onEscolher }) {
  const [busca, setBusca] = useState("");
  const [novo, setNovo] = useState(null);
  const [aberto, setAberto] = useState(false);
  const f = tirarAcento(busca);
  const todos = [...(produtos || []).filter((p) => p.ativo !== false).map((p) => ({ ...p, col: "produtos" })), ...(extras || []).map((p) => ({ ...p, col: "notaItens", soNota: true }))];
  const lista = todos.filter((p) => !f || tirarAcento(`${p.nome} ${p.categoria || ""}`).includes(f));
  const mostrar = aberto || f ? lista.slice(0, f ? 40 : 200) : [];

  if (novo) return <ItemNovo inicial={novo} extras={extras} onCancelar={() => setNovo(null)} onPronto={(p) => { onEscolher(p, "notaItens"); setNovo(null); setBusca(""); }} />;
  return (
    <div className="nf-escolher">
      <div className="nf-linha">
        <input className="nf-busca" placeholder="Procurar produto para adicionar" value={busca} onChange={(e) => setBusca(e.target.value)} onFocus={() => setAberto(true)} />
        <button type="button" className="nf-buscar" onClick={() => setNovo({ nome: busca })}>
          + Novo
        </button>
      </div>
      {mostrar.length > 0 && (
        <div className="nf-grade">
          {mostrar.map((p) => (
            <button key={p.col + p.id} type="button" onClick={() => onEscolher(p, p.col)}>
              <span>{p.nome}</span>
              <small>
                R$ {moeda(p.preco)}
                {p.soNota ? " · só na nota" : ""}
              </small>
            </button>
          ))}
        </div>
      )}
      {(aberto || f) && (
        <div className="nf-escolher-rodape">
          {f && !lista.length && <span>Nada com “{busca}”.</span>}
          <button type="button" className="nf-link" onClick={() => setNovo({ nome: busca })}>
            + Adicionar item que não está no cardápio
          </button>
          {aberto && !f && (
            <button type="button" className="nf-link cinza" onClick={() => setAberto(false)}>
              Fechar lista
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function ItemNovo({ inicial, extras, onCancelar, onPronto }) {
  const [nome, setNome] = useState(inicial.nome || "");
  const [preco, setPreco] = useState("");
  const [kg, setKg] = useState(false);
  const [ncm, setNcm] = useState("");
  const [st, setSt] = useState(false);
  const [ncmMexido, setNcmMexido] = useState(false);
  const [msg, setMsg] = useState("");
  const sug = sugerirNcm(nome);
  const ncmFinal = ncmMexido ? ncm : sug?.ncm || "";
  const stFinal = ncmMexido ? st : sug?.st || false;
  const valor = Number(preco.replace(/\./g, "").replace(",", ".")) || 0;

  async function pronto() {
    setMsg("");
    try {
      const dados = { nome: nome.trim(), preco: valor, porKg: kg, ncm: ncmFinal, st: stFinal, ncmSugerido: !ncmMexido && !!sug };
      // Mesmo nome de um item já guardado: atualiza ele em vez de criar outro igual.
      const igual = (extras || []).find((x) => tirarAcento(x.nome).trim() === tirarAcento(nome).trim());
      if (igual) {
        await setDoc(doc(db, ...L(), "notaItens", igual.id), dados, { merge: true });
        return onPronto({ ...igual, ...dados });
      }
      const ref = await addDoc(collection(db, ...L(), "notaItens"), { ...dados, criadoEm: Date.now() });
      onPronto({ id: ref.id, ...dados });
    } catch (e) {
      setMsg("Não deu para salvar o item agora.");
    }
  }

  return (
    <div className="nf-bloco nf-caixa">
      <h3 className="nf-titulo">Item que não está no cardápio</h3>
      <label className="nf-campo">
        Nome do item
        <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Carvão 5kg, Refrigerante fardo" autoFocus />
      </label>
      <div className="nf-linha">
        <label className="nf-campo">
          Preço {kg ? "do kg" : "da unidade"}
          <input inputMode="decimal" value={preco} onChange={(e) => setPreco(e.target.value)} placeholder="0,00" />
        </label>
        <label className="nf-campo">
          Vende por
          <select value={kg ? "kg" : "un"} onChange={(e) => setKg(e.target.value === "kg")}>
            <option value="un">Unidade</option>
            <option value="kg">Quilo (kg)</option>
          </select>
        </label>
      </div>
      <div className="nf-linha">
        <label className="nf-campo">
          NCM
          <input inputMode="numeric" value={ncmFinal} onChange={(e) => { setNcmMexido(true); setSt(stFinal); setNcm(so(e.target.value).slice(0, 8)); }} placeholder="8 números" className={ncmFinal.length === 8 ? "" : "nf-vazio"} />
        </label>
        <button type="button" className={`nf-st-chip alto ${stFinal ? "ativo" : ""}`} onClick={() => { setNcmMexido(true); setNcm(ncmFinal); setSt(!stFinal); }}>
          ST
        </button>
      </div>
      {!ncmMexido && sug && <small className="nf-dica">NCM sugerido pelo nome: {sug.rotulo}.</small>}
      <p className="nf-ajuda">O item fica guardado para as próximas notas (não aparece no cardápio dos clientes).</p>
      {msg && <p className="nf-msg erro">{msg}</p>}
      <button type="button" className="btn-verde nf-largo" disabled={!nome.trim() || !(valor > 0)} onClick={pronto}>
        Adicionar na nota
      </button>
      <button type="button" className="nf-largo nf-contorno" onClick={onCancelar}>
        Voltar
      </button>
    </div>
  );
}

/** Janela do Histórico: emite a nota de uma venda. */
export function EmitirNota({ venda, onFechar }) {
  return (
    <div className="nf-fundo" onClick={onFechar}>
      <div className="nf-folha" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Emitir nota fiscal">
        <div className="nf-folha-topo">
          <h2>Emitir nota</h2>
          <button type="button" className="nf-x" onClick={onFechar} aria-label="Fechar">
            ✕
          </button>
        </div>
        <p className="nf-ajuda">
          {venda.titulo || "Venda"} · R$ {moeda(Number(venda.total || 0) - Number(venda.taxaEntrega || 0))}
          {Number(venda.taxaEntrega || 0) > 0 ? " (sem a taxa de entrega)" : ""}
        </p>
        <FormNota venda={venda} onFechar={onFechar} />
      </div>
    </div>
  );
}
