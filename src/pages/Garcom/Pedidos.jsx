import { chaveDoItem, liquidar } from "../../utils/itensMesa";
import { L } from "../../loja";
import { mesasApi } from "../../tenant";
import { partesDoItem } from "../../utils/montagem";
import { useEffect, useState } from "react";

import { Link } from "react-router-dom";
import {
  collection,
  onSnapshot,
  doc,
  updateDoc,
  deleteDoc,
  addDoc,
  serverTimestamp,
  query,
  orderBy,
  setDoc,
} from "../../firestore";
import { registrar } from "../../utils/registro";
import { textoDoItem } from "../../utils/montagem";
import { db } from "../../firebase";
import "../../styles/Garcom/Pedidos.css";
import { useConfigImpressora } from "../../hooks/useConfigImpressora";
import { gerarComandaHTML, gerarComprovanteHTML, imprimir, imprimirPedidoBalcao, imprimirPedidoEntrega } from "../../utils/print";
import { baixarInsumos } from "../../utils/insumos";
import { AVISO_PARCIAL, temPagamentoParcial } from "../../utils/contaMesa";
import useNomeLoja from "../../hooks/useNomeLoja";
import { mostrarFone, numeroWhats, propsWhatsEquipe, textoMotoboy, useAppWhats, useMotoboy } from "../../utils/contato";
import FormasPagamento, { FORMAS, resolverPartes } from "../../components/FormasPagamento";
import "../../components/QuerMais.css";
import { useEntrega } from "../../utils/entrega";

// Painel: separa os pedidos em Mesas, Balcão (viagem) e Entregas. No computador, uma coluna para cada.
const GRUPOS = [
  { id: "mesa", rotulo: "Mesas" },
  { id: "balcao", rotulo: "Balcão" },
  { id: "entrega", rotulo: "Entregas" },
];
const grupoDe = (p) => (p.tipo === "mesa" ? "mesa" : p.tipo === "entrega" ? "entrega" : "balcao");
const largo = () => typeof window !== "undefined" && window.matchMedia?.("(min-width: 1000px)").matches;

/**
 * Uma mesa = um cartão. Cada "Salvar pedido" e cada mudança na comanda é um lançamento separado no banco
 * (não se perde nada sem internet), mas na tela de Pedidos a mesa aparece uma vez só, com o que ela tem
 * (os + e − já descontados). O passo do cartão é o do lançamento mais atrasado: acrescentou depois que a
 * cozinha começou, o cartão volta para "Novo" e os itens novos aparecem marcados.
 */
const PASSOS_MESA = ["aberto", "Em preparo", "Pronto", "Entregue"];
const passoMesa = (st) => (st === "aberta" || !st ? 0 : Math.max(0, PASSOS_MESA.indexOf(st)));
function agruparMesas(lista) {
  const qtd = (i) => Number(i.qtd ?? i.quantidade ?? 0) || 0;
  const hora = (p) => Date.parse(p.salvoEm || "") || 0;
  const porMesa = new Map();
  const saida = [];
  for (const p of lista) {
    if (p.tipo !== "mesa") {
      saida.push(p);
      continue;
    }
    const k = String(p.mesa);
    if (!porMesa.has(k)) {
      porMesa.set(k, []);
      saida.push({ __mesa: k });
    }
    porMesa.get(k).push(p);
  }
  return saida
    .map((p) => {
      if (!p.__mesa) return p;
      const docs = porMesa.get(p.__mesa).slice().sort((a, b) => hora(a) - hora(b));
      const itens = liquidar(docs.flatMap((d) => d.itens || []));
      if (!itens.length) return null;
      const menor = Math.min(...docs.map((d) => passoMesa(d.status)));
      const misto = docs.some((d) => passoMesa(d.status) > menor);
      // Itens que entraram depois que a cozinha começou (lançamentos ainda no passo do cartão).
      const novos = misto ? new Map(liquidar(docs.filter((d) => passoMesa(d.status) === menor).flatMap((d) => d.itens || [])).map((i) => [chaveDoItem(i), qtd(i)])) : null;
      const ultimo = docs[docs.length - 1];
      return {
        ...ultimo,
        id: docs[0].id,
        ids: docs.map((d) => d.id),
        ajuste: false,
        status: PASSOS_MESA[menor],
        itens: novos ? itens.map((i) => (novos.has(chaveDoItem(i)) ? { ...i, acrescentado: Math.min(novos.get(chaveDoItem(i)), qtd(i)) } : i)) : itens,
        total: Math.round(itens.reduce((t, i) => t + Number(i.preco || 0) * qtd(i), 0) * 100) / 100,
        totalItens: itens.reduce((t, i) => t + qtd(i), 0),
        salvoEm: docs.map((d) => d.salvoEm).filter(Boolean).sort()[0] || ultimo.salvoEm,
        lancamentos: docs.length,
      };
    })
    .filter(Boolean);
}

function Pedidos() {
  const configImpressora = useConfigImpressora();
  const nomeLoja = useNomeLoja();
  const motoboy = useMotoboy();
  const appWhats = useAppWhats();
  const temIfood = useEntrega().ifood === true;
  // iFood Entrega: pedido em que o botão está trabalhando e a mensagem de erro de cada pedido.
  const [ifoodOcupado, setIfoodOcupado] = useState("");
  const [ifoodMsg, setIfoodMsg] = useState({});
  // Cancelar o entregador: a loja escolhe um dos motivos que o iFood aceita agora.
  const [cancelarIfood, setCancelarIfood] = useState(null); // { pedido, motivos, codigo }
  const ACAO_IFOOD = { chamar: "Chamou entregador iFood", cancelar: "Cancelou entregador iFood", endereco: "Respondeu mudança de endereço iFood" };
  async function ifoodOp(pedido, op, extra = {}) {
    setIfoodOcupado(pedido.id);
    setIfoodMsg((m) => ({ ...m, [pedido.id]: "" }));
    try {
      if (op === "motivos") {
        const r = await mesasApi("_ifood", { op, pedidoId: pedido.id });
        if (!r.motivos?.length) throw new Error("O iFood não permite mais cancelar esta entrega.");
        setCancelarIfood({ pedido, motivos: r.motivos, codigo: "" });
        return;
      }
      await mesasApi("_ifood", { op, pedidoId: pedido.id, ...extra });
      registrar({ area: "pedidos", acao: ACAO_IFOOD[op] || op, texto: tituloPedido(pedido) });
      if (op === "cancelar") setCancelarIfood(null);
    } catch (e) {
      setIfoodMsg((m) => ({ ...m, [pedido.id]: e.message || "Não foi possível falar com o iFood agora." }));
      if (op === "cancelar") setCancelarIfood(null);
    } finally {
      setIfoodOcupado("");
    }
  }
  const [pedidos, setPedidos] = useState([]);
  const [nomesMesas, setNomesMesas] = useState({});
  // Número curto do dia (1, 2, 3…) de cada pedido que já foi impresso, e o relógio para o "há X min".
  const [numeros, setNumeros] = useState({});
  const [agora, setAgora] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), 30000);
    const sair = onSnapshot(doc(db, ...L(), "contadores", "pedidos"), (snap) => {
      const d = snap.data() || {};
      setNumeros(d.dia === new Date().toLocaleDateString("sv-SE") ? d.ids || {} : {});
    }, () => {});
    return () => {
      clearInterval(t);
      sair();
    };
  }, []);
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState("todos");
  const [pc, setPc] = useState(largo);
  // Finalizar pedido sem forma de pagamento (balcão, mesa): pergunta como foi pago (Caixa e Finanças).
  const [pagarPedido, setPagarPedido] = useState(null);
  const [partesPagar, setPartesPagar] = useState({});
  // Igual ao encerrar mesa: primeiro pergunta se quer comprovante, depois a forma de pagamento.
  const [etapaPagar, setEtapaPagar] = useState("opcoes");
  const [comprovantePagar, setComprovantePagar] = useState(true);
  // Balcão e entrega: nome de quem está pegando o pedido (pergunta antes do comprovante).
  const [quemPega, setQuemPega] = useState("");
  useEffect(() => {
    const m = window.matchMedia?.("(min-width: 1000px)");
    if (!m) return;
    const f = () => setPc(m.matches);
    m.addEventListener?.("change", f);
    return () => m.removeEventListener?.("change", f);
  }, []);

  function formatarMoeda(valor) {
    return Number(valor).toFixed(2).replace(".", ",");
  }

  function formatarHora(data) {
    if (!data) return "";

    return new Date(data).toLocaleTimeString("pt-BR", {
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  function pesoStatus(status) {
    if (status === "aberta" || status === "aberto") return 1;
    if (status === "Em preparo") return 2;
    if (status === "Pronto") return 3;
    if (status === "Entregue") return 4;
    return 5;
  }

  function tituloPedido(pedido) {
    if (pedido.tipo !== "mesa") {
      if (pedido.acumulado) return `Balcão · ${Number(pedido.viagens || 1)} ${Number(pedido.viagens || 1) === 1 ? "viagem" : "viagens"}`;
      if (pedido.titulo) return pedido.titulo;
      if (pedido.tipo === "entrega") return `${pedido.modo === "retirada" ? "Retirada" : "Entrega"}${pedido.numero ? ` #${pedido.numero}` : ""}${pedido.cliente ? ` · ${pedido.cliente}` : ""}`;
      return "Pedido Viagem";
    }

    const cliente = nomesMesas[String(pedido.mesa)];

    return `Mesa ${pedido.mesa}${cliente ? ` - ${cliente}` : ""}`;
  }

  // Para mostrar: junta o mesmo item de pessoas diferentes (pedidos do QR Code guardam quem pediu).
  function ordenarItensPorPreco(itens) {
    const juntos = Object.values(
      (itens || []).reduce((acc, item) => {
        const q = Number(item.qtd || item.quantidade || 0);
        if (acc[item.nome]) acc[item.nome].qtd += q;
        else acc[item.nome] = { ...item, qtd: q };
        return acc;
      }, {})
    );
    return juntos.sort((a, b) => {
      const totalA =
        Number(a.preco || 0) * Number(a.qtd || a.quantidade || 0);

      const totalB =
        Number(b.preco || 0) * Number(b.qtd || b.quantidade || 0);

      if (totalA !== totalB) return totalA - totalB;

      return (a.nome || "").localeCompare(b.nome || "");
    });
  }

  useEffect(() => {
    const pedidosRef = collection(db, ...L(), "pedidos");
    const consulta = query(pedidosRef, orderBy("salvoEm", "desc"));

    const cancelarMesas = onSnapshot(collection(db, ...L(), "mesas"), (snapshot) => {
      const nomes = {};

      snapshot.docs.forEach((documento) => {
        nomes[documento.id] = documento.data().cliente || "";
      });

      setNomesMesas(nomes);
    });

    const cancelarInscricao = onSnapshot(consulta, (snapshot) => {
      const listaPedidos = snapshot.docs.map((documento) => ({
        id: documento.id,
        ...documento.data(),
      }));

      listaPedidos.sort((a, b) => {
        const statusA = pesoStatus(a.status);
        const statusB = pesoStatus(b.status);

        if (statusA !== statusB) {
          return statusA - statusB;
        }

        return new Date(b.salvoEm || 0) - new Date(a.salvoEm || 0);
      });

      setPedidos(listaPedidos);
    });

    return () => {
      cancelarInscricao();
      cancelarMesas();
    };
  }, []);

  async function alterarStatus(id, novoStatus, juntos = []) {
    const pedidoRef = doc(db, ...L(), "pedidos", id);

    await updateDoc(pedidoRef, {
      status: novoStatus,
    });
    for (const outro of juntos || []) if (outro !== id) await updateDoc(doc(db, ...L(), "pedidos", outro), { status: novoStatus }).catch(() => {});
    const p = pedidos.find((x) => x.id === id);
    registrar({ area: "pedidos", acao: "Mudou o status", texto: p ? tituloPedido(p) : id, antes: p?.status || "", depois: novoStatus });
    // Pedido de casa: avisa o cliente no WhatsApp (Em preparo/Pronto/Entregue). O servidor confere a
    // situação atual, monta o texto e evita mandar duas vezes. Nunca trava o painel se falhar.
    if (p?.tipo === "entrega") {
      const lojaId = L()[1];
      if (lojaId) mesasApi("aviso-pedido", { loja: lojaId, pedidoId: id }, false).catch(() => {});
    }
  }

  /** Comanda do pedido de casa com endereço, pagamento e troco (Bluetooth ou impressora do navegador). */
  /** Imprime de novo: a comanda (cozinha) ou a conta do cliente (salão). */
  /**
   * Manda para a cozinha só o que mudou na última alteração deste pedido.
   *
   * Serve para quando a alteração foi salva e ninguém imprimiu na hora: a cozinha continua com a
   * comanda antiga. Reimprimir o pedido inteiro faria ela preparar tudo de novo, então aqui sai
   * apenas o acréscimo (e o que foi cancelado), com o mesmo formato de sempre.
   */
  async function mandarAlteracao(pedido) {
    const alt = pedido.ultimaAlteracao;
    const entrou = Array.isArray(alt?.entrou) ? alt.entrou : [];
    const saiu = Array.isArray(alt?.saiu) ? alt.saiu : [];
    if (!entrou.length && !saiu.length) return;
    const cancelar = saiu.map((i) => `${i.qtd}x ${i.nome}`).join(", ");
    const html = gerarComandaHTML({
      numeroPedido: numeros[pedido.id] || numeros[pedido.numero] || pedido.numero || "",
      titulo: `${pedido.tipo === "entrega" ? "ENTREGA" : "PARA VIAGEM"} · ${entrou.length ? "ACRÉSCIMO" : "CANCELAMENTO"}`,
      cliente: pedido.cliente || "",
      itens: entrou,
      total: entrou.reduce((t, i) => t + Number(i.preco || 0) * Number(i.qtd || 0), 0),
      observacoes: cancelar ? `CANCELAR: ${cancelar}` : "Acrescentado neste pedido.",
      config: configImpressora,
    });
    await imprimir(html, configImpressora.larguraPapel, { destino: "cozinha" }).catch(() => {});
    registrar({ area: "pedidos", acao: "Mandou a alteração para a cozinha", texto: `${tituloPedido(pedido)}: ${[...entrou.map((i) => `+ ${textoDoItem(i)}`), ...saiu.map((i) => `− ${textoDoItem(i)}`)].join(", ")}` });
  }

  async function reimprimir(pedido, conta = false) {
    // A própria impressão avisa na tela se saiu ou se deu problema.
    if (pedido.tipo === "entrega") await imprimirPedidoEntrega(pedido, configImpressora, { conta }).catch(() => {});
    else await imprimirPedidoBalcao(pedido, configImpressora, { conta }).catch(() => {});
  }

  // Mesa com mais de um lançamento (cada "Salvar pedido" é um): finalizar fecha a mesa inteira, numa venda só.
  function mesaInteira(pedido) {
    if (pedido.tipo !== "mesa") return pedido;
    const docs = pedidos.filter((p) => p.tipo === "mesa" && Number(p.mesa) === Number(pedido.mesa));
    if (docs.length < 2 && !pedido.ajuste) return pedido;
    return {
      ...pedido,
      ids: docs.map((d) => d.id),
      itens: liquidar(docs.flatMap((d) => d.itens || [])),
      total: Math.round(docs.reduce((t, d) => t + Number(d.total || 0), 0) * 100) / 100,
      totalItens: docs.reduce((t, d) => t + Number(d.totalItens || 0), 0),
      lancamentos: docs.reduce((t, d) => t + Number(d.lancamentos || 1), 0),
      salvoEm: docs.map((d) => d.salvoEm).filter(Boolean).sort()[0] || pedido.salvoEm,
    };
  }

  async function finalizar(pedidoClicado) {
    const pedido = mesaInteira(pedidoClicado);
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

  // pagamento: forma única ("Pix") ou a lista de formas [{ forma, valor }] quando pagou em mais de uma.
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
    const forma = (lista || []).map((x) => (lista.length > 1 ? `${x.forma} R$ ${formatarMoeda(x.valor)}` : x.forma)).join(" + ");
    const html = gerarComprovanteHTML({
      titulo,
      cliente,
      itens: linhas,
      total: Math.max(total, somaItens),
      formaPagamento: forma + (troco > 0 ? ` · Troco R$ ${formatarMoeda(troco)}` : ""),
      config: configImpressora,
    });
    await imprimir(html, configImpressora.larguraPapel, { destino: "salao" }).catch(() => {});
  }

  async function removerPedido(pedido, pagamento) {
    const lista = Array.isArray(pagamento) ? pagamento : null;
    const forma = lista ? (lista.length === 1 ? lista[0].forma : "Dividido") : pagamento;
    const clienteMesa =
      pedido.tipo === "mesa" ? nomesMesas[String(pedido.mesa)] || "" : "";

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
      ...(pedido.acumulado ? { acumulado: true, viagens: Number(pedido.viagens || 1), lancamentos: Array.isArray(pedido.lancamentos) ? pedido.lancamentos : [] } : {}),
      ...(pedido.pagamentoOnline && pedido.paggpixId
        ? { pagamentoOnline: true, pago: pedido.pago === true, paggpixId: pedido.paggpixId, ...(pedido.cobradoPix ? { cobradoPix: pedido.cobradoPix } : {}) }
        : {}),
      ...(pedido.tipo === "mesa"
        ? { sessaoMesa: `${pedido.mesa}-${Date.now()}`, abertaEm: pedido.salvoEm || new Date().toISOString(), fechadaEm: new Date().toISOString(), pedidosNaMesa: Number(pedido.lancamentos || 1) }
        : {}),
      finalizadoEm: new Date().toISOString(),
      criadoEm: serverTimestamp(),
    };

    await addDoc(collection(db, ...L(), "vendasDia"), vendaFinalizada);
    registrar({
      area: "dinheiro",
      acao: "Finalizou pedido",
      ...(pedido.mesa ? { mesa: pedido.mesa } : {}),
      texto: `${tituloPedido(pedido)}: R$ ${formatarMoeda(pedido.total || 0)} · ${lista ? lista.map((x) => `${x.forma} R$ ${formatarMoeda(x.valor)}`).join(" + ") : forma || pedido.pagamento || "sem forma"}`,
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
    baixarInsumos(pedido.itens || []);

    // ✅ CORREÇÃO ALERTA 1: limpa nome do cliente na mesa após finalizar
    if (pedido.tipo === "mesa" && pedido.mesa) {
      await setDoc(
        doc(db, ...L(), "mesas", String(pedido.mesa)),
        {
          numero: Number(pedido.mesa),
          cliente: "",
        },
        { merge: true }
      );
    }
  }



  const exibidos = agruparMesas(pedidos);
  const contagem = exibidos.reduce((c, p) => ({ ...c, [grupoDe(p)]: (c[grupoDe(p)] || 0) + 1 }), {});

  const pedidosFiltrados = exibidos.filter((pedido) => {
    if (filtro !== "todos" && grupoDe(pedido) !== filtro) return false;
    const termo = busca.toLowerCase().trim();

    if (!termo) return true;

    const textoItens = (pedido.itens || [])
      .map((item) => item.nome)
      .join(" ")
      .toLowerCase();

    return (
      tituloPedido(pedido).toLowerCase().includes(termo) ||
      (pedido.tipo || "").toLowerCase().includes(termo) ||
      (pedido.status || "").toLowerCase().includes(termo) ||
      textoItens.includes(termo)
    );
  });

  // Passos do pedido: aberto → Em preparo → Pronto → Entregue. Um botão só leva ao próximo.
  const PASSOS = ["aberto", "Em preparo", "Pronto", "Entregue"];
  const passoDe = (st) => (st === "aberta" ? 0 : Math.max(0, PASSOS.indexOf(st)));
  const PROXIMO = { 0: ["Em preparo", "Começar preparo"], 1: ["Pronto", "Marcar pronto"], 2: ["Entregue", "Marcar entregue"] };
  const minutosDe = (p) => {
    const t = Date.parse(p.salvoEm || p.criadoEm?.toDate?.()?.toISOString?.() || "");
    return Number.isFinite(t) ? Math.max(0, Math.floor((agora - t) / 60000)) : null;
  };
  const textoTempo = (m) => (m === null ? "" : m < 1 ? "agora" : m < 60 ? `há ${m} min` : `há ${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}`);
  const nomeCartao = (p) => {
    if (p.tipo === "mesa") return `${tituloPedido(p)}${p.ajuste ? " · alteração" : ""}`;
    if (p.tipo === "entrega") return tituloPedido(p);
    if (p.acumulado) return tituloPedido(p);
    // Título genérico ("Pedido Viagem", "PARA VIAGEM") não diz nada: usa o número do dia e o nome.
    if (p.titulo && !/^(pedido viagem|para viagem|viagem|balc[aã]o)$/i.test(String(p.titulo).trim())) return p.titulo;
    const n = numeros[p.id] || numeros[p.numero];
    return `${n ? `Pedido ${n}` : "Balcão"}${p.cliente ? ` · ${p.cliente}` : ""}`;
  };

  const cartao = (pedido) => {
    const passo = passoDe(pedido.status);
    const min = minutosDe(pedido);
    const atrasado = min !== null && min >= 20 && passo < 3;
    // Alteração que só tirou itens (o garçom diminuiu na comanda): aviso para a cozinha, sem valor negativo nem preparo.
    const soTirou = Boolean(pedido.ajuste) && (pedido.itens || []).length > 0 && (pedido.itens || []).every((i) => Number(i.qtd || i.quantidade || 0) < 0);
    const qtdCartao = (pedido.itens || []).reduce((t, i) => t + Math.abs(Number(i.qtd || i.quantidade || 0)), 0);
    const prox = soTirou ? (passo < 3 ? ["Entregue", "Ok, visto"] : null) : PROXIMO[passo];
    return (
    <div key={pedido.id} className={`pedido-card pc2${atrasado ? " atrasado" : ""}`}>
      <div className="pc2-topo">
        <div>
          <span className="pc2-tipo">
            {pedido.tipo === "mesa" ? "Mesa" : pedido.tipo === "entrega" ? `${pedido.modo === "retirada" ? "Retirada" : "Entrega"} · ${pedido.origem === "manual" ? "telefone" : "site"}` : "Balcão · viagem"}
          </span>
          <h3>{soTirou ? `${tituloPedido(pedido)} · tiraram` : nomeCartao(pedido)}</h3>
          <small>{soTirou ? `${qtdCartao} ${qtdCartao === 1 ? "item tirado" : "itens tirados"}` : `${pedido.totalItens} ${Number(pedido.totalItens) === 1 ? "item" : "itens"}`}{pedido.salvoEm ? ` · ${soTirou ? "às" : "feito às"} ${formatarHora(pedido.salvoEm)}` : ""}</small>
        </div>
        <div className="pc2-st">
          <b className={`pc2-status p${passo}`}>{soTirou ? (passo < 3 ? "Tirar" : "Visto") : passo === 0 ? "Novo" : PASSOS[passo]}</b>
          {min !== null && passo < 3 && <small className={atrasado ? "pc2-atraso" : ""}>{textoTempo(min)}</small>}
        </div>
      </div>
      <div className="pc2-passos" aria-hidden="true">
        {PASSOS.map((x, i) => <i key={x} className={i <= passo ? "on" : ""} />)}
      </div>

      <div className="pc2-itens">
        {ordenarItensPorPreco(pedido.itens).map((item) => (
          <div className="pc2-item" key={item.nome}>
            <div className="pc2-l1">
              <span>{Number(item.qtd || item.quantidade || 0) < 0 ? `Tirar ${-Number(item.qtd || item.quantidade || 0)}× ` : `${Number(item.qtd || item.quantidade || 0)}× `}{partesDoItem(item).nome}{item.acrescentado > 0 && <em className="pc2-novo">+{item.acrescentado} novo</em>}</span>
              {!soTirou && <span>{Number(item.qtd || item.quantidade || 0) < 0 ? "− " : ""}R$ {formatarMoeda(Math.abs(Number(item.preco || 0) * Number(item.qtd || item.quantidade || 0)))}</span>}
            </div>
            {partesDoItem(item).detalhes.length > 0 && (
              <div className="pc2-det">
                {partesDoItem(item).detalhes.map((d, k) => <span key={k}>{d}</span>)}
              </div>
            )}
          </div>
        ))}
      </div>

      {pedido.tipo === "entrega" && (
        <div className="pedido-entrega">
          <p>
            <strong>{pedido.cliente}</strong>
            {pedido.telefone ? ` · ${mostrarFone(pedido.telefone)}` : ""}
          </p>
          {numeroWhats(pedido.telefone) && (
            <a
              className="whats-btn pedido-whats"
              {...propsWhatsEquipe(pedido.telefone, `Olá, ${String(pedido.cliente || "").split(" ")[0]}! Aqui é da ${nomeLoja || "loja"}, sobre o seu pedido${pedido.numero ? ` #${pedido.numero}` : ""}: `, appWhats)}
            >
              WhatsApp do cliente
            </a>
          )}
          {pedido.modo === "entrega" && motoboy && (
            <a
              className="whats-btn pedido-whats pedido-motoboy"
              {...propsWhatsEquipe(motoboy, textoMotoboy(pedido, nomeLoja), appWhats)}
            >
              🛵 Chamar motoboy
            </a>
          )}
          {pedido.modo === "entrega" && temIfood && (() => {
            const f = pedido.ifood && typeof pedido.ifood === "object" ? pedido.ifood : {};
            const ativo = f.orderId && !["cancelada", "entregue", "falhou"].includes(f.situacao);
            const ocupado = ifoodOcupado === pedido.id;
            const msg = ifoodMsg[pedido.id] || (!ativo && f.erro) || "";
            return (
              <div className="pedido-ifood">
                {!f.orderId && pedido.entregaPor === "loja" && (
                  <p className="pedido-ifood-status">Entrega da loja: o iFood não tinha entregador para este endereço na hora do pedido.</p>
                )}
                {!f.orderId && pedido.entregaPor === "ifood" && (
                  <p className="pedido-ifood-status">
                    <strong>Entrega pelo iFood:</strong> o cliente pagou R$ {formatarMoeda(pedido.taxaEntrega)} de entrega.
                  </p>
                )}
                {f.orderId && (
                  <p className="pedido-ifood-status">
                    <strong>iFood:</strong> {f.texto || "Entregador chamado"}
                    {f.entregador ? ` · ${f.entregador}` : ""}
                    {Number(f.valor) > 0 ? ` · R$ ${formatarMoeda(f.valor)}` : ""}
                    {f.minMin && f.maxMin && ativo ? ` · ${f.minMin}-${f.maxMin} min` : ""}
                  </p>
                )}
                {ativo && f.codigoEntrega && <p className="pedido-ifood-status">Código de entrega: <strong>{f.codigoEntrega}</strong></p>}
                {ativo && f.mudancaEndereco?.status === "pedida" && (
                  <div className="pedido-ifood-endereco">
                    <p>
                      <strong>O cliente pediu para entregar em outro endereço:</strong> {f.mudancaEndereco.texto || "(endereço não informado)"}
                    </p>
                    <div className="pedido-ifood-acoes">
                      <button type="button" className="pedido-ifood-btn" disabled={ocupado} onClick={() => void ifoodOp(pedido, "endereco", { aceitar: true })}>
                        Aceitar novo endereço
                      </button>
                      <button type="button" className="pedido-ifood-cancelar" disabled={ocupado} onClick={() => void ifoodOp(pedido, "endereco", { aceitar: false })}>
                        Recusar
                      </button>
                    </div>
                  </div>
                )}
                {f.mudancaEndereco?.status === "aceita" && <p className="pedido-ifood-status">Novo endereço aceito.</p>}
                {f.mudancaEndereco?.status === "recusada" && <p className="pedido-ifood-status">Mudança de endereço recusada.</p>}
                {msg && <p className="pedido-ifood-erro">{msg}</p>}
                <div className="pedido-ifood-acoes">
                  {!ativo && f.situacao !== "entregue" && (
                    <button type="button" className="pedido-ifood-btn" disabled={ocupado} onClick={() => void ifoodOp(pedido, "chamar")}>
                      {ocupado ? "Chamando…" : f.orderId ? "Chamar entregador iFood de novo" : "Chamar entregador iFood"}
                    </button>
                  )}
                  {ativo && f.rastreio && /^https:\/\//.test(f.rastreio) && (
                    <a className="pedido-ifood-link" href={f.rastreio} target="_blank" rel="noopener noreferrer">Ver no mapa</a>
                  )}
                  {ativo && f.situacao !== "cancelando" && (
                    <button type="button" className="pedido-ifood-cancelar" disabled={ocupado} onClick={() => void ifoodOp(pedido, "motivos")}>
                      Cancelar entregador
                    </button>
                  )}
                </div>
              </div>
            );
          })()}
          {pedido.modo === "entrega" && (
            <p>
              {pedido.endereco}
              {pedido.referencia ? ` (ref.: ${pedido.referencia})` : ""}
            </p>
          )}
          <p>
            {pedido.pago === true ? "Já pago online" : `Paga na ${pedido.modo === "entrega" ? "entrega" : "retirada"}`}: <strong>{pedido.pagamento}</strong>
            {pedido.troco ? ` · troco para R$ ${formatarMoeda(pedido.troco)}` : ""}
          </p>
          {pedido.obs && <p>Obs.: {pedido.obs}</p>}
          {pedido.taxaEntrega > 0 && (
            <p>
              Itens R$ {formatarMoeda(Number.isFinite(Number(pedido.subtotal)) && pedido.subtotal !== undefined ? pedido.subtotal : Number(pedido.total || 0) - Number(pedido.taxaEntrega || 0))} + entrega R$ {formatarMoeda(pedido.taxaEntrega)}
            </p>
          )}
        </div>
      )}

      {!soTirou && (
      <div className="pc2-total">
        <span>Total</span>
        <strong>R$ {formatarMoeda(pedido.total)}</strong>
      </div>
      )}

      <div className="pc2-acoes">
        {prox ? (
          <button type="button" className="pc2-prox" onClick={() => alterarStatus(pedido.id, prox[0], pedido.ids)}>{prox[1]}</button>
        ) : (
          <span className="pc2-entregue">{soTirou ? "Visto" : "Entregue"}</span>
        )}
        <button type="button" className="pc2-fin" onClick={() => finalizar(pedido)}>Finalizar</button>
      </div>
      <div className="pc2-mais">
        <span className="pc2-mais-esq">
          {pedido.tipo !== "mesa" && (
            <>
              <button type="button" className="pc2-reimp" onClick={() => void reimprimir(pedido)}>🖨️ Cozinha</button>
              <button type="button" className="pc2-reimp" onClick={() => void reimprimir(pedido, true)}>🖨️ Conta</button>
            </>
          )}
          {pedido.tipo !== "mesa" && (pedido.ultimaAlteracao?.entrou?.length || pedido.ultimaAlteracao?.saiu?.length) ? (
            <button type="button" className="pc2-reimp" onClick={() => void mandarAlteracao(pedido)} title="Manda só o que mudou, sem a cozinha preparar tudo de novo">
              🖨️ Mandar alteração
            </button>
          ) : null}
          {pedido.tipo !== "mesa" && !pedido.pagamentoOnline && (
            <Link to={`/novo?aba=${pedido.tipo === "entrega" ? "entrega" : "balcao"}&editar=${encodeURIComponent(pedido.id)}`}>✏️ Editar itens</Link>
          )}
        </span>
        {passo > 0 && !soTirou && <button type="button" onClick={() => alterarStatus(pedido.id, PASSOS[passo - 1] === "aberto" ? "aberto" : PASSOS[passo - 1], pedido.ids)}>Voltar um passo</button>}
      </div>
    </div>
    );
  };

  const modalCancelarIfood = cancelarIfood && (
    <div className="modal-overlay" onClick={() => setCancelarIfood(null)}>
      <div className="modal-card" role="dialog" aria-label="Cancelar entregador do iFood" onClick={(e) => e.stopPropagation()}>
        <h2>Cancelar entregador do iFood</h2>
        <p className="modal-total-encerrar">{tituloPedido(cancelarIfood.pedido)} · Qual o motivo?</p>
        <div className="ifood-motivos">
          {cancelarIfood.motivos.map((m) => (
            <label key={m.codigo} className={cancelarIfood.codigo === m.codigo ? "ativo" : ""}>
              <input type="radio" name="motivo-ifood" checked={cancelarIfood.codigo === m.codigo} onChange={() => setCancelarIfood({ ...cancelarIfood, codigo: m.codigo })} />
              {m.descricao || `Motivo ${m.codigo}`}
            </label>
          ))}
        </div>
        <div className="modal-acoes">
          <button type="button" className="modal-btn cancelar" onClick={() => setCancelarIfood(null)}>
            Voltar
          </button>
          <button type="button" className="modal-btn confirmar" disabled={!cancelarIfood.codigo || ifoodOcupado === cancelarIfood.pedido.id} onClick={() => void ifoodOp(cancelarIfood.pedido, "cancelar", { codigo: cancelarIfood.codigo })}>
            {ifoodOcupado === cancelarIfood.pedido.id ? "Cancelando…" : "Cancelar entregador"}
          </button>
        </div>
      </div>
    </div>
  );

  const fecharPagar = () => setPagarPedido(null);
  // Balcão acumulado junta várias viagens: não há uma pessoa só pegando.
  const perguntaQuemPega = !!pagarPedido && pagarPedido.tipo !== "mesa" && !pagarPedido.acumulado;
  const faltaQuemPega = perguntaQuemPega && !quemPega.trim();
  function irParaPagamento() {
    if (faltaQuemPega) return;
    if (perguntaQuemPega) setPagarPedido({ ...pagarPedido, retiradoPor: quemPega.trim().slice(0, 40) });
    setEtapaPagar("pagamento");
  }
  const modalPagamento = pagarPedido && (etapaPagar === "opcoes" ? (
    <div className="modal-overlay" onClick={fecharPagar}>
      <div className="modal-card" role="dialog" aria-label="Finalizar pedido" onClick={(e) => e.stopPropagation()}>
        <div className="modal-icon">{pagarPedido.tipo === "mesa" ? "🍽️" : pagarPedido.tipo === "entrega" ? "🛵" : "🛍️"}</div>
        <h2>Finalizar {tituloPedido(pagarPedido)}?</h2>
        <p className="modal-total-encerrar">
          Total: <strong>R$ {formatarMoeda(pagarPedido.total)}</strong>
        </p>
        {pagarPedido.pagamento && (
          <p className="modal-total-encerrar">
            Cliente escolheu: <strong>{pagarPedido.pagamento}</strong>
            {pagarPedido.troco ? ` (troco para R$ ${formatarMoeda(pagarPedido.troco)})` : ""}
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
          <button
            type="button"
            className="modal-btn confirmar"
            disabled={faltaQuemPega}
            onClick={() => {
              setComprovantePagar(true);
              irParaPagamento();
            }}
          >
            🖨️ Emitir comprovante
          </button>
          <button
            type="button"
            className="modal-btn secundario"
            disabled={faltaQuemPega}
            onClick={() => {
              setComprovantePagar(false);
              irParaPagamento();
            }}
          >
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
          {tituloPedido(pagarPedido)} · Total: <strong>R$ {formatarMoeda(pagarPedido.total)}</strong>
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

  return (
    <div className="container pedidos-pagina">
      {modalPagamento}
      {modalCancelarIfood}
      <Link to="/" className="voltar">
        ← Voltar
      </Link>

      <div className="pedidos-header">
        <div>
          <span>Atendimento</span>
          <h1>Pedidos</h1>
          <p>Mesas, balcão e entregas em andamento, numa tela só.</p>
        </div>
        <Link to="/novo" className="pedidos-novo" data-atalho="F2">
          + Novo pedido
        </Link>
      </div>

      <div className="pedidos-filtros" role="tablist" aria-label="Tipo de pedido">
        {[{ id: "todos", rotulo: "Todos" }, ...GRUPOS].map((g) => (
          <button
            key={g.id}
            type="button"
            role="tab"
            aria-selected={filtro === g.id}
            className={filtro === g.id ? "ativo" : ""}
            onClick={() => setFiltro(g.id)}
          >
            {g.rotulo} <small>{g.id === "todos" ? exibidos.length : contagem[g.id] || 0}</small>
          </button>
        ))}
      </div>

      <input
        className="campo-busca"
        type="text"
        placeholder="Buscar por mesa, cliente, viagem, status ou item..."
        value={busca}
        onChange={(e) => setBusca(e.target.value)}
      />

      {pedidosFiltrados.length === 0 ? (
        <div className="card-principal">
          <h2>Nenhum pedido aberto</h2>
          <p>{busca.trim() ? "Tente buscar por mesa, cliente, item ou status." : "Os pedidos de mesa, balcão e entrega aparecem aqui."}</p>
        </div>
      ) : pc && filtro === "todos" && !busca.trim() ? (
        // Computador: uma coluna para cada tipo (Mesas, Balcão, Entregas), cada uma rola por dentro.
        <div className="pedidos-colunas">
          {GRUPOS.map((g) => {
            const lista = pedidosFiltrados.filter((p) => grupoDe(p) === g.id);
            return (
              <section className="pedidos-coluna" key={g.id} aria-label={g.rotulo}>
                <h2>
                  {g.rotulo} <small>{lista.length}</small>
                </h2>
                <div className="pedidos-coluna-lista">
                  {lista.length ? lista.map(cartao) : <p className="pedidos-coluna-vazia">Nenhum agora.</p>}
                </div>
              </section>
            );
          })}
        </div>
      ) : pc ? (
        // Computador: todos os pedidos numa grade só, usando a largura da tela (o tipo está no cartão).
        <div className="pedidos-grade">{pedidosFiltrados.map(cartao)}</div>
      ) : (
        <div className="lista-pedidos">{pedidosFiltrados.map(cartao)}</div>
      )}

      <div className="menu-inferior">
        <Link to="/" style={{ textDecoration: "none" }}>
          ▦
          <span>Painel</span>
        </Link>

        <Link to="/pedidos" className="ativo" style={{ textDecoration: "none" }}>
          ▤
          <span>Pedidos</span>
        </Link>

        <Link to="/mesas" style={{ textDecoration: "none" }}>
          ▥
          <span>Mesas</span>
        </Link>

        <Link to="/config" style={{ textDecoration: "none" }}>
          ⚙
          <span>Config.</span>
        </Link>
      </div>
    </div>
  );
}

export default Pedidos;