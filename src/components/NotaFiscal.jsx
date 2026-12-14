// Nota fiscal (função "só pra quem pediu"): a loja emite NF-e (venda para empresa) e NFC-e (cupom do
// consumidor) pela conta dela no Notaas. A chave da API fica no servidor (o celular nunca vê a chave).
// - ConfigNotaFiscal: cartão em Configurações (chave, códigos fiscais dos produtos e notas emitidas).
// - EmitirNota: janela aberta no Histórico de pedidos para emitir a nota de uma venda.
import { useEffect, useMemo, useState } from "react";
import { collection, doc, limit, onSnapshot, orderBy, query, setDoc, where } from "../firestore";
import { auth, db } from "../firebase";
import { L, getLoja } from "../loja";
import { mesasApi } from "../tenant";
import { partesDoItem } from "../utils/montagem";
import { moeda, qtdItem } from "../utils/tipoVenda";
import "./NotaFiscal.css";

const UFS = "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" ");
const so = (v) => String(v || "").replace(/\D/g, "");
const api = (corpo) => mesasApi("_nota", corpo);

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

function useProdutos() {
  const [lista, setLista] = useState([]);
  useEffect(
    () =>
      onSnapshot(collection(db, ...L(), "produtos"), (s) =>
        setLista(s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => String(a.nome || "").localeCompare(String(b.nome || ""))))
      ),
    []
  );
  return lista;
}

function Selo({ status }) {
  const [txt, cls] = STATUS[status] || [status || "—", "espera"];
  return <span className={`nf-selo ${cls}`}>{txt}</span>;
}

// ------------------------------------------------------------------ Configurações

export function ConfigNotaFiscal({ souDono }) {
  const [estado, setEstado] = useState(null);
  const [aberto, setAberto] = useState("");
  const [chave, setChave] = useState("");
  const [uf, setUf] = useState("PE");
  const [msg, setMsg] = useState("");
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    api({ op: "estado" })
      .then((e) => {
        setEstado(e);
        setUf(e.uf || "PE");
      })
      .catch((e) => setEstado({ erro: e.message }));
  }, []);

  async function salvar() {
    setOcupado(true);
    setMsg("");
    try {
      const r = await api({ op: "salvar", chave: chave.trim(), uf });
      setEstado((e) => ({ ...e, ...r }));
      setChave("");
      setMsg("Salvo! A nota fiscal está pronta para usar.");
    } catch (e) {
      setMsg(e.message);
    }
    setOcupado(false);
  }

  if (!estado) return null;
  return (
    <div className="config-card nf-card">
      <div className="config-icon">🧾</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <h2>Nota fiscal</h2>
        {estado.erro ? (
          <p>{estado.erro}</p>
        ) : (
          <p>
            {estado.configurado
              ? `Ligada pelo Notaas (chave …${estado.fimChave}). Emita a nota em Histórico de pedidos, no botão "Emitir nota".`
              : "NF-e para empresa e NFC-e para o consumidor, pela sua conta no Notaas (20 notas por mês grátis)."}
          </p>
        )}

        {!estado.erro && (
          <div className="nf-abas">
            {souDono && (
              <button type="button" className={aberto === "chave" ? "ativo" : ""} onClick={() => setAberto(aberto === "chave" ? "" : "chave")}>
                {estado.configurado ? "Conta" : "Ligar a nota"}
              </button>
            )}
            <button type="button" className={aberto === "produtos" ? "ativo" : ""} onClick={() => setAberto(aberto === "produtos" ? "" : "produtos")}>
              Produtos (NCM)
            </button>
            {estado.configurado && (
              <button type="button" className={aberto === "notas" ? "ativo" : ""} onClick={() => setAberto(aberto === "notas" ? "" : "notas")}>
                Notas
              </button>
            )}
          </div>
        )}

        {aberto === "chave" && souDono && (
          <div className="nf-bloco">
            <ol className="nf-passos">
              <li>
                Crie a conta da sua empresa em <b>notaas.com.br</b> (plano grátis: 20 notas por mês).
              </li>
              <li>
                No painel do Notaas, cadastre o <b>certificado digital A1</b>, a <b>inscrição estadual</b>, o <b>regime</b> (Simples Nacional ou MEI) e, para o cupom
                (NFC-e), o <b>CSC</b>. Seu contador passa esses dados.
              </li>
              <li>
                Em <b>API Keys → Nova Key</b>, copie a chave (começa com <code>ntaas_</code>) e cole aqui.
              </li>
            </ol>
            <label className="nf-campo">
              Chave da API do Notaas
              <input type="password" autoComplete="off" value={chave} onChange={(e) => setChave(e.target.value)} placeholder={estado.configurado ? `Já cadastrada (…${estado.fimChave}). Cole outra para trocar` : "ntaas_..."} />
            </label>
            <label className="nf-campo">
              Estado da loja
              <select value={uf} onChange={(e) => setUf(e.target.value)}>
                {UFS.map((u) => (
                  <option key={u}>{u}</option>
                ))}
              </select>
            </label>
            <button type="button" className="btn-verde nf-largo" disabled={ocupado || (!chave.trim() && !estado.configurado)} onClick={salvar}>
              {ocupado ? "Conferindo a chave…" : "Salvar"}
            </button>
            {msg && <p className="nf-msg">{msg}</p>}
            <p className="nf-ajuda">Os impostos seguem o Simples Nacional / MEI. Os códigos de cada produto (NCM) e o que é substituição tributária quem confirma é o seu contador.</p>
          </div>
        )}

        {aberto === "produtos" && <CodigosProdutos />}
        {aberto === "notas" && <NotasEmitidas souDono={souDono} />}
      </div>
    </div>
  );
}

function CodigosProdutos() {
  const produtos = useProdutos();
  const [filtro, setFiltro] = useState("");
  const [salvo, setSalvo] = useState("");
  const faltam = produtos.filter((p) => so(p.ncm).length !== 8).length;
  const lista = produtos.filter((p) => !filtro || String(p.nome || "").toLowerCase().includes(filtro.toLowerCase()));

  async function gravar(p, dados) {
    await setDoc(doc(db, ...L(), "produtos", p.id), dados, { merge: true });
    setSalvo(p.id);
    setTimeout(() => setSalvo(""), 1200);
  }

  return (
    <div className="nf-bloco">
      <p className="nf-ajuda">
        Cada produto precisa do <b>NCM</b> (8 números) para sair na nota. Marque <b>ST</b> quando o produto já vem com o imposto pago na compra (ex.: refrigerante, cerveja,
        água). Confirme com o seu contador.
        {faltam > 0 && <b className="nf-falta"> {faltam} sem NCM.</b>}
      </p>
      <input className="nf-busca" placeholder="Procurar produto" value={filtro} onChange={(e) => setFiltro(e.target.value)} />
      <div className="nf-produtos">
        {lista.map((p) => (
          <div key={p.id} className="nf-produto">
            <span className="nf-produto-nome">
              {p.nome}
              {salvo === p.id && <span className="nf-salvo"> ✓</span>}
            </span>
            <input
              inputMode="numeric"
              maxLength={10}
              placeholder="NCM"
              defaultValue={p.ncm || ""}
              className={so(p.ncm).length === 8 ? "" : "nf-vazio"}
              onBlur={(e) => {
                const v = so(e.target.value).slice(0, 8);
                if (v !== so(p.ncm)) gravar(p, { ncm: v });
              }}
            />
            <label className="nf-st" title="Imposto já pago na compra (substituição tributária)">
              <input type="checkbox" checked={p.st === true} onChange={(e) => gravar(p, { st: e.target.checked })} /> ST
            </label>
          </div>
        ))}
      </div>
    </div>
  );
}

function NotasEmitidas({ souDono }) {
  const [notas, setNotas] = useState(null);
  const [msg, setMsg] = useState("");
  const [ocupado, setOcupado] = useState("");
  useEffect(
    () =>
      onSnapshot(
        query(collection(db, ...L(), "notas"), orderBy("criadoEm", "desc"), limit(40)),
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
  return (
    <div className="nf-bloco">
      {msg && <p className="nf-msg erro">{msg}</p>}
      {notas.map((n) => (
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

// ------------------------------------------------------------------ Emitir nota de uma venda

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

export function EmitirNota({ venda, onFechar }) {
  const produtos = useProdutos();
  const porId = useMemo(() => Object.fromEntries(produtos.map((p) => [p.id, p])), [produtos]);
  const porNome = useMemo(() => Object.fromEntries(produtos.map((p) => [String(p.nome || "").trim().toLowerCase(), p])), [produtos]);
  const [modelo, setModelo] = useState(65);
  const [dest, setDest] = useState({ doc: "", nome: "", ie: "", email: "", logradouro: "", numero: "", complemento: "", bairro: "", cidade: "", uf: "", cep: "" });
  const [ncmManual, setNcmManual] = useState({});
  const [buscando, setBuscando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [msg, setMsg] = useState("");
  const [feito, setFeito] = useState(null);

  const itens = (venda.itens || []).map((i, k) => {
    const p = porId[i.id] || porNome[String(partesDoItem(i).nome || i.nome || "").trim().toLowerCase()] || null;
    const ncm = so(ncmManual[k] ?? p?.ncm ?? "");
    return { k, item: i, produto: p, nome: String(i.nome || ""), qtd: qtdItem(i), preco: Number(i.preco || 0), ncm, st: p?.st === true, kg: i.porKg === true };
  });
  const somaItens = Math.round(itens.reduce((s, i) => s + i.qtd * i.preco, 0) * 100) / 100;
  const totalProdutos = Math.round((Number(venda.total || 0) - Number(venda.taxaEntrega || 0)) * 100) / 100;
  const desconto = Math.max(0, Math.round((somaItens - totalProdutos) * 100) / 100);
  const faltaNcm = itens.filter((i) => i.ncm.length !== 8);
  const mudar = (campo) => (e) => setDest((d) => ({ ...d, [campo]: e.target.value }));

  async function buscarCnpj() {
    setBuscando(true);
    setMsg("");
    try {
      const r = await api({ op: "cnpj", cnpj: dest.doc });
      setDest((d) => ({ ...d, nome: r.nome || d.nome, logradouro: r.logradouro || d.logradouro, numero: r.numero || d.numero, bairro: r.bairro || d.bairro, cidade: r.cidade || d.cidade, uf: r.uf || d.uf, cep: r.cep || d.cep }));
    } catch (e) {
      setMsg(e.message);
    }
    setBuscando(false);
  }

  async function emitir() {
    setEnviando(true);
    setMsg("");
    try {
      // O NCM digitado aqui fica salvo no produto para as próximas notas.
      await Promise.all(itens.filter((i) => ncmManual[i.k] !== undefined && i.produto && i.ncm.length === 8).map((i) => setDoc(doc(db, ...L(), "produtos", i.produto.id), { ncm: i.ncm }, { merge: true })));
      const r = await api({
        op: "emitir",
        modelo,
        vendaId: venda.id,
        itens: itens.map((i) => ({ nome: i.nome, qtd: i.qtd, preco: i.preco, ncm: i.ncm, st: i.st, kg: i.kg })),
        dest: so(dest.doc) ? { ...dest, doc: so(dest.doc), cep: so(dest.cep) } : null,
        pagamentos: pagamentosDaVenda(venda),
        desconto,
      });
      setFeito(r);
    } catch (e) {
      setMsg(e.message);
    }
    setEnviando(false);
  }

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
          {venda.titulo || "Venda"} · R$ {moeda(totalProdutos)}
          {Number(venda.taxaEntrega || 0) > 0 ? " (sem a taxa de entrega)" : ""}
        </p>

        {feito ? (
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
            {(feito.status === "queued" || feito.status === "processing") && (
              <p className="nf-ajuda">A Sefaz ainda está processando. Veja em Configurações → Nota fiscal → Notas daqui a pouco.</p>
            )}
            {msg && <p className="nf-msg erro">{msg}</p>}
            <button type="button" className="nf-largo nf-contorno" onClick={onFechar}>
              Fechar
            </button>
          </div>
        ) : (
          <>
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

            {modelo === 65 ? (
              <label className="nf-campo">
                CPF ou CNPJ na nota (opcional)
                <input inputMode="numeric" value={dest.doc} onChange={mudar("doc")} placeholder="Só se o cliente pedir" />
              </label>
            ) : (
              <div className="nf-dest">
                <div className="nf-linha">
                  <label className="nf-campo">
                    CNPJ de quem comprou
                    <input inputMode="numeric" value={dest.doc} onChange={mudar("doc")} placeholder="00.000.000/0000-00" />
                  </label>
                  <button type="button" className="nf-buscar" disabled={buscando || so(dest.doc).length !== 14} onClick={buscarCnpj}>
                    {buscando ? "…" : "Buscar"}
                  </button>
                </div>
                <label className="nf-campo">
                  Razão social
                  <input value={dest.nome} onChange={mudar("nome")} />
                </label>
                <label className="nf-campo">
                  Inscrição estadual (se tiver)
                  <input inputMode="numeric" value={dest.ie} onChange={mudar("ie")} placeholder="Deixe vazio se for isento" />
                </label>
                <div className="nf-linha">
                  <label className="nf-campo" style={{ flex: 3 }}>
                    Rua
                    <input value={dest.logradouro} onChange={mudar("logradouro")} />
                  </label>
                  <label className="nf-campo" style={{ flex: 1 }}>
                    Nº
                    <input value={dest.numero} onChange={mudar("numero")} />
                  </label>
                </div>
                <div className="nf-linha">
                  <label className="nf-campo">
                    Bairro
                    <input value={dest.bairro} onChange={mudar("bairro")} />
                  </label>
                  <label className="nf-campo">
                    CEP
                    <input inputMode="numeric" value={dest.cep} onChange={mudar("cep")} />
                  </label>
                </div>
                <div className="nf-linha">
                  <label className="nf-campo" style={{ flex: 3 }}>
                    Cidade
                    <input value={dest.cidade} onChange={mudar("cidade")} />
                  </label>
                  <label className="nf-campo" style={{ flex: 1 }}>
                    UF
                    <select value={dest.uf} onChange={mudar("uf")}>
                      <option value="">—</option>
                      {UFS.map((u) => (
                        <option key={u}>{u}</option>
                      ))}
                    </select>
                  </label>
                </div>
                <label className="nf-campo">
                  E-mail para receber a nota (opcional)
                  <input type="email" value={dest.email} onChange={mudar("email")} />
                </label>
              </div>
            )}

            <div className="nf-itens">
              {itens.map((i) => (
                <div key={i.k} className="nf-item">
                  <span>
                    {i.qtd}x {partesDoItem(i.item).nome}
                    {i.st && <small> · ST</small>}
                  </span>
                  <input
                    inputMode="numeric"
                    placeholder="NCM"
                    className={i.ncm.length === 8 ? "" : "nf-vazio"}
                    value={ncmManual[i.k] ?? i.ncm}
                    onChange={(e) => setNcmManual((m) => ({ ...m, [i.k]: so(e.target.value).slice(0, 8) }))}
                  />
                </div>
              ))}
              {desconto > 0 && <p className="nf-ajuda">Desconto de R$ {moeda(desconto)} dividido entre os itens.</p>}
            </div>
            {faltaNcm.length > 0 && <p className="nf-msg erro">Falta o NCM de {faltaNcm.length === 1 ? "1 produto" : `${faltaNcm.length} produtos`} (8 números). Peça ao contador.</p>}
            {msg && <p className="nf-msg erro">{msg}</p>}
            <button type="button" className="btn-verde nf-largo" disabled={enviando || faltaNcm.length > 0 || !itens.length} onClick={emitir}>
              {enviando ? "Enviando para a Sefaz…" : `Emitir ${modelo === 55 ? "NF-e" : "NFC-e"} · R$ ${moeda(totalProdutos)}`}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
