import { L, MULTI } from "../../loja";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  collection,
  onSnapshot,
  query,
  orderBy,
  limit,
  addDoc,
  deleteDoc,
  doc,
  serverTimestamp,
} from "../../firestore";
import { db } from "../../firebase";
import "../../styles/Garcom/Pedidos.css";
import "../../styles/Garcom/Historico.css";
import AbasTipo from "../../components/AbasTipo";
import { textoQuemAtendeu } from "../../utils/quemAtendeu";
import { TIPOS_VENDA, contarPorTipo, moeda, qtdItem, resumir, tipoVenda } from "../../utils/tipoVenda";
import { partesDoItem } from "../../utils/montagem";
import { useRecurso } from "../../recursos";
import { EmitirNota, abrirArquivoNota, useNotasDasVendas } from "../../components/NotaFiscal";

// semValores: funcionário da loja com "Equipe não vê valores": vê as mesas fechadas hoje (para restaurar) com o
// valor de cada mesa (para achar a mesa sem nome), mas sem o total do dia nem o preço de cada item.
function HistoricoMesas({ emRelatorio = false, semValores = false }) {
  const atendenteLigado = useRecurso("atendente-mesa");
  const [historico, setHistorico] = useState([]);
  const [mensagem, setMensagem] = useState("");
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

  async function restaurarMesa(mesa) {
    try {
      await addDoc(collection(db, ...L(), "pedidos"), {
        tipo: mesa.origem || "mesa",
        mesa: mesa.mesa || null,
        titulo: mesa.titulo || `Mesa ${mesa.mesa}`,
        itens: mesa.itens || [],
        total: mesa.total || 0,
        totalItens: mesa.totalItens || 0,
        status: "aberto",
        salvoEm: new Date().toISOString(),
        restauradoEm: new Date().toISOString(),
        criadoEm: serverTimestamp(),
      });

      await deleteDoc(doc(db, ...L(), "historicoMesas", mesa.id));

      mostrarMensagem("Mesa restaurada com sucesso!");
    } catch (erro) {
      console.error("Erro ao restaurar mesa:", erro);
      mostrarMensagem("Erro ao restaurar mesa.");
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

              {tipo === "mesa" && (
                <button
                  className="btn-verde"
                  style={{
                    width: "100%",
                    marginTop: "12px",
                  }}
                  onClick={() => restaurarMesa(mesa)}
                >
                  Restaurar mesa
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      {notaDe && <EmitirNota venda={notaDe} onFechar={() => setNotaDe(null)} />}
    </div>
  );
}

export default HistoricoMesas;