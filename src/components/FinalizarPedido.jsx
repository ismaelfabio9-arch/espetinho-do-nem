import { useState } from "react";
import { L } from "../loja";
import { addDoc, collection, deleteDoc, doc, serverTimestamp, setDoc } from "../firestore";
import { db } from "../firebase";
import { liquidar } from "../utils/itensMesa";
import { registrar } from "../utils/registro";
import { avisarErro } from "../utils/aviso";
import { textoDoItem } from "../utils/montagem";
import { baixarInsumos } from "../utils/insumos";
import { AVISO_PARCIAL, temPagamentoParcial } from "../utils/contaMesa";
import { gerarComprovanteHTML, imprimir } from "../utils/print";
import FormasPagamento, { FORMAS, resolverPartes } from "./FormasPagamento";
import { meuNome } from "../utils/quemSou";
import { quemFez } from "../utils/registro";

const moeda = (valor) => Number(valor).toFixed(2).replace(".", ",");

/**
 * Finalizar e receber um pedido (mesa, balcão ou entrega): pergunta se quer comprovante, depois a
 * forma de pagamento, imprime e lança a venda no caixa.
 *
 * Mora aqui porque duas telas usam o mesmo caminho (Pedidos e Balcão) e dinheiro não pode ter duas
 * versões: o que mudar aqui vale para as duas.
 *
 * Uso: const { abrir, modal } = useFinalizarPedido({ ... }); põe {modal} na tela e chama abrir(pedido).
 */
export default function useFinalizarPedido({ configImpressora, nomesMesas = {}, numeros = {}, tituloPedido, inteiro, aoFinalizar }) {
  const [pagarPedido, setPagarPedido] = useState(null);
  const [partesPagar, setPartesPagar] = useState({});
  const [etapaPagar, setEtapaPagar] = useState("opcoes");
  const [comprovantePagar, setComprovantePagar] = useState(true);
  // Balcão e entrega: nome de quem está pegando o pedido (pergunta antes do comprovante).
  const [quemPega, setQuemPega] = useState("");

  async function abrir(pedidoClicado) {
    const pedido = inteiro ? inteiro(pedidoClicado) : pedidoClicado;
    if (pedido.tipo === "mesa" && (await temPagamentoParcial(pedido.mesa))) {
      window.alert(AVISO_PARCIAL(pedido.mesa));
      return;
    }
    // Sempre pergunta como foi pago. Pedido de entrega já vem com a forma que o cliente escolheu marcada
    // (se pagou de outro jeito na hora, é só trocar).
    const escolhida = FORMAS.find((f) => f.toLowerCase() === String(pedido.pagamento || "").toLowerCase());
    setPartesPagar(escolhida ? { [escolhida]: Number(pedido.total || 0).toFixed(2).replace(".", ",") } : {});
    setEtapaPagar("opcoes");
    setComprovantePagar(true);
    setQuemPega(pedido.tipo === "mesa" ? "" : String(pedido.cliente || "").trim());
    setPagarPedido(pedido);
  }

  /** Comprovante de consumo do cliente (impressora do salão), como no encerrar mesa. */
  async function imprimirComprovante(pedido, lista, troco) {
    if (!configImpressora.habilitada) return;
    const itens = liquidar(pedido.itens || []);
    if (!itens.length) return;
    const total = Number(pedido.total || 0);
    const somaItens = itens.reduce((t, i) => t + Number(i.preco || 0) * Number(i.qtd || i.quantidade || 0), 0);
    const taxa = Math.round((total - somaItens) * 100) / 100;
    const linhas = pedido.tipo === "entrega" && taxa > 0 ? [...itens, { nome: "Taxa de entrega", qtd: 1, preco: taxa }] : itens;
    const n = numeros[pedido.id] || numeros[pedido.numero];
    const titulo =
      pedido.tipo === "mesa"
        ? `MESA ${pedido.mesa}`
        : pedido.tipo === "entrega"
          ? `${pedido.modo === "retirada" ? "RETIRADA" : "ENTREGA"}${pedido.numero ? ` #${pedido.numero}` : ""}`
          : `BALCÃO${n ? ` · PEDIDO ${n}` : ""}`;
    const cliente = pedido.tipo === "mesa" ? nomesMesas[String(pedido.mesa)] || "" : pedido.retiradoPor || pedido.cliente || "";
    const forma = (lista || []).map((x) => (lista.length > 1 ? `${x.forma} R$ ${moeda(x.valor)}` : x.forma)).join(" + ");
    const html = gerarComprovanteHTML({
      titulo,
      cliente,
      itens: linhas,
      total: Math.max(total, somaItens),
      formaPagamento: forma + (troco > 0 ? ` · Troco R$ ${moeda(troco)}` : ""),
      config: configImpressora,
    });
    await imprimir(html, configImpressora.larguraPapel, { destino: "salao" }).catch(() => {});
  }

  async function removerPedido(pedido, pagamento) {
    try {
      const lista = Array.isArray(pagamento) ? pagamento : null;
      const forma = lista ? (lista.length === 1 ? lista[0].forma : "Dividido") : pagamento;
      const clienteMesa = pedido.tipo === "mesa" ? nomesMesas[String(pedido.mesa)] || "" : "";

      const vendaFinalizada = {
        origem: pedido.tipo || "viagem",
        ...(pedido.tipo === "entrega" ? { modo: pedido.modo || "entrega", taxaEntrega: pedido.taxaEntrega || 0 } : {}),
        formaPagamento: forma || pedido.pagamento || "",
        ...(lista && lista.length > 1 ? { pagamentos: lista } : {}),
        mesa: pedido.mesa || null,
        cliente: clienteMesa || pedido.cliente || pedido.retiradoPor || "",
        ...(pedido.retiradoPor ? { retiradoPor: pedido.retiradoPor } : {}),
        titulo: tituloPedido(pedido),
        itens: pedido.itens || [],
        total: pedido.total || 0,
        totalItens: pedido.totalItens || 0,
        // Guardado para o pedido poder ser reaberto sem a pessoa digitar tudo de novo.
        ...(pedido.numero ? { numero: pedido.numero } : {}),
        ...(pedido.subtotal ? { subtotal: pedido.subtotal } : {}),
        ...(pedido.telefone ? { telefone: pedido.telefone } : {}),
        ...(pedido.endereco ? { endereco: pedido.endereco } : {}),
        ...(pedido.referencia ? { referencia: pedido.referencia } : {}),
        ...(pedido.obs ? { obs: pedido.obs } : {}),
        ...(pedido.troco ? { troco: pedido.troco } : {}),
        ...(pedido.por ? { por: pedido.por } : {}),
        ...(pedido.acumulado ? { acumulado: true, viagens: Number(pedido.viagens || 1), lancamentos: Array.isArray(pedido.lancamentos) ? pedido.lancamentos : [] } : {}),
        ...(pedido.pagamentoOnline && pedido.paggpixId
          ? { pagamentoOnline: true, pago: pedido.pago === true, paggpixId: pedido.paggpixId, ...(pedido.cobradoPix ? { cobradoPix: pedido.cobradoPix } : {}) }
          : {}),
        ...(pedido.tipo === "mesa"
          ? { sessaoMesa: `${pedido.mesa}-${Date.now()}`, abertaEm: pedido.salvoEm || new Date().toISOString(), fechadaEm: new Date().toISOString(), pedidosNaMesa: Number(pedido.lancamentos || 1) }
          : {}),
        // Quem atendeu e quem fechou, para o relatório por funcionário. O pedido já guarda quem
        // lançou; aqui entra quem recebeu o dinheiro, que pode ser outra pessoa.
        ...(pedido.porNome ? { atendentes: [String(pedido.porNome)] } : {}),
        ...(pedido.conta ? { atendentesAparelhos: [String(pedido.conta)] } : {}),
        fechadaPor: quemFez(),
        ...(meuNome() ? { fechadaPorNome: meuNome() } : {}),
        finalizadoEm: new Date().toISOString(),
        criadoEm: serverTimestamp(),
      };

      await addDoc(collection(db, ...L(), "vendasDia"), vendaFinalizada);
      registrar({
        area: "dinheiro",
        acao: "Finalizou pedido",
        ...(pedido.mesa ? { mesa: pedido.mesa } : {}),
        texto: `${tituloPedido(pedido)}: R$ ${moeda(pedido.total || 0)} · ${lista ? lista.map((x) => `${x.forma} R$ ${moeda(x.valor)}`).join(" + ") : forma || pedido.pagamento || "sem forma"}`,
        valor: pedido.total || 0,
        detalhes: (pedido.itens || []).map(textoDoItem),
      });

      await addDoc(collection(db, ...L(), "historicoMesas"), {
        ...vendaFinalizada,
        pedidoOriginalId: pedido.id,
        status: "finalizada",
      });

      for (const idPedido of pedido.ids || [pedido.id]) await deleteDoc(doc(db, ...L(), "pedidos", idPedido));
      // Matéria-prima: desconta o que a ficha técnica de cada produto usa.
      // Comeu no local? Só a mesa. Balcão e entrega contam o copo, a sacola e a marmita.
      baixarInsumos(pedido.itens || [], "venda", pedido.tipo === "mesa");

      // Mesa finalizada volta a ficar livre: limpa o nome do cliente.
      if (pedido.tipo === "mesa" && pedido.mesa) {
        await setDoc(doc(db, ...L(), "mesas", String(pedido.mesa)), { numero: Number(pedido.mesa), cliente: "" }, { merge: true });
      }
      aoFinalizar?.(pedido);
    } catch {
      avisarErro("Não foi possível remover o pedido. Confira a internet e tente de novo.");
    }
  }

  const fecharPagar = () => setPagarPedido(null);
  // Balcão acumulado junta várias viagens: não há uma pessoa só pegando.
  const perguntaQuemPega = !!pagarPedido && pagarPedido.tipo !== "mesa" && !pagarPedido.acumulado;
  const faltaQuemPega = perguntaQuemPega && !quemPega.trim();
  function irParaPagamento() {
    if (faltaQuemPega) return;
    if (perguntaQuemPega) setPagarPedido({ ...pagarPedido, retiradoPor: quemPega.trim().slice(0, 40) });
    setEtapaPagar("pagamento");
  }

  const modal = pagarPedido && (etapaPagar === "opcoes" ? (
    <div className="modal-overlay" onClick={fecharPagar}>
      <div className="modal-card" role="dialog" aria-label="Finalizar pedido" onClick={(e) => e.stopPropagation()}>
        <div className="modal-icon">{pagarPedido.tipo === "mesa" ? "🍽️" : pagarPedido.tipo === "entrega" ? "🛵" : "🛍️"}</div>
        <h2>Finalizar {tituloPedido(pagarPedido)}?</h2>
        <p className="modal-total-encerrar">
          Total: <strong>R$ {moeda(pagarPedido.total)}</strong>
        </p>
        {pagarPedido.pagamento && (
          <p className="modal-total-encerrar">
            Cliente escolheu: <strong>{pagarPedido.pagamento}</strong>
            {pagarPedido.troco ? ` (troco para R$ ${moeda(pagarPedido.troco)})` : ""}
          </p>
        )}
        {perguntaQuemPega && (
          <label className="pagar-quem">
            Nome de quem está pegando
            <input
              className="input-cliente-mesa"
              type="text"
              value={quemPega}
              onChange={(e) => setQuemPega(e.target.value)}
              placeholder="Ex.: Maria"
              maxLength={40}
              autoFocus
            />
          </label>
        )}
        <div className="modal-acoes coluna">
          <button type="button" className="modal-btn confirmar" disabled={faltaQuemPega} onClick={() => { setComprovantePagar(true); irParaPagamento(); }}>
            🖨️ Emitir comprovante
          </button>
          <button type="button" className="modal-btn secundario" disabled={faltaQuemPega} onClick={() => { setComprovantePagar(false); irParaPagamento(); }}>
            Finalizar sem comprovante
          </button>
          <button type="button" className="modal-btn cancelar" onClick={fecharPagar}>
            Cancelar
          </button>
        </div>
      </div>
    </div>
  ) : (
    <div className="modal-overlay" onClick={fecharPagar}>
      <div className="modal-card pagar-card" role="dialog" aria-label="Forma de pagamento" onClick={(e) => e.stopPropagation()}>
        <div className="modal-icon">💳</div>
        <h2>Forma de pagamento</h2>
        <p className="modal-total-encerrar">
          {tituloPedido(pagarPedido)} · Total: <strong>R$ {moeda(pagarPedido.total)}</strong>
        </p>
        <FormasPagamento valor={Number(pagarPedido.total || 0)} partes={partesPagar} onChange={setPartesPagar} />
        <div className="modal-acoes">
          <button type="button" className="modal-btn cancelar" onClick={() => setEtapaPagar("opcoes")}>
            Voltar
          </button>
          <button
            type="button"
            className="modal-btn confirmar"
            onClick={() => {
              const r = resolverPartes(Number(pagarPedido.total || 0), partesPagar, null);
              if (!r.ok) return window.alert(r.erro);
              const p = pagarPedido;
              const lista = r.lista.map(({ forma, valor }) => ({ forma, valor }));
              setPagarPedido(null);
              void (async () => {
                if (comprovantePagar) await imprimirComprovante(p, lista, r.troco || 0);
                await removerPedido(p, lista);
              })();
            }}
          >
            {comprovantePagar ? "Imprimir e finalizar" : "Confirmar e finalizar"}
          </button>
        </div>
      </div>
    </div>
  ));

  return { abrir, modal };
}
