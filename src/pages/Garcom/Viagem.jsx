import { L } from "../../loja";
import { idEstoqueDoItem, partesDoItem } from "../../utils/montagem";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { diferenca, liquidar, totalDe } from "../../utils/itensMesa";
import {
  collection,
  addDoc,
  serverTimestamp,
  onSnapshot,
  doc,
  getDoc,
  setDoc,
  updateDoc,
} from "../../firestore";
import { registrar } from "../../utils/registro";
import { avisarErro } from "../../utils/aviso";
import { textoDoItem } from "../../utils/montagem";
import { db } from "../../firebase";
import { meuAparelho } from "../../utils/sons";
import { meuNome } from "../../utils/quemSou";
import "../../styles/Garcom/MesaDetalhe.css";
import { ordenarGruposPorCategoria } from "../../utils/categorias";
import { disponivelAgora, useMinuto } from "../../utils/horario";
import { ordenarItensCategoria } from "../../utils/produtosOrdem";
import PedidoRapido from "../../components/PedidoRapido";
import PesarItem, { PrecoNaHora, TrocarValor, linhaAjustada, linhaComPreco, linhaPesada } from "../../components/PesarItem";
import MontarPrato from "../../components/MontarPrato";
import PratoNoPedido from "../../components/PratoNoPedido";
import { emojiCategoria, sugestoesBebida, abreEscolha, comMeioAMeio } from "../../utils/montagem";
import { modoDaComanda, useConfigImpressora } from "../../hooks/useConfigImpressora";
import { useRecurso } from "../../recursos";
import { useFotos } from "../../utils/fotos";
import { gerarComandaHTML, imprimir } from "../../utils/print";
import { numeroDoPedido } from "../../utils/numeroPedido";
import { moeda, useEntrega } from "../../utils/entrega";
import { ID_BALCAO_ACUMULADO } from "../../utils/tipoVenda";

const PAGAMENTOS = ["Dinheiro", "Pix", "Cartão"];
const soDigitos = (t) => String(t || "").replace(/\D/g, "");
const numeroDe = (v) => {
  const n = Number(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
};

/**
 * Pedido de balcão (o cliente leva) ou de entrega lançada pelo garçom (telefone/WhatsApp).
 * modo "balcao" é o pedido para viagem de sempre; modo "entrega" pede os dados do cliente no fim.
 * topo: o que vai no lugar do "← Voltar" (as abas da tela Novo pedido).
 */
function Viagem({ modo = "balcao", topo = null }) {
  const entregaCfg = useEntrega();
  const ehEntrega = modo === "entrega";
  const salvandoViagemRef = useRef(false);
  const [dadosEntrega, setDadosEntrega] = useState(null);
  const [produtos, setProdutos] = useState([]);
  // Chave da Kit Burger: a venda baixa a linha do sabor escolhido, não a do produto inteiro.
  const porSabor = useRecurso("quantidade-por-opcao");
  const [categoriasDocs, setCategoriasDocs] = useState([]);
  const minuto = useMinuto();
  // Prato com montagem aberto na janela "Montar o prato" (igual às mesas).
  const [montando, setMontando] = useState(null);
  // Prato que já está no pedido atual: pergunta se edita ou acrescenta mais um.
  const [perguntar, setPerguntar] = useState(null);
  const [editando, setEditando] = useState(null); // nome da linha do pedido que está sendo editada
  // Depois de salvar: pergunta se imprime na cozinha (a janela de impressão só abre direito num toque).
  const [paraImprimir, setParaImprimir] = useState(null); // { itens, total, cliente, numero }
  const configImpressora = useConfigImpressora();
  // "perguntar" (padrão), "sozinho" ou "nao" — escolhido em Configurações → Impressora.
  const modoComanda = modoDaComanda(configImpressora);
  const montarLigado = useRecurso("montar-prato");
  const fotos = useFotos(useRecurso("fotos"));
  const imprimirLigado = useRecurso("imprimir-cozinha");
  // Balcão acumulado (pedido de cliente): toda venda para viagem entra no mesmo pedido de balcão,
  // que soma os itens e conta quantas viagens foram (o relatório mostra esse número).
  const acumular = useRecurso("balcao-acumulado") && !ehEntrega;
  const [acumulado, setAcumulado] = useState(null);
  useEffect(() => {
    if (!acumular) return undefined;
    return onSnapshot(
      doc(db, ...L(), "pedidos", ID_BALCAO_ACUMULADO),
      (s) => setAcumulado(s.exists() ? s.data() : null),
      () => setAcumulado(null)
    );
  }, [acumular]);
  const [pedido, setPedido] = useState({});
  const [notificacao, setNotificacao] = useState("");
  const [nomeCliente, setNomeCliente] = useState("");
  const [nomeClienteInput, setNomeClienteInput] = useState("");
  const [editandoNomeCliente, setEditandoNomeCliente] = useState(false);
  const nomeClienteAtual = nomeCliente;
  // Editar um pedido de balcão ou entrega que já foi salvo (Pedidos → Editar): /novo?aba=balcao&editar=<id>.
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const editarId = params.get("editar") || "";
  const [editandoPedido, setEditandoPedido] = useState(null); // { id, dados }
  useEffect(() => {
    if (!editarId) return undefined;
    let vivo = true;
    getDoc(doc(db, ...L(), "pedidos", editarId))
      .then((s) => {
        if (!vivo) return;
        if (!s.exists()) return mostrarNotificacao("Esse pedido não está mais aberto.");
        const d = s.data();
        if (d.pagamentoOnline) return mostrarNotificacao("Pedido pago online pelo cliente: os itens não podem ser mudados aqui.");
        setPedido(Object.fromEntries((d.itens || []).map((i) => [i.nome, { ...i, qtd: Number(i.qtd ?? i.quantidade ?? 1) }])));
        setNomeCliente(d.tipo === "entrega" ? "" : d.cliente || "");
        setEditandoPedido({ id: s.id, dados: d });
      })
      .catch(() => mostrarNotificacao("Não foi possível abrir o pedido. Confira a internet."));
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editarId]);

  useEffect(() => {
    const cancelar = onSnapshot(collection(db, ...L(), "categorias"), (snapshot) => {
      setCategoriasDocs(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
    return () => cancelar();
  }, []);

  useEffect(() => {
    const cancelar = onSnapshot(collection(db, ...L(), "produtos"), (snapshot) => {
      // Pizza: ganha a escolha "Meio a meio com".
      const listaProdutos = comMeioAMeio(snapshot.docs.map((documento) => ({
        id: documento.id,
        ...documento.data(),
      })));

      const produtosAtivos = listaProdutos.filter(
        (produto) => disponivelAgora(produto, categoriasDocs)
      );

      const grupos = produtosAtivos.reduce((resultado, produto) => {
        if (!resultado[produto.categoria]) {
          resultado[produto.categoria] = {
            categoria: produto.categoria,
            itens: [],
          };
        }

        resultado[produto.categoria].itens.push({
          id: produto.id,
          nome: produto.nome,
          preco: Number(produto.preco || 0),
          ordem: produto.ordem,
          montagem: produto.montagem || null,
          ...(produto.porKg ? { porKg: true } : {}),
          ...(produto.aConsultar === true && !(Number(produto.preco) > 0) ? { aConsultar: true } : {}),
          tipo: produto.tipo || null,
        });

        return resultado;
      }, {});

      const listaCategorias = Object.values(grupos);

      listaCategorias.forEach((categoria) => {
        categoria.itens = ordenarItensCategoria(categoria.itens);
      });

      setProdutos(ordenarGruposPorCategoria(listaCategorias, categoriasDocs));
    });

    return () => cancelar();
  }, [categoriasDocs, minuto]);

  const linhasDoProduto = (id) =>
    Object.values(pedido)
      .filter((l) => l.produtoId === id && l.montagem)
      .map((l) => ({ ...l, chave: l.nome, quantidade: l.qtd }));
  const produtoPorId = (id) => produtos.flatMap((g) => g.itens || []).find((i) => i.id === id);

  function editarLinha(l) {
    const item = produtoPorId(l.produtoId);
    if (!item) return;
    setPerguntar(null);
    setEditando(l.nome);
    setMontando(item);
  }

  function tocarItem(item) {
    // Self-service (por quilo): pergunta o peso antes.
    if (item.porKg && porQuilo) return setPesando(item);
    // Preço a consultar: o garçom digita quanto cobrou.
    if (item.aConsultar) return setPrecificando(item);
    if (abreEscolha(item, montarLigado)) {
      if (linhasDoProduto(item.id).length) return setPerguntar(item);
      setEditando(null);
      setMontando(item);
    } else adicionarItem(item);
  }

  /** Prato montado (e as bebidas escolhidas junto) entram no pedido. */
  function adicionarMontado({ prato, bebidas, qtd: quantos = 1 }) {
    setPedido((atual) => {
      const novo = { ...atual };
      // Editando: a linha antiga sai e a nova fica com a mesma quantidade.
      const antiga = editando ? atual[editando] : null;
      if (antiga) delete novo[editando];
      const ja = novo[prato.nome];
      const qtd = antiga ? antiga.qtd : quantos;
      novo[prato.nome] = { ...prato, qtd: ja ? ja.qtd + qtd : qtd };
      bebidas.forEach((b) => {
        const jb = novo[b.nome];
        novo[b.nome] = { produtoId: b.id, nome: b.nome, preco: b.preco, qtd: jb ? jb.qtd + 1 : 1 };
      });
      return novo;
    });
    setMontando(null);
    setEditando(null);
  }

  function ajustarItemPedido(nome, delta) {
    setPedido((atual) => {
      const it = atual[nome];
      if (!it) return atual;
      const novo = { ...atual };
      if (it.qtd + delta <= 0) delete novo[nome];
      else novo[nome] = { ...it, qtd: it.qtd + delta };
      return novo;
    });
  }

  const [pesando, setPesando] = useState(null); // produto vendido por quilo esperando o peso
  const [precificando, setPrecificando] = useState(null); // produto com preço a consultar esperando o valor
  const [trocandoValor, setTrocandoValor] = useState(null); // linha do pedido com o valor sendo trocado

  /**
   * Troca o valor de uma linha: o prato vem com algo incluso que o cliente não quis, então o item
   * sai e o preço cai. A linha antiga some e a nova entra com a mesma quantidade.
   */
  function salvarTrocaDeValor(item, valor, nota) {
    const nova = linhaAjustada(item, valor, nota);
    setPedido((atual) => {
      const novo = { ...atual };
      delete novo[item.nome];
      const ja = novo[nova.nome];
      novo[nova.nome] = { ...nova, qtd: (ja?.qtd || 0) + Number(item.qtd || 1) };
      return novo;
    });
    registrar({
      area: "pedidos",
      acao: "Trocou o valor de um item",
      texto: `${item.nomeBase || item.nome}: de ${formatarMoeda(item.preco)} para ${formatarMoeda(valor)}${String(nota || "").trim() ? ` (${String(nota).trim()})` : ""}`,
      valor: Number(valor) || 0,
    });
    setTrocandoValor(null);
  }
  const porQuilo = useRecurso("por-quilo");
  function adicionarComPreco(item, valor) {
    const linha = linhaComPreco(item, valor);
    setPedido((atual) => ({ ...atual, [linha.nome]: { ...linha, qtd: (atual[linha.nome]?.qtd || 0) + 1 } }));
    setPrecificando(null);
  }

  function adicionarPesado(item, kg) {
    const linha = linhaPesada(item, kg);
    setPedido((atual) => ({ ...atual, [linha.nome]: { ...linha, qtd: (atual[linha.nome]?.qtd || 0) + 1 } }));
    setPesando(null);
  }

  function adicionarItem(item) {
    setPedido((pedidoAtual) => {
      const itemAtual = pedidoAtual[item.nome];

      return {
        ...pedidoAtual,
        [item.nome]: {
          produtoId: item.id,
          nome: item.nome,
          preco: item.preco,
          qtd: itemAtual ? itemAtual.qtd + 1 : 1,
        },
      };
    });
  }

  function limparPedido() {
    setPedido({});
    setNomeCliente("");
    setNomeClienteInput("");
    setDadosEntrega(null);
  }

  // Balcão sem nome: pergunta para quem é antes de salvar (para chamar quem veio buscar).
  function salvarComNome(nome) {
    setEditandoNomeCliente(false);
    setNomeCliente(nome);
    void salvarPedidoViagem(nome);
  }

  function mostrarNotificacao(texto) {
    setNotificacao(texto);

    setTimeout(() => {
      setNotificacao("");
    }, 2500);
  }

  const itensPedido = Object.values(pedido).sort((a, b) => {
    if (a.preco !== b.preco) {
      return a.preco - b.preco;
    }

    return a.nome.localeCompare(b.nome);
  });

  const total = itensPedido.reduce((soma, item) => {
    return soma + item.preco * item.qtd;
  }, 0);

  const totalItens = itensPedido.reduce((soma, item) => {
    return soma + item.qtd;
  }, 0);

  function formatarMoeda(valor) {
    return Number(valor).toFixed(2).replace(".", ",");
  }

  // ✅ CORREÇÃO BUG 2: função de baixar estoque adicionada
  async function baixarEstoque(itens) {
    try {
      for (const item of itens) {
        if (!item.produtoId) continue;

        // Contando por sabor, quem baixa é a linha do sabor escolhido (suco__morango), não a do suco.
        const idEstoque = idEstoqueDoItem(item, (produtos || []).find((x) => x.id === item.produtoId), porSabor);
        const estoqueRef = doc(db, ...L(), "estoque", idEstoque);
        const estoqueSnap = await getDoc(estoqueRef);

        if (!estoqueSnap.exists()) continue;

        const quantidadeAtual = Number(estoqueSnap.data().quantidade || 0);
        const quantidadePedida = Number(item.qtd || 0) * (Number(item.pesoKg) > 0 ? Number(item.pesoKg) : 1);
        const novaQuantidade = Math.max(0, quantidadeAtual - quantidadePedida);

        await setDoc(
          estoqueRef,
          {
            quantidade: novaQuantidade,
            atualizadoEm: new Date().toISOString(),
          },
          { merge: true }
        );

        if (novaQuantidade === 0 && quantidadeAtual > 0) {
          await addDoc(collection(db, ...L(), "notificacoes"), {
            tipo: "estoque",
            mensagem: `${item.nome} acabou no estoque`,
            produtoId: item.produtoId,
            produto: item.nome,
            lida: false,
            horario: new Date().toISOString(),
            criadoEm: serverTimestamp(),
          });
        }
      }
    } catch {
      avisarErro("O pedido foi feito, mas o estoque não baixou. Confira a quantidade do dia.");
    }
  }

  async function imprimirViagem(p) {
    const html = gerarComandaHTML({
      // Entrega já tem número curto (o que o cliente recebe); o código comprido do Firebase vira 1, 2, 3...
      numeroPedido: String(p.numero || "").length > 12 ? await numeroDoPedido(p.numero) : p.numero,
      titulo: p.titulo || "PARA VIAGEM",
      cliente: p.cliente,
      itens: p.itens,
      total: p.total,
      ...(p.observacoes ? { observacoes: p.observacoes } : {}),
      config: configImpressora,
    });
    // Comanda para a cozinha preparar; a conta do cliente sai pelos Pedidos, no balcão.
    return imprimir(html, configImpressora.larguraPapel, { destino: "cozinha" });
  }

  async function confirmarImpressaoCozinha() {
    const p = paraImprimir;
    setParaImprimir(null);
    if (!p) return;
    const abriu = await imprimirViagem(p);
    if (!abriu) mostrarNotificacao("O celular bloqueou a janela de impressão. Libere as janelas (pop-ups) do site e tente de novo.");
    else if (p.voltar) voltarParaOPedido();
  }

  function abrirDadosEntrega() {
    if (itensPedido.length === 0) {
      mostrarNotificacao("Adicione pelo menos 1 item antes de salvar.");
      return;
    }
    setDadosEntrega((d) => d ? { ...d, aberto: true } : {
      aberto: true,
      cliente: nomeCliente,
      telefone: "",
      endereco: "",
      referencia: "",
      taxa: entregaCfg.taxa ? moeda(entregaCfg.taxa) : "",
      pagamento: "",
      troco: "",
      obs: "",
      erro: "",
    });
  }

  async function salvarPedidoEntrega() {
    const d = dadosEntrega;
    const cliente = d.cliente.trim();
    const telefone = soDigitos(d.telefone);
    const endereco = d.endereco.trim();
    const erro = !cliente
      ? "Coloque o nome do cliente."
      : telefone.length < 8
        ? "Coloque o telefone ou WhatsApp do cliente."
        : endereco.length < 5
          ? "Coloque o endereço da entrega."
          : !d.pagamento
            ? "Escolha como o cliente vai pagar."
            : "";
    if (erro) return setDadosEntrega({ ...d, erro });

    const taxaEntrega = numeroDe(d.taxa);
    const subtotal = Math.round(total * 100) / 100;
    const totalComTaxa = Math.round((subtotal + taxaEntrega) * 100) / 100;
    const trocoNum = numeroDe(d.troco);
    const troco = d.pagamento === "Dinheiro" && trocoNum > totalComTaxa ? trocoNum : null;
    const agora = Date.now();
    const numero = agora.toString(36).slice(-4).toUpperCase();
    const referencia = d.referencia.trim();
    const obs = d.obs.trim();
    const dadosPedido = {
      // Quem lançou: o aparelho recebe o aviso de "pronto"; o nome aparece para a cozinha.
      por: meuAparelho(),
      porNome: meuNome(),
      idLocal: agora,
      tipo: "entrega",
      modo: "entrega",
      origem: "manual",
      numero,
      titulo: `Entrega #${numero} - ${cliente}`,
      cliente,
      telefone,
      endereco,
      referencia,
      pagamento: d.pagamento,
      troco,
      obs,
      itens: itensPedido,
      subtotal,
      taxaEntrega,
      total: totalComTaxa,
      totalItens,
      status: "aberto",
      salvoEm: new Date(agora).toISOString(),
      criadoEm: serverTimestamp(),
    };
    setDadosEntrega({ ...d, erro: "", salvando: true });
    try {
      await addDoc(collection(db, ...L(), "pedidos"), dadosPedido);
      registrar({ area: "pedidos", acao: dadosPedido.tipo === "entrega" ? "Pedido de entrega" : "Pedido no balcão", texto: `${dadosPedido.titulo || dadosPedido.cliente || "Balcão"}: ${(dadosPedido.itens || []).map(textoDoItem).join(", ")}`, valor: dadosPedido.total || 0 });
      await baixarEstoque(itensPedido);
      await addDoc(collection(db, ...L(), "notificacoes"), {
        tipo: "pedido",
        equipe: true,
        mensagem: `Nova entrega #${numero} - ${cliente}`,
        total: totalComTaxa,
        totalItens,
        horario: new Date().toISOString(),
        criadoEm: serverTimestamp(),
      });
      setPedido({});
      setNomeCliente("");
      setNomeClienteInput("");
      setDadosEntrega(null);
      mostrarNotificacao(`Entrega #${numero} salva!`);
      if (configImpressora.habilitada && imprimirLigado) {
        const observacoes = [
          `Tel: ${telefone}`,
          `Entrega: ${endereco}${referencia ? ` (ref.: ${referencia})` : ""}`,
          `Pagamento na entrega: ${d.pagamento}${troco ? ` - troco para R$ ${moeda(troco)}` : ""}`,
          taxaEntrega ? `Taxa de entrega: R$ ${moeda(taxaEntrega)}` : "",
          obs ? `Obs: ${obs}` : "",
        ].filter(Boolean).join(" | ");
        const p = { itens: itensPedido, total: totalComTaxa, cliente, numero, titulo: "ENTREGA", observacoes };
        const impresso = modoComanda === "sozinho" ? await imprimirViagem(p) : false;
        if (!impresso && modoComanda !== "nao") setParaImprimir(p);
      }
    } catch (e) {
      console.error("Erro ao salvar entrega:", e);
      setDadosEntrega((x) => x && { ...x, salvando: false, erro: "Não foi possível salvar. Confira a internet e tente de novo." });
    }
  }

  // Terminou de mexer num pedido já salvo: volta para a tela do balcão, com ele aberto.
  const voltarParaOPedido = () =>
    navigate(
      editandoPedido
        ? `/balcao?aba=${editandoPedido.dados?.tipo === "entrega" ? "entrega" : "balcao"}&pedido=${encodeURIComponent(editandoPedido.id)}`
        : "/pedidos"
    );

  const salvar = () => (editandoPedido ? salvarEdicao() : ehEntrega ? abrirDadosEntrega() : salvarPedidoViagem());

  /** Salva a alteração do pedido e manda para a cozinha só o que mudou (acréscimo ou cancelamento). */
  async function salvarEdicao() {
    if (itensPedido.length === 0) {
      mostrarNotificacao("O pedido precisa de pelo menos 1 item. Para cancelar o pedido, use a tela Pedidos.");
      return;
    }
    if (salvandoViagemRef.current) return;
    salvandoViagemRef.current = true;
    setTimeout(() => { salvandoViagemRef.current = false; }, 2500);
    const { id: pid, dados: d } = editandoPedido;
    const dif = diferenca(d.itens || [], itensPedido);
    const entrou = dif.filter((i) => i.qtd > 0);
    const saiu = dif.filter((i) => i.qtd < 0).map((i) => ({ ...i, qtd: -i.qtd }));
    const ehEnt = d.tipo === "entrega";
    const nome = String(nomeCliente || "").trim();
    const sub = Math.round(total * 100) / 100;
    const novoTotal = ehEnt ? Math.round((sub + Number(d.taxaEntrega || 0)) * 100) / 100 : sub;
    const patch = {
      itens: itensPedido,
      totalItens,
      total: novoTotal,
      ...(ehEnt ? { subtotal: sub } : { cliente: nome, titulo: nome ? `Pedido Viagem - ${nome}` : "Pedido Viagem" }),
      editadoEm: new Date().toISOString(),
      // Guarda o que mudou neste pedido. Antes a alteração era calculada na hora de salvar e
      // sumia: quem fechasse o aviso de imprimir ficava sem jeito de mandar para a cozinha. Agora
      // fica gravada e dá para reenviar pela tela Pedidos, quantas vezes precisar.
      ...(entrou.length || saiu.length ? { ultimaAlteracao: { entrou, saiu, em: new Date().toISOString() } } : {}),
    };
    try {
      await updateDoc(doc(db, ...L(), "pedidos", pid), patch);
      const mudou = [...entrou.map((i) => `+ ${textoDoItem(i)}`), ...saiu.map((i) => `− ${textoDoItem(i)}`)];
      registrar({ area: "pedidos", acao: "Alterou o pedido", texto: `${d.titulo || d.cliente || "Balcão"}: ${mudou.join(", ") || "sem mudança nos itens"}`, valor: novoTotal });
      if (entrou.length) await baixarEstoque(entrou);
      setPedido({});
      setNomeCliente("");
      setEditandoPedido(null);
      mostrarNotificacao("Pedido alterado!");
      if (mudou.length && configImpressora.habilitada && imprimirLigado) {
        const cancelar = saiu.map((i) => `${i.qtd}x ${i.nome}`).join(", ");
        const p = {
          itens: entrou,
          total: totalDe(entrou),
          cliente: ehEnt ? d.cliente : nome,
          numero: ehEnt ? d.numero : pid,
          titulo: `${ehEnt ? "ENTREGA" : "PARA VIAGEM"} · ${entrou.length ? "ACRÉSCIMO" : "CANCELAMENTO"}`,
          observacoes: cancelar ? `CANCELAR: ${cancelar}` : "Acrescentado neste pedido.",
          voltar: true,
        };
        const impresso = modoComanda === "sozinho" ? await imprimirViagem(p) : false;
        if (!impresso && modoComanda !== "nao") return setParaImprimir(p);
      }
      voltarParaOPedido();
    } catch (e) {
      console.error("Erro ao alterar pedido:", e);
      mostrarNotificacao("Não foi possível salvar a alteração. Confira a internet e tente de novo.");
    }
  }

  /** Balcão acumulado: soma esta viagem no pedido de balcão aberto (ou abre um) e imprime só ela. */
  async function salvarNoAcumulado(nomeCliente) {
    if (salvandoViagemRef.current) return;
    salvandoViagemRef.current = true;
    setTimeout(() => { salvandoViagemRef.current = false; }, 2500);
    const ref = doc(db, ...L(), "pedidos", ID_BALCAO_ACUMULADO);
    const agora = new Date().toISOString();
    const viagem = { em: agora, ...(nomeCliente ? { cliente: nomeCliente } : {}), itens: itensPedido, total: Math.round(total * 100) / 100 };
    const aberto = acumulado && Array.isArray(acumulado.itens);
    const numero = (aberto ? Number(acumulado.viagens || 1) : 0) + 1;
    try {
      if (aberto) {
        const itens = liquidar([...(acumulado.itens || []), ...itensPedido]);
        await updateDoc(ref, {
          itens,
          total: Math.round(totalDe(itens) * 100) / 100,
          totalItens: itens.reduce((a, i) => a + Number(i.qtd || 0), 0),
          viagens: numero,
          lancamentos: [...(Array.isArray(acumulado.lancamentos) ? acumulado.lancamentos : []), viagem],
          status: "aberto",
          editadoEm: agora,
        });
      } else {
        await setDoc(ref, {
          idLocal: Date.now(),
          tipo: "viagem",
          acumulado: true,
          cliente: "",
          titulo: "Balcão (acumulado)",
          itens: liquidar(itensPedido),
          total: viagem.total,
          totalItens,
          viagens: 1,
          lancamentos: [viagem],
          status: "aberto",
          salvoEm: agora,
          criadoEm: serverTimestamp(),
        });
      }
      const n = aberto ? numero : 1;
      registrar({ area: "pedidos", acao: "Pedido no balcão", texto: `Viagem ${n}${nomeCliente ? ` (${nomeCliente})` : ""}: ${itensPedido.map(textoDoItem).join(", ")}`, valor: viagem.total });
      await baixarEstoque(itensPedido);
      setPedido({});
      setNomeCliente("");
      setNomeClienteInput("");
      mostrarNotificacao(`Viagem ${n} lançada no balcão!`);
      if (configImpressora.habilitada && imprimirLigado) {
        const p = { itens: itensPedido, total: viagem.total, cliente: nomeCliente, numero: n, titulo: `PARA VIAGEM · ${n}ª DO BALCÃO` };
        const impresso = modoComanda === "sozinho" ? await imprimirViagem(p) : false;
        if (!impresso && modoComanda !== "nao") setParaImprimir(p);
      }
    } catch (erro) {
      console.error("Erro ao lançar no balcão acumulado:", erro);
      mostrarNotificacao("Não foi possível salvar. Confira a internet e tente de novo.");
    }
  }

  async function salvarPedidoViagem(nomeInformado) {
    if (itensPedido.length === 0) {
      mostrarNotificacao("Adicione pelo menos 1 item antes de salvar.");
      return;
    }
    const nomeCliente = String(nomeInformado ?? nomeClienteAtual).trim();
    if (acumular) return salvarNoAcumulado(nomeCliente);
    if (!nomeCliente && nomeInformado === undefined) {
      setNomeClienteInput("");
      setEditandoNomeCliente(true);
      return;
    }
    // Dois toques seguidos lançavam o pedido duas vezes.
    if (salvandoViagemRef.current) return;
    salvandoViagemRef.current = true;
    setTimeout(() => { salvandoViagemRef.current = false; }, 2500);

    const idPedido = Date.now();

    const tituloViagem = nomeCliente
      ? `Pedido Viagem - ${nomeCliente}`
      : "Pedido Viagem";

    const dadosPedido = {
      // Quem lançou: o aparelho recebe o aviso de "pronto"; o nome aparece para a cozinha.
      por: meuAparelho(),
      porNome: meuNome(),
      idLocal: idPedido,
      tipo: "viagem",
      cliente: nomeCliente,
      titulo: tituloViagem,
      itens: itensPedido,
      total,
      totalItens,
      status: "aberto",
      salvoEm: new Date().toISOString(),
      criadoEm: serverTimestamp(),
    };

    try {
      const salvo = await addDoc(collection(db, ...L(), "pedidos"), dadosPedido);
      registrar({ area: "pedidos", acao: dadosPedido.tipo === "entrega" ? "Pedido de entrega" : "Pedido no balcão", texto: `${dadosPedido.titulo || dadosPedido.cliente || "Balcão"}: ${(dadosPedido.itens || []).map(textoDoItem).join(", ")}`, valor: dadosPedido.total || 0 });

      // ✅ CORREÇÃO BUG 2: baixa estoque após salvar pedido viagem
      await baixarEstoque(itensPedido);

      await addDoc(collection(db, ...L(), "notificacoes"), {
        tipo: "pedido",
        equipe: true,
        mensagem: nomeCliente
          ? `Novo pedido viagem - ${nomeCliente}`
          : "Novo pedido viagem",
        total,
        totalItens,
        horario: new Date().toISOString(),
        criadoEm: serverTimestamp(),
      });

      setPedido({});
      setNomeCliente("");
      setNomeClienteInput("");
      mostrarNotificacao("Pedido viagem salvo com sucesso!");

      if (configImpressora.habilitada && imprimirLigado) {
        const p = { itens: itensPedido, total, cliente: nomeCliente, numero: salvo.id };
        // "Imprimir automaticamente" ligado na configuração: tenta direto; se o celular bloquear, pergunta.
        const impresso = modoComanda === "sozinho" ? await imprimirViagem(p) : false;
        if (!impresso && modoComanda !== "nao") setParaImprimir(p);
      }
    } catch (erro) {
      console.error("Erro ao salvar pedido viagem:", erro);
      mostrarNotificacao("Erro ao salvar no Firebase.");
    }
  }

  return (
    <div className="mesa-page vg-pagina">
      {notificacao && <div className="toast">✅ {notificacao}</div>}

      {editandoNomeCliente && (
        <div className="modal-overlay">
          <form
            className="modal-card"
            onSubmit={(e) => {
              e.preventDefault();
              if (nomeClienteInput.trim()) salvarComNome(nomeClienteInput.trim());
            }}
          >
            <div className="modal-icon">🛍️</div>
            <h2>Para quem é o pedido?</h2>
            <p>O nome sai na comanda e aparece em Pedidos, para chamar quem veio buscar.</p>
            <input
              className="input-cliente-mesa"
              type="text"
              placeholder="Nome do cliente"
              value={nomeClienteInput}
              onChange={(e) => setNomeClienteInput(e.target.value)}
              autoFocus
            />
            <div className="modal-acoes">
              <button type="button" className="modal-btn cancelar" onClick={() => setEditandoNomeCliente(false)}>
                Voltar
              </button>
              <button type="button" className="modal-btn secundario" onClick={() => salvarComNome("")}>
                Salvar sem nome
              </button>
              <button type="submit" className="modal-btn confirmar" disabled={!nomeClienteInput.trim()}>
                Salvar pedido
              </button>
            </div>
          </form>
        </div>
      )}

      {dadosEntrega?.aberto && (() => {
        const d = dadosEntrega;
        const muda = (campo) => (e) => setDadosEntrega({ ...d, [campo]: e.target.value, erro: "" });
        const taxa = numeroDe(d.taxa);
        return (
          <div className="modal-overlay" onClick={() => !d.salvando && setDadosEntrega({ ...d, aberto: false })}>
            <div className="modal-card entrega-dados" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Dados da entrega">
              <h2>🛵 Dados da entrega</h2>
              <label>Nome do cliente<input value={d.cliente} onChange={muda("cliente")} maxLength={60} autoFocus /></label>
              <label>Telefone / WhatsApp<input value={d.telefone} onChange={muda("telefone")} inputMode="tel" maxLength={20} placeholder="(81) 9 9999-9999" /></label>
              <label>Endereço (rua, número e bairro)<input value={d.endereco} onChange={muda("endereco")} maxLength={140} /></label>
              <label>Ponto de referência (opcional)<input value={d.referencia} onChange={muda("referencia")} maxLength={100} /></label>
              <label>Taxa de entrega (R$)<input value={d.taxa} onChange={muda("taxa")} inputMode="decimal" placeholder="0,00" /></label>
              <div className="entrega-pagamento" role="radiogroup" aria-label="Pagamento na entrega">
                {PAGAMENTOS.map((f) => (
                  <button type="button" key={f} className={d.pagamento === f ? "ativo" : ""} aria-pressed={d.pagamento === f} onClick={() => setDadosEntrega({ ...d, pagamento: f, erro: "" })}>
                    {f}
                  </button>
                ))}
              </div>
              {d.pagamento === "Dinheiro" && (
                <label>Troco para quanto? (opcional)<input value={d.troco} onChange={muda("troco")} inputMode="decimal" placeholder="Ex.: 100" /></label>
              )}
              <label>Observação (opcional)<input value={d.obs} onChange={muda("obs")} maxLength={200} /></label>
              <div className="entrega-totais">
                <span>Itens</span><strong>R$ {moeda(total)}</strong>
                <span>Entrega</span><strong>R$ {moeda(taxa)}</strong>
                <span>Total</span><strong>R$ {moeda(total + taxa)}</strong>
              </div>
              {d.erro && <p className="entrega-erro">{d.erro}</p>}
              <div className="modal-acoes">
                <button type="button" className="modal-btn cancelar" onClick={() => setDadosEntrega({ ...d, aberto: false })}>
                  Voltar
                </button>
                <button type="button" className="modal-btn confirmar" disabled={d.salvando} onClick={salvarPedidoEntrega} data-atalho="F8">
                  {d.salvando ? <><span className="girando" aria-hidden="true" />Salvando…</> : "Salvar entrega"}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {paraImprimir && (
        <div className="modal-overlay">
          <div className="modal-card">
            <div className="modal-icon">🖨️</div>
            <h2>{paraImprimir.voltar ? "Pedido alterado" : paraImprimir.titulo === "ENTREGA" ? "Entrega salva" : "Pedido viagem salvo"}</h2>
            <p>{`Imprimir ${paraImprimir.itens.reduce((s, i) => s + Number(i.qtd || 0), 0)} item(ns) na cozinha?`}</p>
            <div className="modal-acoes">
              <button type="button" className="modal-btn cancelar" onClick={() => { const v = paraImprimir?.voltar; setParaImprimir(null); if (v) voltarParaOPedido(); }}>
                Agora não
              </button>
              <button type="button" className="modal-btn confirmar" onClick={confirmarImpressaoCozinha} data-atalho="F1">
                Imprimir na cozinha
              </button>
            </div>
          </div>
        </div>
      )}

      {topo || (
        <Link className="voltar" to="/">
          ← Voltar
        </Link>
      )}

      <div className="vg-lado">
      <div className="mesa-topo">
        <div>
          <span>Pedido</span>

          <div className="mesa-titulo-cliente">
            <h1>
              {editandoPedido ? "Editando " : ""}
              {editandoPedido?.dados?.tipo === "entrega" || ehEntrega ? "Entrega" : "Viagem"}
              {editandoPedido?.dados?.tipo === "entrega" ? ` - ${editandoPedido.dados.cliente || ""}` : nomeCliente ? ` - ${nomeCliente}` : ""}
            </h1>

          </div>
          {!ehEntrega && editandoPedido?.dados?.tipo !== "entrega" && (
            <input
              className="input-cliente-mesa viagem-nome"
              type="text"
              placeholder="Nome de quem vai buscar"
              aria-label="Nome do cliente"
              value={nomeCliente}
              onChange={(e) => setNomeCliente(e.target.value)}
              maxLength={40}
            />
          )}
        </div>

        <div className="mesa-total">
          <span>Total atual</span>
          <strong>R$ {formatarMoeda(total)}</strong>
        </div>
      </div>

      <div className="acoes-mesa">
        <button className="btn-verde" onClick={salvar} data-atalho="F8">
          {editandoPedido ? "Salvar alteração" : ehEntrega ? "Continuar para a entrega" : "Salvar pedido viagem"}
        </button>

        <button className="btn-cinza" onClick={editandoPedido ? voltarParaOPedido : limparPedido}>
          {editandoPedido ? "Cancelar edição" : "Limpar pedido"}
        </button>
      </div>

      {itensPedido.length > 0 && (
        <div className="resumo-pedido">
          <h3>Pedido atual</h3>

          {itensPedido.map((item) => (
            <div className="resumo-linha resumo-linha-editavel" key={item.nome}>
              <span className="item-partes">
                <span className="item-nome">{item.qtd}x {partesDoItem(item).nome}</span>
                {partesDoItem(item).detalhes.map((d, k) => <span key={k} className="item-det">{d}</span>)}
                {item.montagem && produtoPorId(item.produtoId) && (
                  <button type="button" className="resumo-editar" onClick={() => editarLinha(item)}>
                    ✏️ Editar
                  </button>
                )}
                <button type="button" className="resumo-editar" onClick={() => setTrocandoValor(item)}>
                  💲 Trocar valor
                </button>
              </span>

              <strong>R$ {formatarMoeda(item.preco * item.qtd)}</strong>

              <div className="contador resumo-contador">
                <button onClick={() => ajustarItemPedido(item.nome, -1)}>-</button>
                <span>{item.qtd}</span>
                <button onClick={() => ajustarItemPedido(item.nome, 1)}>+</button>
              </div>
            </div>
          ))}
        </div>
      )}

      </div>

      <h2 className="titulo-secao">Adicionar pedido</h2>

      {montando && (
        <MontarPrato
          podeTrocarValor
          key={editando || "novo"}
          produto={montando}
          foto={fotos[montando.id] || null}
          fotos={fotos}
          bebidas={editando ? [] : sugestoesBebida(produtos)}
          permitirOutros
          inicial={editando ? pedido[editando]?.montagem : null}
          textoBotao={editando ? "Salvar alteração" : "Adicionar"}
          onAdicionar={adicionarMontado}
          onFechar={() => { setMontando(null); setEditando(null); }}
        />
      )}

      {perguntar && (
        <PratoNoPedido
          produto={perguntar}
          linhas={linhasDoProduto(perguntar.id)}
          onEditar={editarLinha}
          onMaisUm={() => { setEditando(null); setMontando(perguntar); setPerguntar(null); }}
          onFechar={() => setPerguntar(null)}
          noPedido="neste pedido"
        />
      )}

      {produtos.length === 0 ? (
        <div className="card-principal">
          <h2>Nenhum produto para hoje</h2>
          <p>Cadastre em Produtos ou ligue os pratos em Cardápio de hoje.</p>
        </div>
      ) : (
        <PedidoRapido
          categorias={produtos}
          emoji={emojiCategoria}
          montar={montarLigado}
          contagem={(item) => itensPedido.filter((p) => p.produtoId === item.id).reduce((s, p) => s + p.qtd, 0)}
          onTocar={tocarItem}
          fotos={fotos}
        />
      )}
      {pesando && <PesarItem item={pesando} onFechar={() => setPesando(null)} onConfirmar={(kg) => adicionarPesado(pesando, kg)} />}
      {precificando && <PrecoNaHora item={precificando} onFechar={() => setPrecificando(null)} onConfirmar={(v) => adicionarComPreco(precificando, v)} />}
      {trocandoValor && (
        <TrocarValor
          item={trocandoValor}
          onFechar={() => setTrocandoValor(null)}
          onConfirmar={(v, nota) => salvarTrocaDeValor(trocandoValor, v, nota)}
        />
      )}

      {totalItens > 0 && (
        <div className="barra-pedido">
          <div>
            <strong>{totalItens} itens</strong>
            <span>R$ {formatarMoeda(total)}</span>
          </div>

          <button onClick={salvar}>{ehEntrega ? "Continuar" : "Salvar Pedido"}</button>
        </div>
      )}
    </div>
  );
}

export default Viagem;