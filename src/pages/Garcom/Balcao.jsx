import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { L } from "../../loja";
import { collection, deleteDoc, doc, onSnapshot, orderBy, query, updateDoc } from "../../firestore";
import { db } from "../../firebase";
import { diferenca, totalDe } from "../../utils/itensMesa";
import { partesDoItem, textoDoItem } from "../../utils/montagem";
import { registrar } from "../../utils/registro";
import { avisarErro } from "../../utils/aviso";
import { modoDaComanda, useConfigImpressora } from "../../hooks/useConfigImpressora";
import { gerarComandaHTML, imprimir, imprimirPedidoBalcao, imprimirPedidoEntrega } from "../../utils/print";
import { TrocarValor, linhaAjustada } from "../../components/PesarItem";
import useFinalizarPedido from "../../components/FinalizarPedido";
import "../../styles/Garcom/Balcao.css";

const PASSOS = ["aberto", "Em preparo", "Pronto", "Entregue"];
const passoDe = (st) => (st === "aberta" ? 0 : Math.max(0, PASSOS.indexOf(st)));
const PROXIMO = { 0: ["Em preparo", "Começar preparo"], 1: ["Pronto", "Marcar pronto"], 2: ["Entregue", "Marcar entregue"] };
const moeda = (v) => Number(v || 0).toFixed(2).replace(".", ",");
const qtdDe = (i) => Number(i.qtd ?? i.quantidade ?? 0) || 0;

/**
 * Tela do balcão e das entregas: a lista dos pedidos de um lado e o pedido aberto do outro.
 *
 * Antes era tudo cartão na tela Pedidos e mexer num item dava volta: ir para a tela de lançamento,
 * achar o item, voltar. Aqui o pedido abre do lado, dá para tirar item, mudar a quantidade e trocar
 * o valor na hora, e a cozinha recebe só o que mudou quando você salva.
 */
function Balcao() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const configImpressora = useConfigImpressora();
  const modoComanda = modoDaComanda(configImpressora);
  const [pedidos, setPedidos] = useState([]);
  const [numeros, setNumeros] = useState({});
  const [agora, setAgora] = useState(Date.now());
  const [busca, setBusca] = useState("");
  const aba = params.get("aba") === "entrega" ? "entrega" : "balcao";
  const abertoId = params.get("pedido") || "";
  // Itens como estão na tela (o pedido só muda no banco quando você salva).
  const [rascunho, setRascunho] = useState(null); // { id, itens: [] }
  const [trocandoValor, setTrocandoValor] = useState(null);
  const [editandoNome, setEditandoNome] = useState(false);
  const [nomeTxt, setNomeTxt] = useState("");
  const [aviso, setAviso] = useState("");
  const [confirmarCancelar, setConfirmarCancelar] = useState(false);
  const [salvando, setSalvando] = useState(false);

  function mostrar(texto) {
    setAviso(texto);
    setTimeout(() => setAviso(""), 3000);
  }

  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), 30000);
    const sairNum = onSnapshot(doc(db, ...L(), "contadores", "pedidos"), (snap) => {
      const d = snap.data() || {};
      setNumeros(d.dia === new Date().toLocaleDateString("sv-SE") ? d.ids || {} : {});
    }, () => {});
    const sair = onSnapshot(query(collection(db, ...L(), "pedidos"), orderBy("salvoEm", "desc")), (snap) => {
      setPedidos(snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => p.tipo !== "mesa"));
    });
    return () => {
      clearInterval(t);
      sairNum();
      sair();
    };
  }, []);

  const lista = useMemo(() => {
    const termo = busca.toLowerCase().trim();
    return pedidos
      .filter((p) => (aba === "entrega" ? p.tipo === "entrega" : p.tipo !== "entrega"))
      .filter((p) => {
        if (!termo) return true;
        const itens = (p.itens || []).map((i) => i.nome).join(" ").toLowerCase();
        return `${p.titulo || ""} ${p.cliente || ""} ${numeros[p.id] || ""} ${p.numero || ""} ${itens}`.toLowerCase().includes(termo);
      })
      .sort((a, b) => passoDe(a.status) - passoDe(b.status) || Date.parse(b.salvoEm || 0) - Date.parse(a.salvoEm || 0));
  }, [pedidos, aba, busca, numeros]);

  const contagem = {
    balcao: pedidos.filter((p) => p.tipo !== "entrega").length,
    entrega: pedidos.filter((p) => p.tipo === "entrega").length,
  };

  const aberto = pedidos.find((p) => p.id === abertoId) || null;

  // Trocou de pedido: o rascunho começa de novo, com os itens que estão no banco.
  useEffect(() => {
    setRascunho(aberto ? { id: aberto.id, itens: (aberto.itens || []).map((i) => ({ ...i, qtd: qtdDe(i) })) } : null);
    setEditandoNome(false);
    setConfirmarCancelar(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abertoId]);

  const itens = rascunho?.id === abertoId ? rascunho.itens : [];
  const totalItens = itens.reduce((t, i) => t + Number(i.preco || 0) * qtdDe(i), 0);
  const taxa = aberto?.tipo === "entrega" ? Number(aberto.taxaEntrega || 0) : 0;
  const total = Math.round((totalItens + taxa) * 100) / 100;
  const mudou = Boolean(aberto) && diferenca(aberto.itens || [], itens).length > 0;

  const nomeDoPedido = (p) => {
    if (!p) return "";
    if (p.tipo === "entrega") return `${p.modo === "retirada" ? "Retirada" : "Entrega"}${p.numero ? ` #${p.numero}` : ""}${p.cliente ? ` · ${p.cliente}` : ""}`;
    if (p.acumulado) return `Balcão · ${Number(p.viagens || 1)} ${Number(p.viagens || 1) === 1 ? "viagem" : "viagens"}`;
    if (p.titulo && !/^(pedido viagem|para viagem|viagem|balc[aã]o)$/i.test(String(p.titulo).trim())) return p.titulo;
    const n = numeros[p.id] || numeros[p.numero];
    return `${n ? `Pedido ${n}` : "Balcão"}${p.cliente ? ` · ${p.cliente}` : ""}`;
  };

  const finalizar = useFinalizarPedido({
    configImpressora,
    numeros,
    tituloPedido: nomeDoPedido,
    aoFinalizar: () => setParams({ aba }),
  });

  const minutos = (p) => {
    const t = Date.parse(p.salvoEm || "");
    return Number.isFinite(t) ? Math.max(0, Math.floor((agora - t) / 60000)) : null;
  };
  const textoTempo = (m) => (m === null ? "" : m < 1 ? "agora" : m < 60 ? `há ${m} min` : `há ${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}`);

  function mexer(item, delta) {
    setRascunho((r) => {
      if (!r) return r;
      const novos = r.itens
        .map((i) => (i.nome === item.nome ? { ...i, qtd: qtdDe(i) + delta } : i))
        .filter((i) => qtdDe(i) > 0);
      return { ...r, itens: novos };
    });
  }

  function tirar(item) {
    setRascunho((r) => (r ? { ...r, itens: r.itens.filter((i) => i.nome !== item.nome) } : r));
  }

  /** Troca o valor da linha: o prato vinha com algo que o cliente não quis, então o item sai e o preço cai. */
  function salvarTrocaDeValor(item, valor, nota) {
    const nova = linhaAjustada(item, valor, nota);
    setRascunho((r) => (r ? { ...r, itens: r.itens.map((i) => (i.nome === item.nome ? { ...nova, qtd: qtdDe(i) } : i)) } : r));
    registrar({
      area: "pedidos",
      acao: "Trocou o valor de um item",
      texto: `${item.nomeBase || item.nome}: de ${moeda(item.preco)} para ${moeda(valor)}${String(nota || "").trim() ? ` (${String(nota).trim()})` : ""}`,
      valor: Number(valor) || 0,
    });
    setTrocandoValor(null);
  }

  /** Comanda só do que mudou (acréscimo e cancelamento), no formato de sempre. */
  async function comandaDaAlteracao(p, entrou, saiu) {
    const cancelar = saiu.map((i) => `${qtdDe(i)}x ${i.nome}`).join(", ");
    const html = gerarComandaHTML({
      numeroPedido: numeros[p.id] || numeros[p.numero] || p.numero || "",
      titulo: `${p.tipo === "entrega" ? "ENTREGA" : "PARA VIAGEM"} · ${entrou.length ? "ACRÉSCIMO" : "CANCELAMENTO"}`,
      cliente: p.cliente || "",
      itens: entrou,
      total: totalDe(entrou),
      observacoes: cancelar ? `CANCELAR: ${cancelar}` : "Acrescentado neste pedido.",
      config: configImpressora,
    });
    return imprimir(html, configImpressora.larguraPapel, { destino: "cozinha" }).catch(() => false);
  }

  async function salvarAlteracao() {
    if (!aberto || !mudou || salvando) return;
    if (!itens.length) return mostrar("O pedido precisa de pelo menos 1 item. Para cancelar tudo, use Cancelar pedido.");
    setSalvando(true);
    const dif = diferenca(aberto.itens || [], itens);
    const entrou = dif.filter((i) => qtdDe(i) > 0);
    const saiu = dif.filter((i) => qtdDe(i) < 0).map((i) => ({ ...i, qtd: -qtdDe(i) }));
    const sub = Math.round(totalItens * 100) / 100;
    try {
      await updateDoc(doc(db, ...L(), "pedidos", aberto.id), {
        itens,
        totalItens: itens.reduce((t, i) => t + qtdDe(i), 0),
        total: Math.round((sub + taxa) * 100) / 100,
        ...(aberto.tipo === "entrega" ? { subtotal: sub } : {}),
        editadoEm: new Date().toISOString(),
        // Fica gravado: quem não imprimir agora ainda consegue mandar a alteração para a cozinha depois.
        ultimaAlteracao: { entrou, saiu, em: new Date().toISOString() },
      });
      registrar({
        area: "pedidos",
        acao: "Alterou o pedido",
        texto: `${nomeDoPedido(aberto)}: ${[...entrou.map((i) => `+ ${textoDoItem(i)}`), ...saiu.map((i) => `− ${textoDoItem(i)}`)].join(", ")}`,
        valor: Math.round((sub + taxa) * 100) / 100,
      });
      if (configImpressora.habilitada && modoComanda === "sozinho") await comandaDaAlteracao(aberto, entrou, saiu);
      mostrar(modoComanda === "sozinho" ? "Alteração salva e mandada para a cozinha." : "Alteração salva. Use “Mandar alteração” para avisar a cozinha.");
    } catch (e) {
      console.error("Erro ao alterar pedido:", e);
      mostrar("Não foi possível salvar. Confira a internet e tente de novo.");
    } finally {
      setSalvando(false);
    }
  }

  async function mandarAlteracao() {
    const alt = aberto?.ultimaAlteracao;
    const entrou = Array.isArray(alt?.entrou) ? alt.entrou : [];
    const saiu = Array.isArray(alt?.saiu) ? alt.saiu : [];
    if (!entrou.length && !saiu.length) return;
    await comandaDaAlteracao(aberto, entrou, saiu);
    registrar({ area: "pedidos", acao: "Mandou a alteração para a cozinha", texto: nomeDoPedido(aberto) });
  }

  async function salvarNome() {
    const nome = nomeTxt.trim().slice(0, 40);
    setEditandoNome(false);
    if (!aberto || aberto.tipo === "entrega") return;
    await updateDoc(doc(db, ...L(), "pedidos", aberto.id), {
      cliente: nome,
      titulo: nome ? `Pedido Viagem - ${nome}` : "Pedido Viagem",
    }).catch(() => mostrar("Não foi possível salvar o nome."));
  }

  async function cancelarPedido() {
    if (!aberto) return;
    setConfirmarCancelar(false);
    registrar({ area: "pedidos", acao: "Cancelou o pedido", texto: `${nomeDoPedido(aberto)}: ${(aberto.itens || []).map(textoDoItem).join(", ")}`, valor: Number(aberto.total || 0) });
    await deleteDoc(doc(db, ...L(), "pedidos", aberto.id)).catch(() => mostrar("Não foi possível cancelar. Confira a internet."));
    setParams({ aba });
  }

  async function alterarStatus(p, novo) {
    try {
      await updateDoc(doc(db, ...L(), "pedidos", p.id), { status: novo });
    } catch {
      // Sem registrar: o Registro não pode dizer que mudou o que não mudou.
      avisarErro("Não foi possível mudar o pedido. Confira a internet e tente de novo.");
      return;
    }
    registrar({ area: "pedidos", acao: "Mudou o status", texto: nomeDoPedido(p), antes: p.status || "", depois: novo });
  }

  const abrirPedido = (id) => setParams({ aba, ...(id ? { pedido: id } : {}) });
  const telaDeLancamento = (p) => `/novo?aba=${p.tipo === "entrega" ? "entrega" : "balcao"}&editar=${encodeURIComponent(p.id)}`;
  const passo = aberto ? passoDe(aberto.status) : 0;
  const temAlteracaoGuardada = Boolean(aberto?.ultimaAlteracao?.entrou?.length || aberto?.ultimaAlteracao?.saiu?.length);

  return (
    <div className="balcao-pagina">
      {finalizar.modal}
      {trocandoValor && (
        <TrocarValor item={trocandoValor} onFechar={() => setTrocandoValor(null)} onConfirmar={(v, nota) => salvarTrocaDeValor(trocandoValor, v, nota)} />
      )}
      {confirmarCancelar && aberto && (
        <div className="modal-overlay" onClick={() => setConfirmarCancelar(false)}>
          <div className="modal-card" role="dialog" aria-label="Cancelar pedido" onClick={(e) => e.stopPropagation()}>
            <div className="modal-icon">🗑️</div>
            <h2>Cancelar {nomeDoPedido(aberto)}?</h2>
            <p className="modal-total-encerrar">O pedido sai da tela e não entra no caixa. Não dá para desfazer.</p>
            <div className="modal-acoes">
              <button type="button" className="modal-btn cancelar" onClick={() => setConfirmarCancelar(false)}>Voltar</button>
              <button type="button" className="modal-btn confirmar" onClick={() => void cancelarPedido()}>Cancelar pedido</button>
            </div>
          </div>
        </div>
      )}
      {aviso && <div className="balcao-aviso-topo">{aviso}</div>}

      <div className="balcao-topo">
        <Link to="/pedidos" className="balcao-voltar">← Voltar</Link>
        <h1>{aba === "entrega" ? "Entregas" : "Balcão"}</h1>
        <div className="balcao-abas" role="tablist">
          {[{ id: "balcao", rotulo: "Balcão" }, { id: "entrega", rotulo: "Entregas" }].map((a) => (
            <button key={a.id} type="button" role="tab" aria-selected={aba === a.id} className={aba === a.id ? "on" : ""} onClick={() => setParams({ aba: a.id })}>
              {a.rotulo} · {contagem[a.id]}
            </button>
          ))}
        </div>
        <Link to={`/novo?aba=${aba}`} className="balcao-novo" data-atalho="F2">+ Novo pedido</Link>
      </div>

      <div className={`balcao-grade${abertoId ? " com-aberto" : ""}`}>
        <section className="balcao-col balcao-lista" aria-label="Pedidos">
          <input className="balcao-busca" type="text" placeholder="Procurar por número ou nome…" value={busca} onChange={(e) => setBusca(e.target.value)} />
          <div className="balcao-lista-rolagem">
            {lista.length === 0 && <p className="balcao-vazio">{busca.trim() ? "Nada com esse nome." : "Nenhum pedido aberto agora."}</p>}
            {lista.map((p) => {
              const st = passoDe(p.status);
              const min = minutos(p);
              const qtd = (p.itens || []).reduce((t, i) => t + qtdDe(i), 0);
              return (
                <button key={p.id} type="button" className={`balcao-card${p.id === abertoId ? " on" : ""}${min !== null && min >= 20 && st < 3 ? " atrasado" : ""}`} onClick={() => abrirPedido(p.id)}>
                  <span className="bc-l1">
                    <b>{nomeDoPedido(p)}</b>
                    <span className="bc-v">R$ {moeda(p.total)}</span>
                  </span>
                  <small>{qtd} {qtd === 1 ? "item" : "itens"}{p.salvoEm ? ` · feito às ${new Date(p.salvoEm).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` : ""}{min !== null ? ` · ${textoTempo(min)}` : ""}</small>
                  <span className={`bc-chip p${st}`}>{st === 0 ? "Novo" : PASSOS[st]}</span>
                </button>
              );
            })}
          </div>
        </section>

        <section className="balcao-col balcao-detalhe" aria-label="Pedido aberto">
          {!aberto ? (
            <div className="balcao-nada">
              <p>Escolha um pedido {window.matchMedia?.("(min-width: 1000px)").matches ? "na lista ao lado" : "na lista"} para ver os itens, mexer no que mudou e finalizar.</p>
            </div>
          ) : (
            <>
              <div className="bd-cab">
                <button type="button" className="bd-fechar" onClick={() => abrirPedido("")} aria-label="Fechar pedido">←</button>
                <h2>{nomeDoPedido(aberto)}</h2>
                <span className={`bc-chip p${passo}`}>{passo === 0 ? "Novo" : PASSOS[passo]}</span>
                <span className="bd-total">
                  <small>Total</small>
                  <b>R$ {moeda(total)}</b>
                </span>
              </div>

              <div className="bd-acoes">
                {PROXIMO[passo] && (
                  <button type="button" className="bd-bt bd-passo" onClick={() => void alterarStatus(aberto, PROXIMO[passo][0])}>{PROXIMO[passo][1]}</button>
                )}
                <button type="button" className="bd-bt" onClick={() => void (aberto.tipo === "entrega" ? imprimirPedidoEntrega(aberto, configImpressora, { conta: false }) : imprimirPedidoBalcao(aberto, configImpressora, { conta: false })).catch(() => {})}>
                  🖨️ Comanda (cozinha)
                </button>
                <button type="button" className="bd-bt" onClick={() => void (aberto.tipo === "entrega" ? imprimirPedidoEntrega(aberto, configImpressora, { conta: true }) : imprimirPedidoBalcao(aberto, configImpressora, { conta: true })).catch(() => {})}>
                  🖨️ Conta (caixa)
                </button>
                {temAlteracaoGuardada && (
                  <button type="button" className="bd-bt" onClick={() => void mandarAlteracao()} title="Manda só o que mudou, sem a cozinha preparar tudo de novo">
                    🖨️ Mandar alteração
                  </button>
                )}
                {aberto.tipo !== "entrega" && !aberto.acumulado && (
                  <button type="button" className="bd-bt" onClick={() => { setNomeTxt(aberto.cliente || ""); setEditandoNome(true); }}>👤 Nome do cliente</button>
                )}
                <button type="button" className="bd-bt bd-apagar" onClick={() => setConfirmarCancelar(true)}>🗑️ Cancelar pedido</button>
                <button type="button" className="bd-bt bd-fin" onClick={() => void finalizar.abrir(aberto)}>Finalizar e receber</button>
              </div>

              {editandoNome && (
                <div className="bd-nome">
                  <input className="input-cliente-mesa" type="text" value={nomeTxt} maxLength={40} placeholder="Nome de quem vai buscar" autoFocus onChange={(e) => setNomeTxt(e.target.value)} />
                  <button type="button" className="bd-bt bd-fin" onClick={() => void salvarNome()}>Salvar nome</button>
                  <button type="button" className="bd-bt" onClick={() => setEditandoNome(false)}>Deixar como está</button>
                </div>
              )}

              {aberto.tipo === "entrega" && (
                <div className="bd-entrega">
                  <p><strong>{aberto.cliente}</strong>{aberto.telefone ? ` · ${aberto.telefone}` : ""}</p>
                  {aberto.modo === "entrega" && <p>{aberto.endereco}{aberto.referencia ? ` (ref.: ${aberto.referencia})` : ""}</p>}
                  <p>{aberto.pago === true ? "Já pago online" : `Paga na ${aberto.modo === "entrega" ? "entrega" : "retirada"}`}: <strong>{aberto.pagamento}</strong>{aberto.troco ? ` · troco para R$ ${moeda(aberto.troco)}` : ""}</p>
                  {aberto.obs && <p>Obs.: {aberto.obs}</p>}
                </div>
              )}

              <div className="bd-corpo">
                <p className="bd-rot">Itens do pedido</p>
                {aberto.pagamentoOnline ? (
                  <p className="bd-travado">Pedido pago online pelo cliente: os itens não podem ser mudados aqui.</p>
                ) : null}
                {itens.map((item) => {
                  const partes = partesDoItem(item);
                  const travado = Boolean(aberto.pagamentoOnline);
                  return (
                    <div className="bd-item" key={item.nome}>
                      <span className="bd-txt">
                        <b>{partes.nome}</b>
                        {partes.detalhes.map((d, k) => <span key={k}>{d}</span>)}
                        {!travado && (
                          <span className="bd-links">
                            {item.montagem && <Link to={telaDeLancamento(aberto)}>✏️ Editar</Link>}
                            <button type="button" onClick={() => setTrocandoValor(item)}>💲 Trocar valor</button>
                            <button type="button" className="bd-rem" onClick={() => tirar(item)}>Tirar</button>
                          </span>
                        )}
                      </span>
                      {travado ? (
                        <span className="bd-qtd-fixa">{qtdDe(item)}x</span>
                      ) : (
                        <span className="bd-qtd">
                          <button type="button" onClick={() => mexer(item, -1)} aria-label="Menos um">−</button>
                          <span>{qtdDe(item)}</span>
                          <button type="button" onClick={() => mexer(item, 1)} aria-label="Mais um">+</button>
                        </span>
                      )}
                      <span className="bd-val">R$ {moeda(Number(item.preco || 0) * qtdDe(item))}</span>
                    </div>
                  );
                })}
                {taxa > 0 && (
                  <div className="bd-item bd-item-taxa">
                    <span className="bd-txt"><b>Taxa de entrega</b></span>
                    <span className="bd-val">R$ {moeda(taxa)}</span>
                  </div>
                )}
                {!aberto.pagamentoOnline && (
                  <button type="button" className="bd-add" onClick={() => navigate(telaDeLancamento(aberto))}>+ Adicionar item a este pedido</button>
                )}
              </div>

              <div className="bd-rodape">
                {mudou ? (
                  <span className="bd-mexeu">Você mexeu nos itens — salve para valer.</span>
                ) : (
                  <span className="bd-ok">Nada mudou neste pedido.</span>
                )}
                {mudou && (
                  <button type="button" className="bd-desfazer" onClick={() => setRascunho({ id: aberto.id, itens: (aberto.itens || []).map((i) => ({ ...i, qtd: qtdDe(i) })) })}>
                    Desfazer
                  </button>
                )}
                <button type="button" className="bd-salvar" disabled={!mudou || salvando} onClick={() => void salvarAlteracao()}>
                  {salvando ? "Salvando…" : "Salvar alterações"}
                </button>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

export default Balcao;
