import { L, MULTI } from "../../loja";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  collection,
  onSnapshot,
  query,
  orderBy,
  limit,
  doc,
  getDocs,
  serverTimestamp,
  where,
  writeBatch,
} from "../../firestore";
import { db } from "../../firebase";
import "../../styles/Garcom/Pedidos.css";
import "../../styles/Garcom/Historico.css";
import AbasTipo from "../../components/AbasTipo";
import { textoQuemAtendeu } from "../../utils/quemAtendeu";
import { TIPOS_VENDA, contarPorTipo, moeda, qtdItem, resumir, tipoVenda } from "../../utils/tipoVenda";
import { partesDoItem } from "../../utils/montagem";
import { useRecurso } from "../../recursos";
import { pedidoDeVolta, podeReabrir } from "../../utils/reabrir";
import { estornarInsumos } from "../../utils/insumos";
import { registrar } from "../../utils/registro";
import { avisar, avisarErro } from "../../utils/aviso";
import { EmitirNota, abrirArquivoNota, useNotasDasVendas } from "../../components/NotaFiscal";

// semValores: funcionário da loja com "Equipe não vê valores": vê as mesas fechadas hoje (para restaurar) com o
// valor de cada mesa (para achar a mesa sem nome), mas sem o total do dia nem o preço de cada item.
function HistoricoMesas({ emRelatorio = false, semValores = false }) {
  const atendenteLigado = useRecurso("atendente-mesa");
  const [historico, setHistorico] = useState([]);
  const [mensagem, setMensagem] = useState("");
  const [reabrindo, setReabrindo] = useState("");
  const [confirmar, setConfirmar] = useState(null);
  const [tipo, setTipo] = useState("mesa");
  // Nota fiscal (só nas lojas que pediram): botão "Emitir nota" em cada pedido finalizado.
  const notaLigada = useRecurso("nota-fiscal") && MULTI && !semValores && !emRelatorio;
  const notasPorVenda = useNotasDasVendas(notaLigada);
  const [notaDe, setNotaDe] = useState(null);

  function formatarData(data) {
    if (!data) return "";

    return new Date(data).toLocaleString("pt-BR");
  }

  function mostrarMensagem(texto) {
    setMensagem(texto);

    setTimeout(() => {
      setMensagem("");
    }, 2500);
  }

  useEffect(() => {
    // Sem limite, esta tela lia o histórico INTEIRO a cada abertura, e ele cresce para sempre:
    // numa loja com um ano de uso são milhares de leituras por abertura, em cada aparelho. Foi o que
    // estourou a cota diária do banco e derrubou o WhatsApp, o cardápio e o painel das lojas.
    // As últimas 300 vendas cobrem o que esta tela serve para: conferir o que foi fechado agora.
    const historicoRef = query(
      collection(db, ...L(), "historicoMesas"),
      orderBy("finalizadoEm", "desc"),
      limit(300)
    );

    const cancelar = onSnapshot(historicoRef, (snapshot) => {
      const lista = snapshot.docs.map((documento) => ({
        id: documento.id,
        ...documento.data(),
      }));

      setHistorico(lista);
    });

    return () => cancelar();
  }, []);

  /**
   * Devolve um pedido finalizado para a lista, desfazendo a finalização inteira: a venda sai do
   * caixa do dia, o histórico some e os ingredientes voltam. Tudo que mexe em dinheiro vai em um
   * lote só: ou as três coisas acontecem, ou nenhuma. Senão o dia fecharia contando duas vezes.
   */
  async function restaurarMesa(venda) {
    if (reabrindo) return;
    if (!podeReabrir(venda)) {
      avisarErro("Só dá para reabrir pedido de hoje. O caixa dos dias anteriores já foi fechado.");
      return;
    }
    setReabrindo(venda.id);
    try {
      // A venda no caixa do dia é a cópia desta, gravada no mesmo instante: acha pelo horário.
      const noCaixa = venda.finalizadoEm
        ? await getDocs(query(collection(db, ...L(), "vendasDia"), where("finalizadoEm", "==", venda.finalizadoEm)))
        : { docs: [] };
      const lote = writeBatch(db);
      lote.set(doc(collection(db, ...L(), "pedidos")), { ...pedidoDeVolta(venda), criadoEm: serverTimestamp() });
      noCaixa.docs.forEach((d) => lote.delete(d.ref));
      lote.delete(doc(db, ...L(), "historicoMesas", venda.id));
      await lote.commit();
      // Fora do lote: a devolução do estoque tem lote próprio, e errar nela não desfaz o resto.
      await estornarInsumos(venda.itens || [], (venda.origem || "") === "mesa");
      registrar({
        area: "dinheiro",
        acao: "Reabriu pedido",
        ...(venda.mesa ? { mesa: venda.mesa } : {}),
        texto: `${venda.titulo || "Pedido"}: R$ ${moeda(venda.total || 0)} voltou para a lista`,
        valor: venda.total || 0,
        detalhes: [
          `Saiu do caixa de hoje: ${noCaixa.docs.length ? `R$ ${moeda(venda.total || 0)}` : "a venda não estava no caixa"}`,
          "Os ingredientes voltaram para o estoque",
        ],
      });
      avisar(venda.origem === "mesa" ? "✓ Mesa restaurada" : "✓ Pedido reaberto");
      setReabrindo("");
    } catch {
      setReabrindo("");
      avisarErro("Não foi possível reabrir o pedido. Confira a internet e tente de novo.");
    }
  }

  const lista = historico.filter((v) => tipoVenda(v) === tipo);
  const resumo = resumir(lista);
  const nomeTipo = TIPOS_VENDA.find((t) => t.id === tipo).nome;

  return (
    <div className={emRelatorio ? "container rel-parte" : "container"}>
      {mensagem && <div className="toast">{mensagem}</div>}

      {!emRelatorio && !semValores && (
        <>
          <Link to="/config" className="voltar">
            ← Voltar
          </Link>

          <div className="pedidos-header">
            <div>
              <span>Pedidos finalizados</span>
              <h1>Histórico de pedidos</h1>
              <p>Mesas, balcão e entregas separados. Tudo junto só no Relatório Gerencial.</p>
            </div>
          </div>
        </>
      )}

      <AbasTipo tipo={tipo} onTroca={setTipo} contagem={contarPorTipo(historico)} />

      {!semValores && (
      <div className="hist-resumo">
        <div><span>Pedidos</span><strong>{resumo.pedidos}</strong></div>
        <div><span>Itens</span><strong>{resumo.itens}</strong></div>
        <div><span>Total</span><strong>R$ {moeda(resumo.total)}</strong></div>
      </div>
      )}

      {lista.length === 0 ? (
        <div className="card-principal">
          <h2>Nenhum pedido de {nomeTipo.toLowerCase()}</h2>
          <p>Os pedidos finalizados de hoje aparecem aqui até o fechamento do dia.</p>
        </div>
      ) : (
        <div className="lista-pedidos">
          {lista.map((mesa) => (
            <div key={mesa.id} className="pedido-card">
              <div className="hist-topo">
                <div>
                  <span className="pedido-tipo">
                    {tipo === "mesa" ? `Mesa ${mesa.mesa}` : tipo === "entrega" ? (mesa.modo === "retirada" ? "🏪 Retirada" : "🛵 Entrega") : "🛍️ Balcão"}
                  </span>
                  <h3>{tipo === "mesa" && mesa.cliente && !String(mesa.titulo || "").includes(mesa.cliente) ? `${mesa.titulo} · ${mesa.cliente}` : mesa.titulo}</h3>
                  <small>
                    {tipo === "mesa" && mesa.abertaEm
                      ? `${new Date(mesa.abertaEm).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })} às ${new Date(mesa.fechadaEm || mesa.finalizadoEm).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })} · ${Number(mesa.pedidosNaMesa || 1)} ${Number(mesa.pedidosNaMesa || 1) === 1 ? "pedido" : "pedidos"}`
                      : formatarData(mesa.finalizadoEm)}
                  </small>
                  {/* Quem atendeu: vem da própria venda (atendentes), gravado ao encerrar a mesa. */}
                  {atendenteLigado && textoQuemAtendeu(mesa) && <small className="hist-atende">{textoQuemAtendeu(mesa)}</small>}
                </div>
                {/* O valor de cada mesa aparece também para a equipe: é como acham a mesa sem nome para restaurar. */}
                <strong>R$ {moeda(mesa.total)}</strong>
              </div>

              <div className="hist-itens">
                {(mesa.itens || []).map((item, i) => (
                  <div key={`${item.nome}-${i}`} className="hist-linha">
                    <span className="hist-qtd">{qtdItem(item)}x</span>
                    <span className="hist-nome"><span className="item-partes"><span className="item-nome">{partesDoItem(item).nome}</span>{partesDoItem(item).detalhes.map((d, k) => <span key={k} className="item-det">{d}</span>)}</span></span>
                    {!semValores && <span className="hist-valor">R$ {moeda(Number(item.preco || 0) * qtdItem(item))}</span>}
                  </div>
                ))}
                {!semValores && Number(mesa.taxaEntrega || 0) > 0 && (
                  <div className="hist-linha">
                    <span className="hist-qtd"></span>
                    <span className="hist-nome">Taxa de entrega</span>
                    <span className="hist-valor">R$ {moeda(mesa.taxaEntrega)}</span>
                  </div>
                )}
              </div>

              {!semValores && (
              <div className="hist-linha hist-rodape">
                <span className="hist-qtd">{mesa.totalItens || 0}</span>
                <span className="hist-nome">{mesa.formaPagamento ? `itens · ${mesa.formaPagamento}` : "itens"}</span>
                <span className="hist-valor">R$ {moeda(mesa.total)}</span>
              </div>
              )}

              {notaLigada &&
                (notasPorVenda[mesa.id] ? (
                  <button type="button" className="hist-nota feita" onClick={() => notasPorVenda[mesa.id].status === "issued" ? abrirArquivoNota(notasPorVenda[mesa.id].id).catch((e) => mostrarMensagem(e.message)) : setNotaDe(mesa)}>
                    {notasPorVenda[mesa.id].status === "issued"
                      ? `🧾 ${notasPorVenda[mesa.id].modelo === 55 ? "NF-e" : "NFC-e"} nº ${notasPorVenda[mesa.id].numero} · abrir PDF`
                      : "🧾 Nota sendo enviada…"}
                  </button>
                ) : (
                  <button type="button" className="hist-nota" onClick={() => setNotaDe(mesa)}>
                    🧾 Emitir nota
                  </button>
                ))}

              {!emRelatorio && podeReabrir(mesa) && (
                <button
                  type="button"
                  className="btn-verde hist-reabrir"
                  disabled={reabrindo === mesa.id}
                  onClick={() => setConfirmar(mesa)}
                >
                  {reabrindo === mesa.id ? "Reabrindo…" : tipo === "mesa" ? "Restaurar mesa" : "Reabrir pedido"}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      {confirmar && (
        <div className="modal-overlay" onClick={() => setConfirmar(null)}>
          <div className="modal-card" role="dialog" aria-label="Reabrir pedido" onClick={(e) => e.stopPropagation()}>
            <div className="modal-icon">{confirmar.origem === "mesa" ? "🍽️" : confirmar.origem === "entrega" ? "🛵" : "🛍️"}</div>
            <h2>Reabrir {confirmar.titulo || "o pedido"}?</h2>
            <p className="modal-total-encerrar">Total: <strong>R$ {moeda(confirmar.total || 0)}</strong></p>
            <div className="reab-lista">
              O pedido <b>volta para a lista</b>, para você mexer nele<br />
              A venda <b>sai do caixa de hoje</b><br />
              Os ingredientes <b>voltam para o estoque</b><br />
              Fica no Registro quem reabriu
            </div>
            <p className="reab-aviso">O cliente já recebeu: reabrir acerta o sistema, não a comida.</p>
            <div className="modal-botoes">
              <button type="button" className="btn-cinza" onClick={() => setConfirmar(null)}>Agora não</button>
              <button type="button" className="btn-verde" onClick={() => { const v = confirmar; setConfirmar(null); restaurarMesa(v); }}>Reabrir</button>
            </div>
          </div>
        </div>
      )}
      {notaDe && <EmitirNota venda={notaDe} onFechar={() => setNotaDe(null)} />}
    </div>
  );
}

export default HistoricoMesas;