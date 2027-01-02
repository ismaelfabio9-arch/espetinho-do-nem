import { L, MULTI } from "../../loja";
import { mesasApi } from "../../tenant";
import { textoDasMudancas, entrouPrato } from "../../utils/mudancasComanda";
import { useEffect, useRef, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  collection,
  addDoc,
  serverTimestamp,
  onSnapshot,
  query,
  where,
  getDocs,
  deleteDoc,
  doc,
  setDoc,
  getDoc,
  writeBatch,
} from "../../firestore";
import { auth, db } from "../../firebase";
import { ordenarGruposPorCategoria, salvarOrdemPorNomes } from "../../utils/categorias";
import { disponivelAgora, useMinuto } from "../../utils/horario";
import { ordenarItensCategoria, moverItemCategoria } from "../../utils/produtosOrdem";
import { modoDaComanda, useConfigImpressora } from "../../hooks/useConfigImpressora";
import {
  gerarComandaHTML,
  gerarComprovanteHTML,
  imprimir,
} from "../../utils/print";
import { numeroDoPedido } from "../../utils/numeroPedido";
import "../../styles/Garcom/MesaDetalhe.css";
import PedidoRapido from "../../components/PedidoRapido";
import PesarItem, { PrecoNaHora, TrocarValor, linhaAjustada, linhaComPreco, linhaPesada } from "../../components/PesarItem";
import MontarPrato from "../../components/MontarPrato";
import PratoNoPedido from "../../components/PratoNoPedido";
import { totalNoCartao, useTaxas } from "../../utils/taxas";
import { contaDaMesa, coverAgora, linhasExtras } from "../../utils/taxasMesa";
import { useServicoCover } from "../../utils/useServicoCover";
import { useRecurso } from "../../recursos";
import ContaParcial from "../../components/ContaParcial";
import { diferenca, liquidar, qtdTotal, textoDoDesconto, totalDe, valorDoDesconto } from "../../utils/itensMesa";
import { useComSenha } from "../../components/SenhaDona";
import FormasPagamento, { FORMAS, moeda as moedaFP, resolverPartes } from "../../components/FormasPagamento";
import { ajustarPartes, falta as faltaDaConta, textoPagamentos, totalPago as totalPagoMesa } from "../../utils/conta";
import { MONTAGEM_ALMOCO, detalhesMontagem, nomeMeioAMeio, textoDoItem, emojiCategoria, pratosSemMontagem, sugestoesBebida, abreEscolha, comMeioAMeio } from "../../utils/montagem";
import { baixarInsumos } from "../../utils/insumos";
import { meuAparelho } from "../../utils/sons";
import { meuNome } from "../../utils/quemSou";
import { MOTIVOS_PEDIDO, registrar } from "../../utils/registro";
import { avisarErro } from "../../utils/aviso";
import { registrarOcorrencia } from "../../utils/ocorrencias";
import { useFotos } from "../../utils/fotos";
import { quemFez } from "../../utils/registro";
import { descontoComSobra } from "../../utils/descontoSobra";
import QuemSou from "../../components/QuemSou";



/** Quem pediu o item pelo QR Code ("" = lançado pelo garçom, sem nome). */
const donoDoItem = (item) => {
  const nome = String(item?.cliente || "").trim();
  return nome && nome.toLowerCase() !== "cliente" ? nome : "";
};

const MARCA_VIAGEM = " (p/ viagem)";

function MesaDetalhe() {
  const { id } = useParams();
  const navigate = useNavigate();
  const alterouTimer = useRef(null);
  const mudancas = useRef([]);
  // Tirar algo já salvo na comanda pede o motivo (vai para o registro da dona).
  const salvandoRef = useRef(false);
  // Comanda da mesa como estava antes de mexer (acrescentar, tirar, trocar): ao fechar, imprime só a diferença.
  const antesDaAlteracao = useRef(null);
  const [salvandoPedido, setSalvandoPedido] = useState(false);
  const [pedirMotivo, setPedirMotivo] = useState(null); // { nome, preco, detalhes, fazer(motivo) }
  const [motivoOutro, setMotivoOutro] = useState("");
  const [motivoEscolhido, setMotivoEscolhido] = useState("");
  const fotos = useFotos(useRecurso("fotos"));
  // Função por loja (pedido do Chef Baguette): depois de salvar o pedido, volta para o Painel.
  const voltarAoSalvar = useRecurso("voltar-ao-salvar");
  const dinheiroCompleto = useRecurso("dinheiro-completo");
  const voltarAoPainel = () => setTimeout(() => navigate("/"), 700);

  const [produtos, setProdutos] = useState([]);
  const [categoriaOrganizando, setCategoriaOrganizando] = useState("");
  const [organizandoCategorias, setOrganizandoCategorias] = useState(false);
  const [pedido, setPedido] = useState({});
  const [pedidoMesa, setPedidoMesa] = useState(null);
  const [pedidoMesaId, setPedidoMesaId] = useState(null);
  const [todosPedidosIds, setTodosPedidosIds] = useState([]); // ✅ CORREÇÃO BUG 4
  // Quem está atendendo esta mesa: vem carimbado em cada pedido (porNome). O primeiro da lista é
  // quem abriu a mesa, ou seja, o responsável por ela.
  const [atendentesMesa, setAtendentesMesa] = useState([]);
  const atendenteLigado = useRecurso("atendente-mesa");
  const juntarNomes = (ns) => (ns.length > 1 ? `${ns.slice(0, -1).join(", ")} e ${ns[ns.length - 1]}` : ns[0] || "");
  const [mostrarPedidoMesa, setMostrarPedidoMesa] = useState(false);
  const [nomeCliente, setNomeCliente] = useState("");
  // Partes da conta já pagas (mesas/<n>.pagamentos) e a janela da conta parcial.
  const [pagamentosMesa, setPagamentosMesa] = useState([]);
  // Desconto na conta da mesa (mesas/<n>.desconto): { tipo: "pct" | "valor", valor, motivo }.
  const [descontoMesa, setDescontoMesa] = useState(null);
  const [janelaConta, setJanelaConta] = useState(false);
  // Serviço e cover desta conta. pessoas: o cover é por pessoa. null = ninguém contou ainda, e aí
  // vale 1 — ver contaDaMesa. Zero só quando alguém baixou de propósito.
  const [pessoas, setPessoas] = useState(null);
  const [semServico, setSemServico] = useState(false);
  const [semCover, setSemCover] = useState(false);
  const [janelaDesconto, setJanelaDesconto] = useState(null);
  const [pedirSenha, janelaSenha] = useComSenha();
  const [contaParcial, setContaParcial] = useState(false);
  // Trocar de mesa (lançou na mesa errada): { numero, erro, indo, ocupada }.
  const [trocarMesa, setTrocarMesa] = useState(null);
  // Passar a mesa inteira para o balcão (o cliente sentou e resolveu levar, ou esperar em pé).
  const [irBalcao, setIrBalcao] = useState(null);
  const [nomeClienteInput, setNomeClienteInput] = useState("");
  const [editandoNomeCliente, setEditandoNomeCliente] = useState(false);
  const [notificacao, setNotificacao] = useState("");
  const [encerrando, setEncerrando] = useState(false);
  const [mostrarModalEncerrarMesa, setMostrarModalEncerrarMesa] = useState(false);
  // Cortesia da casa e fiado: pedido de uma loja só (Central da Loja no Admin).
  // Pedido da Chef Baguette: cada botão de dinheiro no seu lugar, fora da janela "Conta". Nas
  // outras lojas fica desligada, e a tela segue com os dois botões e a janela.
  const botoesSoltos = useRecurso("botoes-soltos");
  const cortesiaLigada = useRecurso("cortesia");
  const fiadoLigado = useRecurso("fiado");
  const entregadorLigado = useRecurso("conta-entregador");
  const [pedindoFiado, setPedindoFiado] = useState(false);
  const [nomeFiado, setNomeFiado] = useState("");
  const [pedindoEntregador, setPedindoEntregador] = useState(false);
  const [nomeEntregador, setNomeEntregador] = useState("");
  const [confirmaCortesia, setConfirmaCortesia] = useState(false);
  const [categoriasDocs, setCategoriasDocs] = useState([]);
  const minuto = useMinuto();
  const [etapaEncerrar, setEtapaEncerrar] = useState("opcoes"); // opcoes | pagamento | pixqr
  // Pix pelo QR Code (paggpix), com divisão da conta.
  // { etapa: "escolher"|"cobrando", modo, n, livres:[], shares:[{valor,pixId,payload,img,cobrar,taxa,pago,carregando,erro}], atual }
  const [pixQr, setPixQr] = useState(null);
  // Formas de pagamento ao encerrar (pode ser mais de uma): { Pix: "30,00", Dinheiro: "50,00" }
  const [partesEncerrar, setPartesEncerrar] = useState({});
  // Taxas da maquininha (Configurações): o valor no cartão já vem calculado para o garçom.
  const taxas = useTaxas();
  const servicoCover = useServicoCover();
  // Pedido rápido (almoço): prato com montagem aberto na janela, e o modo antigo para organizar.
  const [montando, setMontando] = useState(null);
  // Prato que já está no pedido atual: pergunta se edita ou acrescenta mais um.
  const [perguntar, setPerguntar] = useState(null);
  const [editando, setEditando] = useState(null); // nome da linha do pedido que está sendo editada
  // Prato já salvo na comanda sendo editado (pelo "Ver pedido"): o nome da linha na comanda.
  const [editandoSalvo, setEditandoSalvo] = useState(null);
  // Saiu diferente: a cozinha errou e o cliente ficou com o prato. { nome } enquanto escolhe o que saiu; depois { nome, prato } pede o motivo.
  const [saiuDif, setSaiuDif] = useState(null);
  const [saiuMotivo, setSaiuMotivo] = useState("");
  const [organizarAberto, setOrganizarAberto] = useState(false);
  // Depois de salvar (ou de alterar o pedido em "Ver pedido"): pergunta se imprime na cozinha.
  // A janela de impressão só abre direito quando nasce de um toque, por isso o botão.
  const [paraImprimir, setParaImprimir] = useState(null); // { itens, total, alterado }
  const [alterouPedidoMesa, setAlterouPedidoMesa] = useState(false);
  const configImpressora = useConfigImpressora();
  // "perguntar" (padrão), "sozinho" ou "nao" — escolhido em Configurações → Impressora.
  const modoComanda = modoDaComanda(configImpressora);
  // Funções que a IFTech pode desligar só nesta loja (Central da Loja).
  const montarLigado = useRecurso("montar-prato");
  const imprimirLigado = useRecurso("imprimir-cozinha");

  useEffect(() => {
    const cancelar = onSnapshot(doc(db, ...L(), "mesas", String(id)), (documento) => {
      if (documento.exists()) {
        const cliente = documento.data().cliente || "";
        setNomeCliente(cliente);
        setNomeClienteInput(cliente);
        setPagamentosMesa(Array.isArray(documento.data().pagamentos) ? documento.data().pagamentos : []);
        setDescontoMesa(documento.data().desconto?.valor > 0 ? documento.data().desconto : null);
        const quantas = documento.data().pessoas;
        setPessoas(quantas === undefined || quantas === null ? null : Math.max(0, Math.floor(Number(quantas) || 0)));
        setSemServico(documento.data().semServico === true);
        setSemCover(documento.data().semCover === true);
      } else {
        setPagamentosMesa([]);
        setDescontoMesa(null);
        setPessoas(null);
        setSemServico(false);
        setSemCover(false);
        setNomeCliente("");
        setNomeClienteInput("");
      }
    });

    return () => cancelar();
  }, [id]);

  useEffect(() => {
    const cancelarCategorias = onSnapshot(collection(db, ...L(), "categorias"), (snapshot) => {
      setCategoriasDocs(
        snapshot.docs.map((d) => ({ id: d.id, ...d.data() }))
      );
    });

    return () => cancelarCategorias();
  }, []);

  useEffect(() => {
    const cancelar = onSnapshot(collection(db, ...L(), "produtos"), (snapshot) => {
      // Pizza: ganha a escolha "Meio a meio com" (montada na hora, não fica gravada no produto).
      const listaProdutos = comMeioAMeio(snapshot.docs.map((documento) => ({
        id: documento.id,
        ...documento.data(),
      })));

      // Pratos de lojas antigas ainda sem montagem: ganham o modelo de almoço (aqui e no cadastro).
      if (MULTI) {
        pratosSemMontagem(listaProdutos).forEach((p) => {
          p.montagem = MONTAGEM_ALMOCO;
          setDoc(doc(db, ...L(), "produtos", p.id), { montagem: MONTAGEM_ALMOCO }, { merge: true }).catch(() => {});
        });
      }

      // Fora do cardápio de hoje também não aparece para lançar.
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

  useEffect(() => {
    const pedidosRef = collection(db, ...L(), "pedidos");

    const consultaMesa = query(
  pedidosRef,
  where("tipo", "==", "mesa")
);

    const cancelar = onSnapshot(consultaMesa, (snapshot) => {
      if (snapshot.empty) {
        setPedidoMesa(null);
        setPedidoMesaId(null);
        setTodosPedidosIds([]); // ✅ CORREÇÃO BUG 4
        setAtendentesMesa([]);
        return;
      }

      const pedidosDaMesa = snapshot.docs
  .map((documento) => ({
    id: documento.id,
    ...documento.data(),
  }))
  .filter((pedido) => Number(pedido.mesa) === Number(id));

if (pedidosDaMesa.length === 0) {
  setPedidoMesa(null);
  setPedidoMesaId(null);
  setTodosPedidosIds([]);
  setAtendentesMesa([]);
  return;
}

      // ✅ CORREÇÃO BUG 4: guarda todos os ids, não só o primeiro
      const idsEncontrados = pedidosDaMesa.map((p) => p.id);
      setTodosPedidosIds(idsEncontrados);
      setAtendentesMesa([...new Set(pedidosDaMesa.map((x) => String(x.porNome || "").trim()).filter(Boolean))]);

      // Conta líquida: os lançamentos com os ajustes (− do que foi tirado) já descontados.
      const todosItens = liquidar(pedidosDaMesa.flatMap((pedido) => pedido.itens || []));

      const itensAgrupados = todosItens.reduce((resultado, item) => {
        const nome = item.nome;

        if (!resultado[nome]) {
          // Guarda o produto, o nome do prato e as escolhas (para editar e para o relatório/estoque).
          // eslint-disable-next-line no-unused-vars
          const { quantidade, ...resto } = item;
          resultado[nome] = {
            ...resto,
            nome: item.nome,
            preco: Number(item.preco || 0),
            qtd: 0,
          };
        }

        resultado[nome].qtd += Number(item.qtd || item.quantidade || 0);

        return resultado;
      }, {});

      const itensOrdenados = Object.values(itensAgrupados).sort((a, b) => {
        const totalA = Number(a.preco || 0) * Number(a.qtd || 0);
        const totalB = Number(b.preco || 0) * Number(b.qtd || 0);

        if (totalA !== totalB) return totalA - totalB;

        return a.nome.localeCompare(b.nome);
      });

      // O que o cliente pediu ao pedir a conta (forma, com quanto vai pagar e troco): o mais recente.
      const pedidoConta = pedidosDaMesa.map((p) => p.pedidoConta).filter(Boolean).sort((a, b) => String(b.em || "").localeCompare(String(a.em || "")))[0] || null;
      setPedidoMesa({
        id: pedidosDaMesa[0].id,
        pedidosIds: idsEncontrados,
        pedidoConta,
        tipo: "mesa",
        mesa: Number(id),
        itens: itensOrdenados,
        // Os itens como foram pedidos, sem juntar: guardam quem pediu cada um pelo QR Code
        // (para dividir a conta e para não perder o nome ao mexer na comanda).
        itensBrutos: todosItens.map((item) => ({ ...item, qtd: Number(item.qtd ?? item.quantidade ?? 0) })),
        total: itensOrdenados.reduce(
          (soma, item) => soma + Number(item.preco || 0) * Number(item.qtd || 0),
          0
        ),
        totalItens: itensOrdenados.reduce(
          (soma, item) => soma + Number(item.qtd || 0),
          0
        ),
      });

      setPedidoMesaId(pedidosDaMesa[0].id);
    });

    return () => cancelar();
  }, [id]);

  // Organizar: a ordem que a loja escolheu, sem puxar para cima a categoria que está no horário.
  const categoriasOrganizar = organizarAberto ? ordenarGruposPorCategoria(produtos, categoriasDocs) : produtos;

  function moverCategoria(indice, direcao) {
    const novoIndice = indice + direcao;
    if (novoIndice < 0 || novoIndice >= categoriasOrganizar.length) return;
    const nomes = categoriasOrganizar.map((c) => c.categoria);
    [nomes[indice], nomes[novoIndice]] = [nomes[novoIndice], nomes[indice]];
    salvarOrdemPorNomes(nomes, categoriasDocs).catch(() => mostrarNotificacao("Não deu para salvar a ordem. Tente de novo."));
  }

  const [pesando, setPesando] = useState(null); // produto vendido por quilo esperando o peso
  const [precificando, setPrecificando] = useState(null); // produto com preço a consultar esperando o valor
  const [trocandoValor, setTrocandoValor] = useState(null); // linha do pedido com o valor sendo trocado

  /**
   * Troca o valor de uma linha ainda não salva: o prato vem com algo incluso que o cliente não
   * quis, então o item sai e o preço cai. A nota vai no nome e sai na comanda da cozinha.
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
      mesa: id,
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

  /** Editar um prato que já está salvo na comanda: troca a linha e avisa a cozinha (comanda alterada). */
  function editarSalvo(item) {
    const produto = produtoPorId(item.produtoId);
    if (!produto) return;
    setMostrarPedidoMesa(false);
    setEditandoSalvo(item.nome);
    setMontando(produto);
  }

  /** A cozinha errou e o cliente ficou com o prato: marca o que saiu de verdade (o preço não muda). */
  function saiuDiferente(item) {
    const produto = produtoPorId(item.produtoId);
    if (!produto) return;
    setMostrarPedidoMesa(false);
    setSaiuMotivo("");
    setSaiuDif({ nome: item.nome });
    setMontando(produto);
  }

  async function confirmarSaiuDiferente(motivo) {
    const { nome, prato } = saiuDif;
    setSaiuDif(null);
    const antigo = itensMesa.find((i) => i.nome === nome);
    const antes = detalhesMontagem(antigo?.saiuDiferente?.pedido || antigo?.montagem);
    const depois = detalhesMontagem(prato.montagem);
    const novos = itensBrutosMesa.map((i) =>
      i.nome === nome ? { ...i, montagem: prato.montagem, saiuDiferente: { pedido: i.saiuDiferente?.pedido || i.montagem || null, motivo, em: new Date().toISOString() } } : { ...i }
    );
    await atualizarPedidoMesa(novos);
    const nomeBase = antigo?.nomeBase || String(nome).split(" — ")[0];
    const pediu = antes.filter((x) => !depois.includes(x));
    const saiu = depois.filter((x) => !antes.includes(x));
    const trocas = pediu.length && saiu.length ? `pediu ${pediu.join(", ")}, saiu ${saiu.join(", ")}` : saiu.length ? `acrescentou ${saiu.join(", ")}` : `tirou ${pediu.join(", ") || "nada"}`;
    registrarOcorrencia({ tipo: "saiuDiferente", texto: `${nomeBase}: ${trocas}`, motivo, mesa: id, valor: Number(antigo?.preco || 0) });
    registrar({ area: "pedidos", acao: "Saiu diferente (cliente ficou)", mesa: id, texto: nomeBase, antes: antes.join(", "), depois: depois.join(", "), motivo });
    mostrarNotificacao("Marcado o que saiu. O estoque baixa pelo que saiu.");
    setMostrarPedidoMesa(true);
  }

  async function salvarEdicaoSalvo(prato) {
    const antigos = itensBrutosMesa.filter((i) => i.nome === editandoSalvo);
    setMontando(null);
    setEditandoSalvo(null);
    if (!antigos.length) return;
    // Cada pessoa que pediu o prato continua com o dela (o nome do QR Code não se perde).
    const novos = itensBrutosMesa.filter((i) => i.nome !== editandoSalvo).map((i) => ({ ...i }));
    antigos.forEach((antigo) => {
      const novo = { ...antigo, ...prato, qtd: Number(antigo.qtd || 0), ...(antigo.cliente ? { cliente: antigo.cliente } : {}) };
      const igual = novos.find((i) => i.nome === novo.nome && donoDoItem(i) === donoDoItem(novo));
      if (igual) igual.qtd = Number(igual.qtd || 0) + novo.qtd;
      else novos.push(novo);
    });
    marcarAlteracao();
    await atualizarPedidoMesa(novos);
    registrar({ area: "pedidos", acao: "Alterou prato da comanda", mesa: id, antes: detalhesMontagem(itensMesa.find((i) => i.nome === editandoSalvo)?.montagem).join(", ") || editandoSalvo, depois: detalhesMontagem(prato.montagem).join(", ") || prato.nome, texto: prato.nomeBase || prato.nome });
    mostrarNotificacao("Prato alterado na comanda.");
    setMostrarPedidoMesa(true);
  }

  /** Prato montado (e as bebidas escolhidas junto) entram no pedido atual. */
  function adicionarMontado({ prato, bebidas, qtd: quantos = 1 }) {
    if (editandoSalvo) return void salvarEdicaoSalvo(prato);
    if (saiuDif) {
      setMontando(null);
      setSaiuDif({ ...saiuDif, prato });
      return;
    }
    setPedido((atual) => {
      const novo = { ...atual };
      // Editando: a linha antiga sai e a nova fica com a mesma quantidade.
      const antiga = editando ? atual[editando] : null;
      if (antiga) delete novo[editando];
      if (antiga?.viagem) prato = { ...prato, nome: `${prato.nome}${MARCA_VIAGEM}`, ...(prato.nomeBase ? { nomeBase: `${prato.nomeBase}${MARCA_VIAGEM}` } : {}), viagem: true };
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

  // Cliente da mesa pede algo para levar: a linha ganha "(p/ viagem)" no nome (sai assim na comanda da
  // cozinha e na conta) e continua na conta da mesa.
  function alternarViagem(nome) {
    setPedido((atual) => {
      const it = atual[nome];
      if (!it) return atual;
      const tira = (t) => String(t || "").replace(MARCA_VIAGEM, "");
      const viagem = !it.viagem;
      const novoNome = viagem ? `${tira(it.nome)}${MARCA_VIAGEM}` : tira(it.nome);
      const linha = { ...it, nome: novoNome, ...(it.nomeBase ? { nomeBase: viagem ? `${tira(it.nomeBase)}${MARCA_VIAGEM}` : tira(it.nomeBase) } : {}) };
      if (viagem) linha.viagem = true;
      else delete linha.viagem;
      const novo = { ...atual };
      delete novo[nome];
      const ja = novo[novoNome];
      novo[novoNome] = ja ? { ...ja, qtd: ja.qtd + it.qtd } : linha;
      return novo;
    });
  }

  /** Item que já está na comanda vira (ou deixa de ser) "para viagem": a linha toda muda de nome. */
  function comViagem(i, viagem) {
    const tira = (t) => String(t || "").replace(MARCA_VIAGEM, "");
    const linha = { ...i, nome: viagem ? `${tira(i.nome)}${MARCA_VIAGEM}` : tira(i.nome), ...(i.nomeBase ? { nomeBase: viagem ? `${tira(i.nomeBase)}${MARCA_VIAGEM}` : tira(i.nomeBase) } : {}) };
    if (viagem) linha.viagem = true;
    else delete linha.viagem;
    return linha;
  }

  async function alternarViagemMesa(item) {
    const viagem = !item.viagem;
    const novosItens = itensBrutosMesa.map((i) => (i.nome === item.nome ? comViagem(i, viagem) : { ...i }));
    // Mudar para viagem não é tirar nem acrescentar: a impressão de "o que mudou" não conta isso.
    if (antesDaAlteracao.current) antesDaAlteracao.current = antesDaAlteracao.current.map((i) => (i.nome === item.nome ? comViagem(i, viagem) : i));
    await atualizarPedidoMesa(novosItens);
    const linha = comViagem({ ...item }, viagem);
    registrar({ area: "pedidos", acao: viagem ? "Marcou para viagem" : "Tirou o para viagem", mesa: id, texto: textoDoItem(linha) });
    mostrarNotificacao(viagem ? `${linha.qtd}× ${partesItem(linha).nome}: para viagem.` : "Voltou a ser na mesa.");
    // A cozinha precisa saber para embalar.
    if (viagem && configImpressora.habilitada && imprimirLigado) {
      const p = { itens: [linha], total: totalDe([linha]), viagem: true };
      if (modoComanda === "sozinho") imprimirViagem(p).then((ok) => !ok && setParaImprimir(p));
      else if (modoComanda === "perguntar") setParaImprimir(p);
    }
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

  function mostrarNotificacao(texto) {
    setNotificacao(texto);
    setTimeout(() => setNotificacao(""), 2500);
  }

  function formatarMoeda(valor) {
    return Number(valor).toFixed(2).replace(".", ",");
  }

  async function salvarNomeCliente() {
    try {
      await setDoc(
        doc(db, ...L(), "mesas", String(id)),
        {
          numero: Number(id),
          cliente: nomeClienteInput.trim(),
        },
        { merge: true }
      );

      setEditandoNomeCliente(false);
      mostrarNotificacao("Nome do cliente salvo!");
    } catch {
      avisarErro("Não foi possível salvar o nome. Confira a internet e tente de novo.");
    }
  }

  const itensPedido = Object.values(pedido).sort(
    (a, b) => Number(a.preco) - Number(b.preco)
  );

  const total = itensPedido.reduce(
    (soma, item) => soma + item.preco * item.qtd,
    0
  );

  const totalItens = itensPedido.reduce((soma, item) => soma + item.qtd, 0);

  const itensMesa = pedidoMesa?.itens || [];
  const itensBrutosMesa = pedidoMesa?.itensBrutos || itensMesa;

  const totalMesa = itensMesa.reduce(
    (soma, item) => soma + Number(item.preco || 0) * Number(item.qtd || 0),
    0
  );

  const totalItensMesa = itensMesa.reduce(
    (soma, item) => soma + Number(item.qtd || 0),
    0
  );

  // Desconto sobre o que já está na comanda; a conta (o que o cliente paga) já sai com ele.
  const descontoValor = valorDoDesconto(descontoMesa, totalMesa);
  const consumoMesa = Math.round((totalMesa - descontoValor) * 100) / 100;
  // Serviço e cover entram DEPOIS do desconto, sobre o consumo. Passo a base já descontada e não
  // passo o desconto de novo, para não mexer em como o desconto sempre funcionou aqui.
  const contaMesa = contaDaMesa({ base: consumoMesa, taxas: servicoCover, pessoas, semServico, semCover });
  const totalContaMesa = contaMesa.total;
  // Com pedido ainda não enviado, o serviço tem de contar nele também: senão, quem fecha a mesa
  // com itens na tela pagaria serviço de menos.
  const contaGeralMesa = contaDaMesa({ base: consumoMesa + total, taxas: servicoCover, pessoas, semServico, semCover });
  const totalGeralMesa = contaGeralMesa.total;
  // Pagamento parcial já recebido: o garçom precisa ver o que ainda falta cobrar, não o valor
  // cheio. O total da mesa continua à vista, na linha de baixo, para ninguém se perder.
  const jaPagoMesa = totalPagoMesa(pagamentosMesa);
  const faltaGeralMesa = jaPagoMesa > 0 ? faltaDaConta(totalGeralMesa, pagamentosMesa) : totalGeralMesa;
  const extrasMesa = linhasExtras(contaGeralMesa);
  // O cover só aparece para o garçom quando a loja liga E é dia e hora dele.
  const coverVale = coverAgora(servicoCover);

  /** Grava na mesa o que vale só para esta conta (pessoas, tirar os 10%, tirar o cover). */
  async function salvarNaMesa(campos, oQueFoi) {
    try {
      await setDoc(doc(db, ...L(), "mesas", String(id)), campos, { merge: true });
      if (oQueFoi) registrar({ area: "dinheiro", acao: oQueFoi, mesa: id, texto: `Mesa ${id}` });
    } catch (e) {
      // A tela volta sozinha ao que o banco disser: o onSnapshot manda o valor de verdade.
    }
  }

  /** Aplica (ou tira, com null) o desconto da mesa. */
  async function salvarDesconto(novo) {
    try {
      await setDoc(doc(db, ...L(), "mesas", String(id)), { numero: Number(id), desconto: novo }, { merge: true });
      setJanelaDesconto(null);
      if (novo) {
        const v = valorDoDesconto(novo, totalMesa);
        mostrarNotificacao(`Desconto de R$ ${formatarMoeda(v)} aplicado.`);
        registrar({ area: "dinheiro", acao: "Deu desconto na mesa", mesa: id, texto: `Mesa ${id}: ${textoDoDesconto(novo)} · R$ ${formatarMoeda(v)}`, valor: -v, motivo: novo.motivo || "" });
      } else {
        mostrarNotificacao("Desconto tirado.");
        registrar({ area: "dinheiro", acao: "Tirou o desconto da mesa", mesa: id, texto: `Mesa ${id}: ${textoDoDesconto(descontoMesa)} · R$ ${formatarMoeda(descontoValor)}`, valor: descontoValor });
      }
    } catch {
      mostrarNotificacao("Não deu para salvar o desconto. Tente de novo.");
    }
  }

  function abrirDesconto() {
    setJanelaDesconto({
      tipo: descontoMesa?.tipo || "valor",
      valor: descontoMesa ? String(descontoMesa.valor).replace(".", ",") : "",
      motivo: descontoMesa?.motivo || "",
      erro: "",
    });
  }

  /** Abre o desconto já preenchido com o que falta para fechar a conta. */
  function descontarSobra(sobra) {
    setJanelaDesconto(descontoComSobra(descontoMesa, descontoValor, sobra));
  }

  function confirmarDesconto() {
    const j = janelaDesconto;
    const valor = Math.round(Number(String(j.valor).replace(",", ".")) * 100) / 100;
    if (!(valor > 0)) return setJanelaDesconto({ ...j, erro: "Digite o valor do desconto." });
    if (j.tipo === "pct" && valor > 100) return setJanelaDesconto({ ...j, erro: "O desconto não pode passar de 100%." });
    if (j.tipo === "valor" && valor > totalMesa) return setJanelaDesconto({ ...j, erro: `O desconto não pode passar do total (R$ ${formatarMoeda(totalMesa)}).` });
    salvarDesconto({ tipo: j.tipo, valor, motivo: String(j.motivo || "").trim().slice(0, 80), por: auth.currentUser?.email || "", em: new Date().toISOString() });
  }

  /** Aviso na lista da equipe (sem som: pedido feito pela equipe não toca). */
  /** Categorias dos pratos lançados: o aviso só vai para a tela de cozinha que faz esse tipo. */
  function categoriasDosItens(itens) {
    const achar = (id) => produtos.find((g) => (g.itens || []).some((i) => i.id === id))?.categoria;
    return [...new Set((itens || []).map((i) => achar(i.produtoId ?? i.id)).filter(Boolean))];
  }

  function avisarEquipe(som, mensagem, itens) {
    addDoc(collection(db, ...L(), "notificacoes"), {
      mesa: Number(id),
      tipo: "pedido",
      som,
      equipe: true,
      mensagem,
      de: meuAparelho(),
      lida: false,
      horario: new Date().toISOString(),
      criadoEm: serverTimestamp(),
    }).catch(() => {});
    // O aviso acima só toca em quem está com o sistema aberto. Este avisa o aparelho da cozinha
    // mesmo com a tela apagada e o sistema fechado: a cozinheira não fica com o celular na mão.
    // Nunca trava o pedido — se o aviso falhar, o pedido já está salvo do mesmo jeito.
    mesasApi("aviso-cozinha", {
      titulo: som === "alterou" ? "Pedido alterado" : "Pedido na cozinha",
      texto: mensagem,
      categorias: categoriasDosItens(itens),
    }).catch(() => {});
  }

  // ✅ CORREÇÃO BUG 4: atualiza sempre o primeiro pedido com os itens agrupados de todos
  /**
   * Um aviso só para tudo o que mudou nos últimos 5 s, dizendo o quê: "Mesa 13: +2 Galinha, −1 Coca".
   * Um prato a mais é pedido novo para a cozinha, então toca o som de pedido, não o de alteração.
   * Se puseram e tiraram a mesma coisa, ninguém é incomodado.
   */
  function avisarMudancas() {
    const lista = mudancas.current;
    mudancas.current = [];
    const texto = textoDasMudancas(lista);
    if (!texto) return;
    avisarEquipe(entrouPrato(lista) ? "acrescentou" : "alterou", `Mesa ${id}: ${texto}`, lista);
  }

  async function atualizarPedidoMesa(novosItens) {
    if (!pedidoMesaId) return;

    if (novosItens.length === 0) {
      // Se ficou sem itens, apaga todos os pedidos da mesa
      for (const pedidoId of todosPedidosIds) {
        await deleteDoc(doc(db, ...L(), "pedidos", pedidoId));
      }
      if (descontoMesa) setDoc(doc(db, ...L(), "mesas", String(id)), { desconto: null }, { merge: true }).catch(() => avisarErro("O desconto da mesa não saiu. Confira antes de abrir a mesa de novo."));
      setMostrarPedidoMesa(false);
      mostrarNotificacao("Pedido da mesa removido.");
      clearTimeout(alterouTimer.current);
      mudancas.current = [];
      avisarEquipe("alterou", `Mesa ${id}: o pedido foi cancelado`, itensBrutosMesa);
      return;
    }

    // Sem regravar o que já estava salvo: a mudança vira um ajuste (o que entrou + e o que saiu −). Assim,
    // sem internet, outro aparelho que lançou ou mexeu na mesma mesa não perde nada.
    const ajuste = diferenca(itensBrutosMesa, novosItens);
    if (!ajuste.length) return;
    // Mexeu na comanda já salva (+, −, editou ou tirou prato): junta o que mudou e manda 1 aviso
    // depois de 5 s sem mexer. Antes dizia só "o pedido foi alterado", e a cozinha não sabia o quê.
    mudancas.current = [...mudancas.current, ...ajuste];
    clearTimeout(alterouTimer.current);
    alterouTimer.current = setTimeout(avisarMudancas, 5000);
    await addDoc(collection(db, ...L(), "pedidos"), {
      idLocal: Date.now(),
      tipo: "mesa",
      mesa: Number(id),
      titulo: `Mesa ${id}`,
      ajuste: true,
      itens: ajuste,
      total: totalDe(ajuste),
      totalItens: qtdTotal(ajuste),
      lancamentos: 0,
      status: "aberto",
      salvoEm: new Date().toISOString(),
      // Quem lançou: a mesa é de quem atendeu. O aparelho serve para o aviso de "pronto" voltar só
      // para ele; o nome é o que a cozinha lê no cartão.
      por: meuAparelho(),
      porNome: meuNome(),
      conta: quemFez(),
      criadoEm: serverTimestamp(),
    });
  }

  // Ajustar a quantidade mexe nos itens como foram pedidos (cada um com o nome de quem pediu):
  // o que o garçom põe a mais fica sem nome; o que tira sai primeiro do que não tem nome.
  async function aumentarItemMesa(itemSelecionado) {
    const novosItens = itensBrutosMesa.map((item) => ({ ...item }));
    const semNome = novosItens.find((item) => item.nome === itemSelecionado.nome && !donoDoItem(item));
    if (semNome) semNome.qtd = Number(semNome.qtd || 0) + 1;
    else {
      // eslint-disable-next-line no-unused-vars
      const { cliente, quantidade, ...base } = novosItens.find((item) => item.nome === itemSelecionado.nome) || itemSelecionado;
      novosItens.push({ ...base, qtd: 1 });
    }

    marcarAlteracao();
    await atualizarPedidoMesa(novosItens);
    registrar({ area: "pedidos", acao: "Acrescentou na comanda", mesa: id, texto: `+${textoDoItem({ ...itemSelecionado, qtd: 1 })}`, valor: Number(itemSelecionado.preco || 0) });
  }

  /** Nome do prato e o que vem nele, um por linha ("Marmita P", "Feijão preto", "sem Cebola"). */
  function partesItem(item) {
    const [nomeLido, ...doNome] = String(item?.nome || "").split(" — ");
    const det = detalhesMontagem(item?.montagem);
    const detalhes = (det.length || nomeMeioAMeio(item) ? det : doNome.join(" — ").split(/,\s*(?![^()]*\))/)).filter(Boolean).map((d) => d.charAt(0).toUpperCase() + d.slice(1));
    return { nome: nomeMeioAMeio(item) || item?.nomeBase || nomeLido, detalhes };
  }

  /** Tirar 1 de um item já salvo: pergunta o motivo antes. */
  function diminuirItemMesa(itemSelecionado) {
    const ultimo = Number(itemSelecionado.qtd) === 1;
    setMotivoOutro("");
    setMotivoEscolhido("");
    const partes = partesItem(itemSelecionado);
    setPedirMotivo({
      nome: partes.nome,
      preco: Number(itemSelecionado.preco || 0),
      detalhes: partes.detalhes,
      fazer: async (motivo) => {
        await tirarItemMesa(itemSelecionado);
        registrar({ area: "pedidos", acao: ultimo ? "Tirou da comanda" : "Diminuiu na comanda", mesa: id, texto: `−${textoDoItem({ ...itemSelecionado, qtd: 1 })}`, valor: -Number(itemSelecionado.preco || 0), motivo });
        registrarOcorrencia({ tipo: /cortesia/i.test(motivo) ? "cortesia" : "tirou", texto: textoDoItem({ ...itemSelecionado, qtd: 1 }), valor: Number(itemSelecionado.preco || 0), motivo, mesa: id });
      },
    });
  }

  async function tirarItemMesa(itemSelecionado) {
    const novosItens = itensBrutosMesa.map((item) => ({ ...item }));
    const doNome = novosItens.filter((item) => item.nome === itemSelecionado.nome && Number(item.qtd || 0) > 0);
    const tirar = doNome.find((item) => !donoDoItem(item)) || doNome[doNome.length - 1];
    if (tirar) tirar.qtd = Number(tirar.qtd || 0) - 1;

    marcarAlteracao();
    await atualizarPedidoMesa(novosItens.filter((item) => Number(item.qtd || 0) > 0));
  }

  async function salvarPedido() {
    if (itensPedido.length === 0) {
      mostrarNotificacao("Adicione pelo menos 1 item antes de salvar.");
      return;
    }
    // Dois toques em "Salvar pedido" (ou F8 + clique) enquanto o primeiro ainda salva: lançava o pedido duas vezes.
    if (salvandoRef.current) return;
    salvandoRef.current = true;
    setSalvandoPedido(true);

    try {
      const pedidosRef = collection(db, ...L(), "pedidos");

      const consultaMesaAberta = query(
        pedidosRef,
        where("tipo", "==", "mesa"),
        where("mesa", "==", Number(id))
      );

      const resultado = await getDocs(consultaMesaAberta);

      // Cada "Salvar pedido" vira um lançamento novo da mesa (a tela junta todos). Sem regravar o que já
      // estava salvo: dois aparelhos lançando na mesma mesa sem internet não apagam o pedido um do outro.
      await addDoc(collection(db, ...L(), "pedidos"), {
        idLocal: Date.now(),
        tipo: "mesa",
        mesa: Number(id),
        titulo: `Mesa ${id}`,
        itens: itensPedido,
        total,
        totalItens,
        lancamentos: 1,
        status: "aberto",
        salvoEm: new Date().toISOString(),
        // Quem lançou: a mesa é de quem atendeu. O aparelho serve para o aviso de "pronto" voltar só
        // para ele; o nome é o que a cozinha lê no cartão.
        por: meuAparelho(),
        porNome: meuNome(),
      conta: quemFez(),
        criadoEm: serverTimestamp(),
      });

      registrar({ area: "pedidos", acao: !resultado.empty ? "Acrescentou pedido" : "Abriu a mesa", mesa: id, texto: itensPedido.map(textoDoItem).join(", "), valor: total });
      // Avisa os outros aparelhos da equipe (cozinha, caixa): som de pedido novo ou de acrescentou.
      avisarEquipe(!resultado.empty ? "acrescentou" : "mesa", !resultado.empty ? `Mesa ${id}: acrescentaram itens no pedido` : `Novo pedido na Mesa ${id}`, itensPedido);

      for (const item of itensPedido) {
        if (!item.produtoId) continue;

        const estoqueRef = doc(db, ...L(), "estoque", item.produtoId);
        const estoqueSnap = await getDoc(estoqueRef);

        if (estoqueSnap.exists()) {
          const quantidadeAtual = Number(estoqueSnap.data().quantidade || 0);
          const novaQuantidade = Math.max(0, quantidadeAtual - Number(item.qtd || 0) * (Number(item.pesoKg) > 0 ? Number(item.pesoKg) : 1));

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
      }

      const itensImpressos = itensPedido;
      const totalImpresso = total;

      setPedido({});
      mostrarNotificacao("Pedido salvo com sucesso!");

      if (configImpressora.habilitada && imprimirLigado) {
        // "Imprimir automaticamente" ligado na configuração: tenta direto; se o celular bloquear, pergunta.
        const impresso = modoComanda === "sozinho" ? await imprimirComandaAgora(itensImpressos, totalImpresso) : false;
        // Em "nao" o sistema não pergunta nada; nos outros dois, pergunta (em "sozinho" só quando
        // a impressão automática não foi adiante, para dar a chance de tentar de novo).
        if (!impresso && modoComanda !== "nao")
          setParaImprimir({ itens: itensImpressos, total: totalImpresso, alterado: false, voltar: voltarAoSalvar });
        else if (voltarAoSalvar) voltarAoPainel();
      } else if (voltarAoSalvar) voltarAoPainel();
    } catch (erro) {
      console.error("Erro ao salvar pedido da mesa:", erro);
      mostrarNotificacao("Erro ao salvar no Firebase.");
    } finally {
      salvandoRef.current = false;
      setSalvandoPedido(false);
    }
  }

  /**
   * Passa a comanda inteira desta mesa para outra (lançou na mesa errada): os pedidos, o nome do cliente e
   * o que já foi pago. Se a outra mesa já tem pedido aberto, pergunta antes e junta as duas.
   */
  /**
   * Passa tudo o que está na mesa para um pedido de balcão e libera a mesa.
   *
   * Recusa quando já houve pagamento ou desconto na mesa: o pedido de balcão não guarda pagamento
   * parcial nem desconto, então mover apagaria dinheiro já registrado. Nesse caso a saída é encerrar
   * pela própria mesa, que é onde essas contas existem.
   */
  async function passarParaBalcao() {
    setIrBalcao((x) => ({ ...x, indo: true, erro: "" }));
    try {
      const pedidosRef = collection(db, ...L(), "pedidos");
      const deste = await getDocs(query(pedidosRef, where("tipo", "==", "mesa"), where("mesa", "==", Number(id))));
      if (deste.empty) return setIrBalcao({ indo: false, erro: "Essa mesa não tem nada lançado." });
      const nome = String(nomeCliente || "").trim() || `Mesa ${id}`;
      const lote = writeBatch(db);
      deste.docs.forEach((d) => lote.update(d.ref, { tipo: "balcao", mesa: null, cliente: nome, titulo: nome }));
      lote.set(doc(db, ...L(), "mesas", String(id)), { cliente: "", pagamentos: [], desconto: null }, { merge: true });
      await lote.commit();
      registrar({ area: "pedidos", acao: "Passou a mesa para o balcão", mesa: id, texto: `Mesa ${id} → Balcão (${nome})`, valor: totalGeralMesa });
      setIrBalcao(null);
      navigate("/balcao");
    } catch (erro) {
      console.error("Erro ao passar para o balcão:", erro);
      setIrBalcao((x) => (x ? { ...x, indo: false, erro: "Não deu para passar agora. Tente de novo." } : x));
    }
  }

  async function trocarDeMesa(juntar = false) {
    const novo = Number(String(trocarMesa?.numero || "").trim());
    if (!Number.isInteger(novo) || novo < 1 || novo > 999) return setTrocarMesa({ ...trocarMesa, erro: "Digite o número da mesa certa." });
    if (novo === Number(id)) return setTrocarMesa({ ...trocarMesa, erro: "Essa já é a mesa atual." });
    setTrocarMesa({ ...trocarMesa, indo: true, erro: "" });
    try {
      const pedidosRef = collection(db, ...L(), "pedidos");
      const [deste, doOutro] = await Promise.all([
        getDocs(query(pedidosRef, where("tipo", "==", "mesa"), where("mesa", "==", Number(id)))),
        getDocs(query(pedidosRef, where("tipo", "==", "mesa"), where("mesa", "==", novo))),
      ]);
      if (!doOutro.empty && !juntar) return setTrocarMesa({ numero: String(novo), ocupada: novo, indo: false, erro: "" });
      const [snapA, snapB] = await Promise.all([getDoc(doc(db, ...L(), "mesas", String(id))), getDoc(doc(db, ...L(), "mesas", String(novo)))]);
      const a = snapA.exists() ? snapA.data() : {};
      const b = snapB.exists() ? snapB.data() : {};
      const pagA = Array.isArray(a.pagamentos) ? a.pagamentos : [];
      const pagB = Array.isArray(b.pagamentos) ? b.pagamentos : [];
      const lote = writeBatch(db);
      deste.docs.forEach((d) => lote.update(d.ref, { mesa: novo, titulo: `Mesa ${novo}` }));
      lote.set(
        doc(db, ...L(), "mesas", String(novo)),
        { numero: novo, ...(pagA.length ? { pagamentos: [...pagB, ...pagA] } : {}), ...(!b.cliente && a.cliente ? { cliente: a.cliente } : {}), ...(a.desconto?.valor > 0 && !(b.desconto?.valor > 0) ? { desconto: a.desconto } : {}) },
        { merge: true }
      );
      lote.set(doc(db, ...L(), "mesas", String(id)), { cliente: "", pagamentos: [], desconto: null }, { merge: true });
      await lote.commit();
      registrar({ area: "pedidos", acao: doOutro.empty ? "Trocou de mesa" : "Juntou mesas", mesa: id, texto: `Mesa ${id} → Mesa ${novo}`, valor: totalGeralMesa });
      setTrocarMesa(null);
      navigate(`/mesa/${novo}`, { replace: true });
    } catch (erro) {
      console.error("Erro ao trocar de mesa:", erro);
      setTrocarMesa((t) => (t ? { ...t, indo: false, erro: "Não deu para trocar agora. Tente de novo." } : t));
    }
  }

  // destino: "cozinha" (comanda do pedido) ou "salao" (conta para o cliente), quando a loja tem duas impressoras.
  async function imprimirComandaAgora(itensParaImprimir, totalParaImprimir, observacoes, destino = "cozinha", titulo = "") {
    const html = gerarComandaHTML({
      numeroPedido: await numeroDoPedido(pedidoMesaId),
      mesa: id,
      titulo,
      cliente: nomeCliente,
      itens: itensParaImprimir,
      total: totalParaImprimir,
      observacoes,
      config: configImpressora,
      avisoConta: destino === "salao",
      // Quem atendeu só na via do cliente: a comanda da cozinha é para fazer a comida.
      ...(destino === "salao" && atendenteLigado && atendentesMesa.length ? { atendente: juntarNomes(atendentesMesa) } : {}),
      ...(destino === "salao" && descontoValor > 0 ? { desconto: descontoValor, descontoTexto: textoDoDesconto(descontoMesa) } : {}),
      // Só na via do salão: a comanda da cozinha é para fazer a comida, não leva dinheiro de taxa.
      ...(destino === "salao"
        ? {
            extrasConta: linhasExtras(
              contaDaMesa({
                base: Math.round((totalParaImprimir - (descontoValor > 0 ? descontoValor : 0)) * 100) / 100,
                taxas: servicoCover,
                pessoas,
                semServico,
                semCover,
              })
            ),
          }
        : {}),
    });

    return imprimir(html, configImpressora.larguraPapel, { destino });
  }

  /** Comanda só com o que mudou na mesa: o que entrou e, se tiraram algo, o que cancelar. */
  function imprimirAlteracao(p) {
    const cancelar = (p.saiu || []).map((i) => `${i.qtd}x ${i.nome}`).join(", ");
    return imprimirComandaAgora(p.itens, p.total, cancelar ? `CANCELAR: ${cancelar}` : "Acrescentado agora na mesa.", "cozinha", `MESA ${id} · ${p.itens.length ? "ACRÉSCIMO" : "CANCELAMENTO"}`);
  }

  function imprimirViagem(p) {
    return imprimirComandaAgora(p.itens, p.total, "Embalar para viagem.", "cozinha", `MESA ${id} · PARA VIAGEM`);
  }

  async function confirmarImpressaoCozinha() {
    const p = paraImprimir;
    setParaImprimir(null);
    if (!p) return;
    const abriu = p.viagem ? await imprimirViagem(p) : p.alterado ? await imprimirAlteracao(p) : await imprimirComandaAgora(p.itens, p.total, "");
    if (!abriu) mostrarNotificacao("O celular bloqueou a janela de impressão. Libere as janelas (pop-ups) do site e tente de novo.");
    else if (p.voltar) voltarAoPainel();
  }

  function marcarAlteracao() {
    if (!antesDaAlteracao.current) antesDaAlteracao.current = itensBrutosMesa.map((i) => ({ ...i }));
    setAlterouPedidoMesa(true);
  }

  function fecharPedidoMesa() {
    setMostrarPedidoMesa(false);
    const antes = antesDaAlteracao.current;
    antesDaAlteracao.current = null;
    if (alterouPedidoMesa && configImpressora.habilitada && imprimirLigado) {
      // Só o que mudou vai para a cozinha: o que entrou agora e, se tiraram algo, o que cancelar.
      const ajuste = antes ? diferenca(antes, itensBrutosMesa) : [];
      const entrou = ajuste.filter((i) => i.qtd > 0);
      const saiu = ajuste.filter((i) => i.qtd < 0).map((i) => ({ ...i, qtd: -i.qtd }));
      if (entrou.length || saiu.length) {
        const p = { itens: entrou, total: totalDe(entrou), alterado: true, saiu };
        // "Imprimir automaticamente" ligado: já manda; se o aparelho bloquear, pergunta.
        if (modoComanda === "sozinho") imprimirAlteracao(p).then((ok) => !ok && setParaImprimir(p));
        else if (modoComanda === "perguntar") setParaImprimir(p);
      }
    }
    setAlterouPedidoMesa(false);
  }

  async function imprimirComandaManual() {
    if (itensMesa.length === 0) {
      mostrarNotificacao("Não há itens na comanda da mesa para imprimir.");
      return;
    }

    // Botão do balcão: sai na impressora do caixa. A comanda da cozinha é a que sai ao salvar o
    // pedido (automática, ou pelo "Imprimir na cozinha"), e só ela vai para lá.
    await imprimirComandaAgora(itensMesa, totalMesa, "", "salao");
  }

  const [comComprovante, setComComprovante] = useState(true);

  function abrirModalEncerrar() {
    setEtapaEncerrar("opcoes");
    // O cliente já disse como vai pagar pelo QR: começa marcado (no dinheiro, com o valor que ele vai dar).
    const pc = pedidoMesa?.pedidoConta;
    const falta = pagamentosMesa.length ? faltaDaConta(totalContaMesa, pagamentosMesa) : totalGeralMesa;
    if (pc && FORMAS.includes(pc.forma) && falta > 0 && !(pc.forma !== "Dinheiro" && pagamentosMesa.length)) {
      const valor = pc.forma === "Dinheiro" && Number(pc.pagaCom) > falta ? Number(pc.pagaCom) : falta;
      setPartesEncerrar({ [pc.forma]: moedaFP(valor) });
    } else setPartesEncerrar({});
    setMostrarModalEncerrarMesa(true);
  }

  // Com ou sem comprovante, a forma de pagamento é sempre perguntada: o Caixa e as Finanças precisam
  // saber o que entrou em dinheiro, Pix ou cartão.
  function escolherEmitirComprovante() {
    setComComprovante(true);
    setEtapaEncerrar("pagamento");
  }

  function confirmarEncerrarSemComprovante() {
    setComComprovante(false);
    setEtapaEncerrar("pagamento");
  }

  // O que ainda vai ser pago ao encerrar (sem as partes já recebidas na conta parcial).
  const valorAPagarEncerrar = pagamentosMesa.length ? faltaDaConta(totalContaMesa, pagamentosMesa) : totalGeralMesa;

  // Pix pelo QR Code (paggpix): abre a tela de escolha (conta inteira ou dividida).
  function abrirPixQr() {
    if (!(valorAPagarEncerrar > 0)) {
      mostrarNotificacao("Esta conta já está paga.");
      return;
    }
    setEtapaEncerrar("pixqr");
    setPixQr({ etapa: "escolher", modo: "inteira", n: 2, livres: ["", ""], shares: [], atual: 0 });
  }

  function fecharPixQr() {
    setPixQr(null);
    setEtapaEncerrar("opcoes");
  }

  // Divide um total em n partes iguais, certinho no centavo (as primeiras pagam 1 centavo a mais quando não é exato).
  function dividirIgual(total, n) {
    const q = Math.max(1, Math.round(Number(n) || 1));
    const cent = Math.round(Number(total) * 100);
    const base = Math.floor(cent / q);
    const resto = cent - base * q;
    return Array.from({ length: q }, (_, i) => (base + (i < resto ? 1 : 0)) / 100);
  }

  // Gera a cobrança Pix de uma parte (pessoa) e guarda o QR Code/copia e cola.
  async function gerarParte(i, valor) {
    setPixQr((s) => (s ? { ...s, atual: i, shares: s.shares.map((sh, k) => (k === i ? { ...sh, carregando: true, erro: "" } : sh)) } : s));
    try {
      const r = await mesasApi("mesa-pix", { mesa: String(id), valor });
      setPixQr((s) => (s ? { ...s, shares: s.shares.map((sh, k) => (k === i ? { ...sh, carregando: false, pixId: r.pixId, payload: r.pix?.payload || "", img: r.pix?.encodedImage || "", valor: r.valor, cobrar: r.cobrar, taxa: r.taxa || 0 } : sh)) } : s));
    } catch (e) {
      setPixQr((s) => (s ? { ...s, shares: s.shares.map((sh, k) => (k === i ? { ...sh, carregando: false, erro: e.message || "Não deu para gerar o Pix." } : sh)) } : s));
    }
  }

  // Começa a cobrar: valida a soma das partes e gera o Pix da primeira pessoa.
  function iniciarCobranca(valores) {
    const limpos = valores.map((v) => Math.round(Number(v) * 100) / 100).filter((v) => v > 0);
    if (!limpos.length) {
      mostrarNotificacao("Defina os valores de cada pessoa.");
      return;
    }
    const soma = Math.round(limpos.reduce((s, v) => s + v, 0) * 100) / 100;
    if (Math.abs(soma - valorAPagarEncerrar) > 0.01) {
      mostrarNotificacao(`A soma precisa dar R$ ${formatarMoeda(valorAPagarEncerrar)} (está em R$ ${formatarMoeda(soma)}).`);
      return;
    }
    const shares = limpos.map((v) => ({ valor: v, pago: false }));
    setPixQr((s) => (s ? { ...s, etapa: "cobrando", shares, atual: 0 } : s));
    gerarParte(0, shares[0].valor);
  }

  // Enquanto a parte atual não foi paga, pergunta ao servidor se o Pix já caiu.
  useEffect(() => {
    if (etapaEncerrar !== "pixqr" || !pixQr || pixQr.etapa !== "cobrando") return;
    const atual = pixQr.shares[pixQr.atual];
    if (!atual?.pixId || atual.pago) return;
    let vivo = true;
    const checar = async () => {
      try {
        const r = await mesasApi("mesa-pix-status", { pixId: atual.pixId });
        if (vivo && r.pago) setPixQr((s) => (s ? { ...s, shares: s.shares.map((sh) => (sh.pixId === atual.pixId ? { ...sh, pago: true } : sh)) } : s));
      } catch {
        /* tenta de novo no próximo ciclo */
      }
    };
    const t = setInterval(checar, 4000);
    checar();
    return () => {
      vivo = false;
      clearInterval(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [etapaEncerrar, pixQr]);

  // Parte atual paga: passa para a próxima pessoa ou, se foi a última, encerra a mesa como Pix.
  useEffect(() => {
    if (etapaEncerrar !== "pixqr" || !pixQr || pixQr.etapa !== "cobrando") return;
    const atual = pixQr.shares[pixQr.atual];
    if (!atual?.pago) return;
    const prox = pixQr.atual + 1;
    if (prox < pixQr.shares.length) {
      gerarParte(prox, pixQr.shares[prox].valor);
    } else {
      const total = Math.round(pixQr.shares.reduce((s, sh) => s + (sh.valor || 0), 0) * 100) / 100;
      setPixQr(null);
      encerrarMesa({ emitirComprovante: configImpressora?.habilitada === true, partes: [{ forma: "Pix", valor: total }], troco: 0 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [etapaEncerrar, pixQr]);

  async function confirmarEncerrarComComprovante() {
    let partes = [];
    let troco = 0;
    if (valorAPagarEncerrar > 0) {
      const r = resolverPartes(valorAPagarEncerrar, partesEncerrar, taxas);
      if (!r.ok) {
        mostrarNotificacao(r.erro);
        return;
      }
      partes = r.lista;
      troco = r.troco;
    }

    await encerrarMesa({
      emitirComprovante: comComprovante,
      partes,
      troco,
      parcelas: Number(partesEncerrar.__parcelasCredito) || 1,
    });
  }

  async function encerrarMesa({ emitirComprovante, partes = [], troco = 0, parcelas = 1, cortesia = false, fiado = "", entregador = "" }) {
    setEncerrando(true);
    setMostrarModalEncerrarMesa(false);

    try {
      const pedidosRef = collection(db, ...L(), "pedidos");

      // Os pedidos da mesa do mesmo jeito que a tela mostra (número da mesa como número ou texto). Se mesmo
      // assim não vier nada mas a tela mostra itens, busca pelos pedidos que a tela está mostrando: o
      // comprovante nunca sai vazio de uma mesa com pedido.
      const todosMesa = await getDocs(query(pedidosRef, where("tipo", "==", "mesa")));
      let docsDaMesa = todosMesa.docs.filter((d) => Number(d.data().mesa) === Number(id));
      if (!docsDaMesa.length && todosPedidosIds.length) {
        const achados = await Promise.all(todosPedidosIds.map((pid) => getDoc(doc(db, ...L(), "pedidos", pid)).catch(() => null)));
        docsDaMesa = achados.filter((d) => d?.exists());
      }
      const resultado = { docs: docsDaMesa, empty: !docsDaMesa.length };

      // Taxa da maquininha repassada ao cliente (só débito/crédito com "passar para o cliente").
      const totalTodos = resultado.docs.reduce((s, d) => s + (d.data().itens || []).reduce((t, i) => t + Number(i.preco || 0) * Number(i.qtd || i.quantidade || 0), 0), 0);
      // Partes já pagas (conta parcial): cobra só o que falta, na forma escolhida agora.
      const parciais = pagamentosMesa;
      const descontoVenda = valorDoDesconto(descontoMesa, totalTodos);
      const restante = faltaDaConta(Math.round((totalTodos - descontoVenda) * 100) / 100, parciais);
      // O que falta, pago agora em uma ou mais formas (cada forma com a sua taxa de cartão).
      const agora = ajustarPartes(partes, restante).map((p) => {
        const vezes = p.forma === "Crédito" ? parcelas : 1;
        const ct = totalNoCartao(p.valor, taxas, p.forma, vezes);
        return { valor: p.valor, forma: p.forma, ...(vezes >= 2 ? { parcelas: vezes } : {}), ...(ct.taxa ? { taxaCartao: ct.taxa, taxaCartaoPct: ct.taxaPct } : {}) };
      });
      // Uma forma só e nada pago antes: grava como sempre (formaPagamento); senão, a lista de partes.
      const formaUnica = !parciais.length && agora.length <= 1;
      const formaPagamento = formaUnica ? (agora[0]?.forma || "") + (agora[0]?.forma === "Crédito" && parcelas >= 2 ? ` ${parcelas}x` : "") : "";
      const cartao = formaUnica && agora[0]?.taxaCartao ? { taxa: agora[0].taxaCartao, taxaPct: agora[0].taxaCartaoPct } : { taxa: 0, taxaPct: 0 };
      const pagamentosFinal = formaUnica
        ? null
        : [...parciais.map(({ valor, forma, taxaCartao, taxaCartaoPct, quem }) => ({ valor, forma, ...(taxaCartao ? { taxaCartao, taxaCartaoPct } : {}), ...(quem ? { quem } : {}) })), ...agora];
      const formasUsadas = pagamentosFinal ? [...new Set(pagamentosFinal.map((x) => x.forma))] : [];
      let formaDaVenda = pagamentosFinal ? (formasUsadas.length === 1 ? formasUsadas[0] : "Dividido") : formaPagamento;
      // Cortesia e fiado não passam pelas formas de pagamento: ninguém pagou nada agora.
      if (cortesia) formaDaVenda = "Cortesia";
      else if (fiado) formaDaVenda = "Fiado";
      // Conta do entregador: ele comeu e abateu do que a loja deve a ele. Ninguém pagou nada agora.
      else if (entregador) formaDaVenda = "Entregador";
      const taxaTotal = pagamentosFinal ? Math.round(pagamentosFinal.reduce((t, x) => t + Number(x.taxaCartao || 0), 0) * 100) / 100 : cartao.taxa;
      let taxaPendente = taxaTotal;

      // Emite o comprovante do cliente ANTES de apagar os pedidos abertos,
      // já que os documentos de "pedidos" são a fonte dos itens/total.
      if (emitirComprovante) {
        // Conta líquida (o que foi tirado da comanda já descontado), igual à tela da mesa.
        const todosItens = liquidar(resultado.docs.flatMap((documento) => documento.data().itens || []));

        const totalComprovante = todosItens.reduce(
          (soma, item) =>
            soma + Number(item.preco || 0) * Number(item.qtd || item.quantidade || 0),
          0
        );

        const html = gerarComprovanteHTML({
          mesa: id,
          cliente: nomeCliente,
          itens: todosItens,
          total: totalComprovante,
          formaPagamento: (pagamentosFinal ? textoPagamentos(pagamentosFinal) : formaPagamento) + (troco > 0 ? ` · Troco R$ ${formatarMoeda(troco)}` : ""),
          config: configImpressora,
          ...(atendenteLigado && atendentesMesa.length ? { atendente: juntarNomes(atendentesMesa) } : {}),
          taxaCartao: taxaTotal,
          taxaPct: pagamentosFinal ? 0 : cartao.taxaPct,
          desconto: valorDoDesconto(descontoMesa, totalComprovante),
          descontoTexto: textoDoDesconto(descontoMesa),
          extrasConta: linhasExtras(
            contaDaMesa({
              base: Math.round((totalComprovante - valorDoDesconto(descontoMesa, totalComprovante)) * 100) / 100,
              taxas: servicoCover,
              pessoas,
              semServico,
              semCover,
            })
          ),
        });

        // Mesa sem nenhum item: não imprime um comprovante em branco (R$ 0,00).
        if (!todosItens.length) mostrarNotificacao("A mesa estava sem itens: o comprovante não foi impresso.");
        else if (configImpressora.habilitada) {
          await imprimir(html, configImpressora.larguraPapel, { destino: "salao" });
        }
      }

      registrar({
        area: "dinheiro",
        acao: "Encerrou a mesa",
        mesa: id,
        texto: `Mesa ${id}${nomeCliente ? ` (${nomeCliente})` : ""}: R$ ${formatarMoeda(totalTodos - descontoVenda)}${descontoVenda ? ` (desconto R$ ${formatarMoeda(descontoVenda)})` : ""} · ${pagamentosFinal ? textoPagamentos(pagamentosFinal) : formaPagamento || "sem forma"}${troco > 0 ? ` · troco R$ ${formatarMoeda(troco)}` : ""}${taxaTotal ? ` · taxa do cartão R$ ${formatarMoeda(taxaTotal)}` : ""}`,
        valor: totalTodos - descontoVenda,
        detalhes: liquidar(resultado.docs.flatMap((d) => d.data().itens || [])).map((i) => `${textoDoItem(i)} · R$ ${formatarMoeda(Number(i.preco || 0) * Number(i.qtd || i.quantidade || 0))}${i.cliente && i.cliente !== "Cliente" ? ` · ${i.cliente}` : ""}`),
      });
      // Controle da mesa no histórico: quem estava, quando abriu e fechou, quantos pedidos fez.
      const agoraIso = new Date().toISOString();
      const aberturas = resultado.docs.map((d) => d.data().salvoEm).filter(Boolean).sort();
      const sessaoMesa = {
        sessaoMesa: `${id}-${Date.now()}`,
        // Nome da mesa (garçom) ou, se não tiver, os nomes que os clientes deram no QR Code.
        cliente:
          nomeCliente ||
          [...new Set(resultado.docs.flatMap((d) => (d.data().itens || []).map((i) => String(i.cliente || "").trim())).filter((n) => n && n !== "Cliente"))].join(", "),
        abertaEm: aberturas[0] || agoraIso,
        fechadaEm: agoraIso,
        // Quem atendeu e quem fechou. Sem isto a venda não tem dono: o relatório por funcionário
        // não teria como dizer quem cuidou da mesa nem quanto cada um recebeu, e ninguém consegue
        // recuperar isso depois, porque os lançamentos somem quando a mesa fecha.
        atendentes: [...new Set(resultado.docs.map((d) => String(d.data().porNome || "").trim()).filter(Boolean))].slice(0, 8),
        atendentesAparelhos: [...new Set(resultado.docs.map((d) => String(d.data().conta || "").trim()).filter(Boolean))].slice(0, 8),
        fechadaPor: quemFez(),
        ...(meuNome() ? { fechadaPorNome: meuNome() } : {}),
        pedidosNaMesa: resultado.docs.reduce((s, d) => s + Number(d.data().lancamentos || 1), 0),
      };

      // Cada "Salvar pedido" é um lançamento separado (não se perde nada sem internet): no fechamento,
      // tudo vira uma venda só da mesa, com todos os itens e o pagamento inteiro.
      const docsMesa = resultado.docs.map((d) => ({ id: d.id, ...d.data() }));
      const itensVenda = liquidar(docsMesa.flatMap((d) => d.itens || []));
      const subtotalVenda = Math.round(docsMesa.reduce((s, d) => s + Number(d.total || 0), 0) * 100) / 100;
      const descontoDaVenda = Math.min(descontoVenda, subtotalVenda);
      const consumoVenda = Math.round((subtotalVenda - descontoDaVenda) * 100) / 100;
      // Serviço e cover guardados SEPARADOS do consumo: os 10% são do garçom, não faturamento da
      // casa, e o fechamento do dia precisa poder separar um do outro.
      const contaVenda = contaDaMesa({ base: consumoVenda, taxas: servicoCover, pessoas, semServico, semCover });
      const totalVenda = contaVenda.total;
      const totalItensVenda = docsMesa.reduce((s, d) => s + Number(d.totalItens || 0), 0);
      const pagamentoVenda =
        cortesia || fiado
          ? { formaPagamento: formaDaVenda }
          : pagamentosFinal
          ? { formaPagamento: formaDaVenda, pagamentos: pagamentosFinal, ...(taxaPendente ? { taxaCartao: taxaPendente } : {}) }
          : { formaPagamento: formaPagamento || "", ...(taxaPendente ? { taxaCartao: taxaPendente, taxaCartaoPct: cartao.taxaPct } : {}) };
      taxaPendente = 0;
      const finalizadoEm = new Date().toISOString();
      const venda = {
        origem: "mesa",
        mesa: Number(id),
        titulo: docsMesa[0]?.titulo || `Mesa ${id}`,
        itens: itensVenda,
        total: totalVenda,
        ...(descontoDaVenda > 0 ? { subtotal: subtotalVenda, desconto: descontoDaVenda, descontoTipo: descontoMesa.tipo, descontoPct: descontoMesa.tipo === "pct" ? Number(descontoMesa.valor) : 0, descontoMotivo: descontoMesa.motivo || "" } : {}),
        // Devido = a loja cobrava na hora desta venda. Sem isto, no relatório "sem taxa" por a loja
        // não cobrar e "sem taxa" porque o cliente não quis ficam idênticos, e não dá para contar
        // quantos pagaram e quantos não.
        ...(servicoCover.servico.ligado ? { servicoDevido: true } : {}),
        ...(coverVale ? { coverDevido: true } : {}),
        ...(contaVenda.servico > 0 ? { taxaServico: contaVenda.servico, taxaServicoPct: contaVenda.servicoPct } : {}),
        ...(contaVenda.cover > 0 ? { cover: contaVenda.cover, coverPessoas: contaVenda.coverPessoas, coverValor: contaVenda.coverValor } : {}),
        ...(contaVenda.servico > 0 || contaVenda.cover > 0 ? { consumo: consumoVenda } : {}),
        totalItens: totalItensVenda,
        // Cortesia: a casa deu a conta. O total vai zero para não virar faturamento que nunca
        // entrou, e o valor do que foi dado fica guardado à parte - é custo, não desconto.
        ...(cortesia ? { total: 0, cortesia: totalVenda } : {}),
        // Fiado: a venda vale o valor cheio (foi vendido), mas o dinheiro ainda não entrou. Quem
        // controla o que falta receber é a caderneta, em "fiados".
        ...(fiado ? { fiado: { nome: fiado, pago: false } } : {}),
        // Entregador: a venda vale o valor cheio, mas desconta do que a loja devia a ele.
        ...(entregador ? { entregador: { nome: entregador } } : {}),
        ...pagamentoVenda,
        comprovanteEmitido: Boolean(emitirComprovante),
        ...sessaoMesa,
        finalizadoEm,
      };
      await addDoc(collection(db, ...L(), "vendasDia"), { ...venda, criadoEm: serverTimestamp() });
      // A caderneta é o que a dona abre para cobrar: fica separada das vendas do dia, que o
      // encerramento do dia leva embora.
      if (fiado)
        await addDoc(collection(db, ...L(), "fiados"), {
          nome: fiado,
          valor: totalVenda,
          mesa: Number(id),
          titulo: venda.titulo,
          pago: false,
          em: finalizadoEm,
          por: quemFez(),
          ...(meuNome() ? { porNome: meuNome() } : {}),
          criadoEm: serverTimestamp(),
        });
      if (entregador)
        await addDoc(collection(db, ...L(), "entregadorMov"), {
          nome: entregador,
          tipo: "consumo",
          valor: totalVenda,
          mesa: Number(id),
          titulo: venda.titulo,
          em: finalizadoEm,
          por: quemFez(),
          ...(meuNome() ? { porNome: meuNome() } : {}),
          criadoEm: serverTimestamp(),
        });
      await addDoc(collection(db, ...L(), "historicoMesas"), {
        ...venda,
        pedidoOriginalId: docsMesa[0]?.id || "",
        pedidosOriginais: docsMesa.map((d) => d.id),
        status: "finalizada",
        criadoEm: serverTimestamp(),
      });
      for (const documento of resultado.docs) await deleteDoc(doc(db, ...L(), "pedidos", documento.id));
      // Matéria-prima: desconta o que a ficha técnica de cada produto usa (não trava o fechamento).
      baixarInsumos(itensVenda, "venda", true); // mesa: comeu no local

      await setDoc(
        doc(db, ...L(), "mesas", String(id)),
        {
          numero: Number(id),
          cliente: "",
          pagamentos: [],
          desconto: null,
        },
        { merge: true }
      );

      navigate("/mesas");
    } catch (erro) {
      console.error("Erro ao encerrar mesa:", erro);
      mostrarNotificacao("Erro ao encerrar a mesa.");
      setEncerrando(false);
    }
  }

  return (
    <div className="mesa-page md-pagina">
      {notificacao && <div className="toast">{notificacao}</div>}

      {editandoNomeCliente && (
        <div className="modal-overlay">
          <div className="modal-card">
            <div className="modal-icon">✏️</div>

            <h2>Nome do cliente</h2>

            <p>Identifique quem está usando a Mesa {id}.</p>

            <input
              className="input-cliente-mesa"
              type="text"
              placeholder="Ex: Allan"
              value={nomeClienteInput}
              onChange={(e) => setNomeClienteInput(e.target.value)}
              autoFocus
            />

            <div className="modal-acoes">
              <button
                type="button"
                className="modal-btn cancelar"
                onClick={() => {
                  setEditandoNomeCliente(false);
                  setNomeClienteInput(nomeCliente);
                }}
              >
                Cancelar
              </button>

              <button
                type="button"
                className="modal-btn confirmar"
                onClick={salvarNomeCliente}
              >
                Salvar
              </button>
            </div>
          </div>
        </div>
      )}

      {mostrarModalEncerrarMesa && etapaEncerrar === "opcoes" && (
        <div className="modal-overlay">
          <div className="modal-card">
            <div className="modal-icon">🍽️</div>

            <h2>Encerrar Mesa {id}?</h2>

            <p className="modal-total-encerrar">
              Total: <strong>R$ {formatarMoeda(totalGeralMesa)}</strong>
            </p>

            {(totalNoCartao(totalGeralMesa, taxas, "Débito").taxa > 0 || totalNoCartao(totalGeralMesa, taxas, "Crédito").taxa > 0) && (
              <p className="modal-cartao">
                No cartão: débito <strong>R$ {formatarMoeda(totalNoCartao(totalGeralMesa, taxas, "Débito").total)}</strong> · crédito{" "}
                <strong>R$ {formatarMoeda(totalNoCartao(totalGeralMesa, taxas, "Crédito").total)}</strong>
              </p>
            )}

            <p className="modal-aviso">
              O nome do cliente também será removido da mesa.
            </p>

            <div className="modal-acoes coluna">
              {MULTI && valorAPagarEncerrar > 0 && (
                <>
                  <button
                    type="button"
                    className="modal-btn pixqr-abrir"
                    onClick={abrirPixQr}
                    disabled={encerrando}
                  >
                    📲 Receber pelo Pix (QR Code)
                  </button>
                  <p className="pixqr-ou">Ou feche a conta e escolha a forma à mão (Pix fora do QR Code, dinheiro, cartão):</p>
                </>
              )}

              <button
                type="button"
                className="modal-btn confirmar"
                onClick={escolherEmitirComprovante}
                disabled={encerrando}
              >
                🖨️ Emitir comprovante
              </button>

              <button
                type="button"
                className="modal-btn secundario"
                onClick={confirmarEncerrarSemComprovante}
                disabled={encerrando}
              >
                Encerrar sem comprovante
              </button>

              <button
                type="button"
                className="modal-btn cancelar"
                onClick={() => setMostrarModalEncerrarMesa(false)}
                disabled={encerrando}
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {mostrarModalEncerrarMesa && etapaEncerrar === "pagamento" && (
        <div className="modal-overlay">
          <div className="modal-card">
            <div className="modal-icon">💳</div>

            <h2>Forma de pagamento</h2>

            <p className="modal-total-encerrar">
              Total: <strong>R$ {formatarMoeda(totalGeralMesa)}</strong>
            </p>
            {pagamentosMesa.length > 0 && (
              <p className="modal-total-encerrar">
                Já pago: <strong>R$ {formatarMoeda(totalPagoMesa(pagamentosMesa))}</strong> ({textoPagamentos(pagamentosMesa)})
                <br />
                {faltaDaConta(totalContaMesa, pagamentosMesa) > 0 ? (
                  <>Falta: <strong>R$ {formatarMoeda(faltaDaConta(totalContaMesa, pagamentosMesa))}</strong>: escolha como vai pagar o que falta (pode ser mais de uma forma).</>
                ) : (
                  <strong>Tudo já foi pago.</strong>
                )}
              </p>
            )}

            {valorAPagarEncerrar > 0 && pedidoMesa?.pedidoConta && (
              <p className="pedido-conta-cliente">
                O cliente pediu a conta: <b>{pedidoMesa.pedidoConta.forma}</b>
                {pedidoMesa.pedidoConta.forma === "Dinheiro" &&
                  (Number(pedidoMesa.pedidoConta.pagaCom) > 0 ? <> · vai pagar com <b>R$ {formatarMoeda(pedidoMesa.pedidoConta.pagaCom)}</b></> : <> · valor certo, sem troco</>)}
              </p>
            )}
            {valorAPagarEncerrar > 0 && (
              <FormasPagamento valor={valorAPagarEncerrar} partes={partesEncerrar} onChange={setPartesEncerrar} taxas={taxas} onDesconto={descontarSobra} />
            )}

            {valorAPagarEncerrar > 0 && (cortesiaLigada || fiadoLigado || entregadorLigado) && (
              <div className="md-sem-pagar">
                {cortesiaLigada && !pedindoFiado && !pedindoEntregador && (
                  <button type="button" className="ins-btn" disabled={encerrando} onClick={() => setConfirmaCortesia(true)}>
                    Cortesia da casa
                  </button>
                )}
                {entregadorLigado && !pedindoFiado && !pedindoEntregador && (
                  <button type="button" className="ins-btn" disabled={encerrando} onClick={() => setPedindoEntregador(true)}>
                    Conta do entregador
                  </button>
                )}
                {pedindoEntregador && (
                  <div className="md-fiado">
                    <label>
                      Qual entregador está comendo
                      <input autoFocus maxLength={40} placeholder="Nome do entregador" value={nomeEntregador} onChange={(e) => setNomeEntregador(e.target.value)} />
                    </label>
                    <p className="md-fiado-aviso">
                      A mesa fecha agora com R$ {formatarMoeda(totalGeralMesa)} descontados do que você deve a ele. O valor
                      não entra na gaveta hoje: sai da conta dele, em Entregador.
                    </p>
                    <div className="md-fiado-botoes">
                      <button type="button" className="ins-btn" onClick={() => { setPedindoEntregador(false); setNomeEntregador(""); }} disabled={encerrando}>
                        Cancelar
                      </button>
                      <button
                        type="button"
                        className="modal-btn confirmar"
                        disabled={encerrando || nomeEntregador.trim().length < 2}
                        onClick={() => encerrarMesa({ emitirComprovante: comComprovante, entregador: nomeEntregador.trim().slice(0, 40) })}
                      >
                        Descontar da conta dele
                      </button>
                    </div>
                  </div>
                )}
                {fiadoLigado && !pedindoFiado && !pedindoEntregador && (
                  <button type="button" className="ins-btn" disabled={encerrando} onClick={() => setPedindoFiado(true)}>
                    Fiado
                  </button>
                )}
                {pedindoFiado && (
                  <div className="md-fiado">
                    <label>
                      Quem está levando fiado
                      <input autoFocus maxLength={40} placeholder="Nome de quem vai pagar depois" value={nomeFiado} onChange={(e) => setNomeFiado(e.target.value)} />
                    </label>
                    <p className="md-fiado-aviso">
                      A mesa fecha agora com R$ {formatarMoeda(totalGeralMesa)} a receber. O valor não entra na gaveta hoje: fica
                      na caderneta até a dona dar baixa.
                    </p>
                    <div className="md-fiado-botoes">
                      <button type="button" className="ins-btn" onClick={() => { setPedindoFiado(false); setNomeFiado(""); }} disabled={encerrando}>
                        Cancelar
                      </button>
                      <button
                        type="button"
                        className="modal-btn confirmar"
                        disabled={encerrando || nomeFiado.trim().length < 2}
                        onClick={() => encerrarMesa({ emitirComprovante: comComprovante, fiado: nomeFiado.trim().slice(0, 40) })}
                      >
                        {encerrando ? "Encerrando..." : "Anotar e encerrar"}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {confirmaCortesia && (
              <div className="md-cortesia">
                <p>
                  A casa vai dar esta conta de <strong>R$ {formatarMoeda(totalGeralMesa)}</strong>. A comida sai do estoque
                  igual, e o valor aparece como cortesia no relatório - não entra como venda.
                </p>
                <div className="md-fiado-botoes">
                  <button type="button" className="ins-btn" onClick={() => setConfirmaCortesia(false)} disabled={encerrando}>
                    Cancelar
                  </button>
                  <button
                    type="button"
                    className="modal-btn confirmar"
                    disabled={encerrando}
                    onClick={() => encerrarMesa({ emitirComprovante: comComprovante, cortesia: true })}
                  >
                    {encerrando ? "Encerrando..." : "Dar a cortesia"}
                  </button>
                </div>
              </div>
            )}

            <div className="modal-acoes">
              <button
                type="button"
                className="modal-btn cancelar"
                onClick={() => setEtapaEncerrar("opcoes")}
                disabled={encerrando}
              >
                Voltar
              </button>

              <button
                type="button"
                className="modal-btn confirmar"
                onClick={confirmarEncerrarComComprovante}
                disabled={encerrando}
              >
                {encerrando ? "Encerrando..." : comComprovante ? "Imprimir e encerrar" : "Confirmar e encerrar"}
              </button>
            </div>
          </div>
        </div>
      )}

      {mostrarModalEncerrarMesa && etapaEncerrar === "pixqr" && pixQr && (
        <div className="modal-overlay">
          <div className="modal-card">
            <div className="modal-icon">📲</div>

            {pixQr.etapa === "escolher" && (
              <>
                <h2>Pix pelo QR Code</h2>
                <p className="modal-total-encerrar">Conta: <strong>R$ {formatarMoeda(valorAPagarEncerrar)}</strong></p>

                <div className="online-opcoes" role="radiogroup" aria-label="Como dividir a conta">
                  {[["inteira", "Conta inteira"], ["igual", "Dividir igual"], ["livre", "Valores diferentes"]].map(([v, t]) => (
                    <button type="button" key={v} className={pixQr.modo === v ? "ativo" : ""} aria-pressed={pixQr.modo === v} onClick={() => setPixQr((s) => ({ ...s, modo: v }))}>
                      {t}
                    </button>
                  ))}
                </div>

                {pixQr.modo === "igual" && (
                  <div className="pixqr-split">
                    <div className="pixqr-contador">
                      <button type="button" onClick={() => setPixQr((s) => ({ ...s, n: Math.max(2, (s.n || 2) - 1) }))} aria-label="Menos pessoas">−</button>
                      <span className="pixqr-n">{pixQr.n} <small>pessoas</small></span>
                      <button type="button" onClick={() => setPixQr((s) => ({ ...s, n: Math.min(50, (s.n || 2) + 1) }))} aria-label="Mais pessoas">+</button>
                    </div>
                    <p className="pixqr-previa">Cada pessoa paga mais ou menos <strong>R$ {formatarMoeda(valorAPagarEncerrar / Math.max(1, pixQr.n))}</strong>. A taxa do Pix entra em cada parte, por igual.</p>
                  </div>
                )}

                {pixQr.modo === "livre" && (
                  <div className="pixqr-split">
                    {pixQr.livres.map((v, i) => (
                      <div className="pixqr-livre-linha" key={i}>
                        <span>Pessoa {i + 1}</span>
                        <label>R$ <input inputMode="decimal" value={v} onChange={(e) => setPixQr((s) => ({ ...s, livres: s.livres.map((x, k) => (k === i ? e.target.value : x)) }))} placeholder="0,00" /></label>
                        {pixQr.livres.length > 1 && <button type="button" className="pixqr-x" onClick={() => setPixQr((s) => ({ ...s, livres: s.livres.filter((_, k) => k !== i) }))} aria-label="Tirar pessoa">✕</button>}
                      </div>
                    ))}
                    <button type="button" className="modal-btn secundario" onClick={() => setPixQr((s) => ({ ...s, livres: [...s.livres, ""] }))}>+ Adicionar pessoa</button>
                    {(() => {
                      const soma = pixQr.livres.reduce((a, x) => a + (Math.round((Number(String(x).replace(",", ".")) || 0) * 100) / 100), 0);
                      const falta = Math.round((valorAPagarEncerrar - soma) * 100) / 100;
                      return (
                        <p className="pixqr-previa">
                          Somado: <strong>R$ {formatarMoeda(soma)}</strong>
                          {Math.abs(falta) >= 0.01 ? (falta > 0 ? ` · falta R$ ${formatarMoeda(falta)}` : ` · passou R$ ${formatarMoeda(-falta)}`) : " · bate certo ✓"}
                        </p>
                      );
                    })()}
                  </div>
                )}

                <div className="modal-acoes">
                  <button type="button" className="modal-btn cancelar" onClick={fecharPixQr}>Voltar</button>
                  <button
                    type="button"
                    className="modal-btn confirmar"
                    onClick={() => {
                      if (pixQr.modo === "inteira") iniciarCobranca([valorAPagarEncerrar]);
                      else if (pixQr.modo === "igual") iniciarCobranca(dividirIgual(valorAPagarEncerrar, pixQr.n));
                      else iniciarCobranca(pixQr.livres.map((x) => Number(String(x).replace(",", ".")) || 0));
                    }}
                  >
                    Gerar Pix
                  </button>
                </div>
              </>
            )}

            {pixQr.etapa === "cobrando" && (() => {
              const sh = pixQr.shares[pixQr.atual] || {};
              const n = pixQr.shares.length;
              return (
                <>
                  <h2>{n > 1 ? `Pix · pessoa ${pixQr.atual + 1} de ${n}` : "Pix pelo QR Code"}</h2>
                  {n > 1 && (
                    <div className="pixqr-progresso">
                      {pixQr.shares.map((s2, i) => (
                        <span key={i} className={`pixqr-bolha ${s2.pago ? "pago" : i === pixQr.atual ? "ativo" : ""}`}>{s2.pago ? "✓" : i + 1}</span>
                      ))}
                    </div>
                  )}

                  {sh.carregando && <p className="modal-total-encerrar">Gerando o código do Pix…</p>}

                  {sh.erro && (
                    <>
                      <p className="modal-cartao">{sh.erro}</p>
                      <div className="modal-acoes">
                        <button type="button" className="modal-btn cancelar" onClick={fecharPixQr}>Cancelar</button>
                        <button type="button" className="modal-btn confirmar" onClick={() => gerarParte(pixQr.atual, sh.valor)}>Tentar de novo</button>
                      </div>
                    </>
                  )}

                  {!sh.carregando && !sh.erro && sh.pixId && (
                    <>
                      <p className="modal-total-encerrar">
                        {n > 1 ? "Esta pessoa paga " : "O cliente paga "}<strong>R$ {formatarMoeda(sh.cobrar)}</strong>
                        {sh.taxa > 0 && (
                          <>
                            <br />
                            <span className="pixqr-taxa">Você recebe R$ {formatarMoeda(sh.valor)} — a taxa do Pix (R$ {formatarMoeda(sh.taxa)}) fica por conta de quem paga.</span>
                          </>
                        )}
                      </p>

                      {sh.img && <img className="pixqr-img" src={`data:image/png;base64,${sh.img}`} alt="QR Code do Pix" width={220} height={220} />}

                      {sh.payload && (
                        <div className="pixqr-copia">
                          <code>{sh.payload}</code>
                          <button type="button" className="modal-btn secundario" onClick={() => { navigator.clipboard?.writeText(sh.payload); mostrarNotificacao("Código Pix copiado."); }}>
                            Copiar código Pix
                          </button>
                        </div>
                      )}

                      <p className="pixqr-espera">{n > 1 ? "Assim que esta pessoa pagar, passa para a próxima sozinho." : "Assim que o cliente pagar, a mesa fecha sozinha."}</p>

                      <div className="modal-acoes">
                        <button type="button" className="modal-btn cancelar" onClick={fecharPixQr} disabled={encerrando}>Cancelar</button>
                      </div>
                    </>
                  )}
                </>
              );
            })()}
          </div>
        </div>
      )}

      {mostrarPedidoMesa && pedidoMesa && (
        <div className="modal-overlay" onClick={fecharPedidoMesa}>
          <div className="pm-folha" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={`Pedido da mesa ${id}`}>
            <div className="pm-topo">
              <div>
                <span>Comanda</span>
                <h2>
                  Mesa {id}
                  {nomeCliente ? ` · ${nomeCliente}` : ""}
                </h2>
              </div>
              <button type="button" className="pm-fechar" onClick={fecharPedidoMesa} aria-label="Fechar" data-fechar>✕</button>
            </div>
            <div className="pm-lista">
              {itensMesa.map((item) => (
                <div className="pm-linha" key={item.nome}>
                  <div className="pm-info">
                    <strong>{partesItem(item).nome}</strong>
                    {partesItem(item).detalhes.length > 0 && (
                      <span className="pm-det">
                        {partesItem(item).detalhes.map((d, i) => <span key={i} className={item.saiuDiferente && !detalhesMontagem(item.saiuDiferente.pedido).some((x) => x.toLowerCase() === d.toLowerCase()) ? "pm-troca" : undefined}>{d}</span>)}
                        {item.saiuDiferente && detalhesMontagem(item.saiuDiferente.pedido).filter((x) => !partesItem(item).detalhes.some((d) => d.toLowerCase() === x.toLowerCase())).map((x, i) => <span key={`p${i}`} className="pm-pedido">{x.charAt(0).toUpperCase() + x.slice(1)}</span>)}
                      </span>
                    )}
                    <span className="pm-cada">R$ {formatarMoeda(item.preco)} cada</span>
                    {item.saiuDiferente && <span className="pm-saiu">Saiu diferente · cliente ficou</span>}
                    <span className="pm-botoes">
                      {produtoPorId(item.produtoId) && abreEscolha(produtoPorId(item.produtoId), montarLigado) && (
                        <>
                          <button type="button" className="pm-editar" onClick={() => editarSalvo(item)}>
                            Editar
                          </button>
                          {dinheiroCompleto && (
                            <button type="button" className="pm-editar pm-dif" onClick={() => saiuDiferente(item)}>
                              Saiu diferente
                            </button>
                          )}
                        </>
                      )}
                      <button type="button" className={`pm-editar btn-viagem${item.viagem ? " on" : ""}`} onClick={() => alternarViagemMesa(item)} aria-pressed={!!item.viagem}>
                        {item.viagem ? "🛍️ Para viagem ✓" : "🛍️ Para viagem"}
                      </button>
                    </span>
                  </div>
                  <div className="pm-lado">
                    <b>R$ {formatarMoeda(Number(item.preco || 0) * Number(item.qtd || 0))}</b>
                    <div className="pm-qtd">
                      <button type="button" onClick={() => diminuirItemMesa(item)} aria-label={Number(item.qtd) === 1 ? `Tirar ${item.nome}` : `Menos 1 ${item.nome}`}>
                        {Number(item.qtd) === 1 ? "🗑️" : "−"}
                      </button>
                      <span>{item.qtd}</span>
                      <button type="button" onClick={() => aumentarItemMesa(item)} aria-label={`Mais 1 ${item.nome}`}>+</button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {descontoValor > 0 && (
              <div className="pm-total pm-desconto">
                <span>{textoDoDesconto(descontoMesa)}</span>
                <strong>− R$ {formatarMoeda(descontoValor)}</strong>
              </div>
            )}
            <div className="pm-total">
              <span>Total da mesa</span>
              <strong>R$ {formatarMoeda(totalContaMesa)}</strong>
            </div>

            <button type="button" className="pm-ok" onClick={fecharPedidoMesa}>
              Pronto
            </button>
          </div>
        </div>
      )}

      {saiuDif?.prato && (
        <div className="modal-overlay" onClick={() => { setSaiuDif(null); setMostrarPedidoMesa(true); }}>
          <div className="modal-card motivo-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Saiu diferente">
            <div className="motivo-topo">
              <h2>Saiu diferente</h2>
              <button type="button" className="motivo-x" data-fechar onClick={() => { setSaiuDif(null); setMostrarPedidoMesa(true); }} aria-label="Fechar">×</button>
            </div>
            <div className="motivo-item">
              <div className="motivo-item-l1"><strong>{partesItem(itensMesa.find((i) => i.nome === saiuDif.nome) || {}).nome}</strong></div>
              <div className="motivo-item-det">
                {detalhesMontagem(saiuDif.prato.montagem).map((d, i) => <span key={i}>{d.charAt(0).toUpperCase() + d.slice(1)}</span>)}
              </div>
            </div>
            <p className="motivo-nota">O cliente ficou com o prato: o preço continua o mesmo e o estoque baixa pelo que saiu.</p>
            <div className="motivo-lab">Motivo</div>
            <div className="motivo-ops">
              {["Saiu errado da cozinha", "Acabou o ingrediente", "Pedido trocado"].map((m) => (
                <button type="button" key={m} className={saiuMotivo === m ? "on" : ""} onClick={() => setSaiuMotivo(m)}>{m}</button>
              ))}
            </div>
            <div className="motivo-botoes">
              <button type="button" className="modal-btn cancelar" onClick={() => { setSaiuDif(null); setMostrarPedidoMesa(true); }}>Cancelar</button>
              <button type="button" className="motivo-tirar motivo-salvar" disabled={!saiuMotivo} onClick={() => confirmarSaiuDiferente(saiuMotivo)}>Salvar</button>
            </div>
          </div>
        </div>
      )}

      {pedirMotivo && (
        <div className="modal-overlay" onClick={() => setPedirMotivo(null)}>
          <div className="modal-card motivo-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Tirar da comanda">
            <div className="motivo-topo">
              <h2>Tirar da comanda</h2>
              <button type="button" className="motivo-x" data-fechar onClick={() => setPedirMotivo(null)} aria-label="Fechar">×</button>
            </div>
            <div className="motivo-item">
              <div className="motivo-item-l1">
                <strong>1x {pedirMotivo.nome}</strong>
                <strong>R$ {formatarMoeda(pedirMotivo.preco)}</strong>
              </div>
              {pedirMotivo.detalhes.length > 0 && (
                <div className="motivo-item-det">
                  {pedirMotivo.detalhes.map((d, i) => (
                    <span key={i}>{d}</span>
                  ))}
                </div>
              )}
            </div>
            <div className="motivo-lab">Motivo</div>
            <div className="motivo-ops">
              {MOTIVOS_PEDIDO.map((m) => (
                <button type="button" key={m} className={motivoEscolhido === m ? "on" : ""} onClick={() => { setMotivoEscolhido(m); setMotivoOutro(""); }}>
                  {m}
                </button>
              ))}
            </div>
            <input className="motivo-outro-campo" placeholder="Outro motivo" value={motivoOutro} maxLength={100} onChange={(e) => { setMotivoOutro(e.target.value); setMotivoEscolhido(""); }} />
            <div className="motivo-botoes">
              <button type="button" className="modal-btn cancelar" onClick={() => setPedirMotivo(null)}>Cancelar</button>
              <button
                type="button"
                className="motivo-tirar"
                disabled={!(motivoEscolhido || motivoOutro.trim())}
                onClick={async () => {
                  const f = pedirMotivo.fazer;
                  const motivo = motivoEscolhido || motivoOutro.trim();
                  setPedirMotivo(null);
                  await f(motivo);
                }}
              >
                Tirar item
              </button>
            </div>
          </div>
        </div>
      )}

      {paraImprimir && (
        <div className="modal-overlay">
          <div className="modal-card">
            <div className="modal-icon">🖨️</div>
            <h2>{paraImprimir.viagem ? "Para viagem" : paraImprimir.alterado ? "Pedido alterado" : "Pedido salvo"}</h2>
            <p>
              {paraImprimir.viagem
                ? `Avisar a cozinha para embalar: ${paraImprimir.itens.map((i) => `${i.qtd}x ${i.nome}`).join(", ")}?`
                : paraImprimir.alterado
                ? [
                    paraImprimir.itens.length ? `Imprimir na cozinha só o que entrou: ${paraImprimir.itens.map((i) => `${i.qtd}x ${i.nome}`).join(", ")}` : "",
                    paraImprimir.saiu?.length ? `${paraImprimir.itens.length ? " e o que" : "Imprimir na cozinha o que"} saiu: ${paraImprimir.saiu.map((i) => `${i.qtd}x ${i.nome}`).join(", ")}` : "",
                  ].join("") + "?"
                : `Imprimir ${paraImprimir.itens.reduce((s, i) => s + Number(i.qtd || 0), 0)} item(ns) na cozinha?`}
            </p>
            <div className="modal-acoes">
              <button
                type="button"
                className="modal-btn cancelar"
                onClick={() => {
                  const voltar = paraImprimir?.voltar;
                  setParaImprimir(null);
                  if (voltar) voltarAoPainel();
                }}
              >
                Agora não
              </button>
              <button type="button" className="modal-btn confirmar" onClick={confirmarImpressaoCozinha} data-atalho="F1">
                Imprimir na cozinha
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="md-topo">
        <button type="button" className="md-voltar" onClick={() => navigate("/")} aria-label="Voltar">←</button>
        <div className="md-mesa">
          <small>Comanda</small>
          <h1>
            Mesa {id}
            <button type="button" className="md-nome" onClick={() => setEditandoNomeCliente(true)} aria-label="Nome do cliente">
              {nomeCliente || "Nome"}
            </button>
          </h1>
          {atendenteLigado && atendentesMesa.length > 0 && (
            <small className="md-atende">Atende {juntarNomes(atendentesMesa)}</small>
          )}
        </div>
        <div className="md-total">
          <small>{jaPagoMesa > 0 ? "Falta" : "Total"}</small>
          <strong>R$ {formatarMoeda(faltaGeralMesa)}</strong>
          {jaPagoMesa > 0 && (
            <small className="md-total-pago">
              Já pago R$ {formatarMoeda(jaPagoMesa)} de R$ {formatarMoeda(totalGeralMesa)}
            </small>
          )}
        </div>
      </div>

      {/* Dois modelos de botões, por loja (chave "botoes-soltos"):
          DESLIGADA (o padrão): dois botões. A pilha de tracejados iguais tinha virado cinco e
          tapava o Total; o que é da conta (parcial, imprimir, desconto, taxa, cover) mora dentro
          de "Conta".
          LIGADA: cada coisa no seu botão, como era antes da janela. Quem imprime comanda e faz
          conta parcial o tempo todo perde um clique em cada uma com a janela no meio. */}
      <div className={botoesSoltos ? "md-acoes md-acoes-soltos" : "md-acoes"}>
      {/* Quem está lançando: aparelho de bar passa de mão em mão. */}
      <QuemSou />
      {!botoesSoltos ? (
        <>
          {totalItensMesa > 0 && (
            <button type="button" className="btn-imprimir-comanda" onClick={() => setJanelaConta(true)}>
              {jaPagoMesa > 0 ? `Conta · falta R$ ${formatarMoeda(faltaGeralMesa)}` : `Conta · R$ ${formatarMoeda(totalGeralMesa)}`}
            </button>
          )}

          {totalItensMesa > 0 && (
            <button type="button" className="btn-imprimir-comanda" onClick={() => setTrocarMesa({ numero: "", erro: "", indo: false, ocupada: null })}>
              Trocar de mesa
            </button>
          )}

          {totalItensMesa > 0 && (
            <button type="button" className="btn-imprimir-comanda" onClick={() => setIrBalcao({ indo: false, erro: "" })}>
              Passar para o balcão
            </button>
          )}
        </>
      ) : (
        <>
      {totalItensMesa > 0 && (
        <button type="button" className="btn-imprimir-comanda" onClick={() => setContaParcial(true)}>
          Conta parcial (caixa){pagamentosMesa.length ? ` · falta R$ ${formatarMoeda(faltaDaConta(totalContaMesa, pagamentosMesa))}` : ""}
        </button>
      )}

      {/* Nenhum botão desta tela vai para a cozinha: a comanda da cozinha sai ao salvar o pedido.
          Aqui é tudo impressora do caixa, e está escrito em cada botão. */}
      {configImpressora.habilitada && totalItensMesa > 0 && (
        <button className="btn-imprimir-comanda" onClick={imprimirComandaManual} data-atalho="F1">
          Imprimir comanda (caixa)
        </button>
      )}

      {totalItensMesa > 0 && (
        <button type="button" className="btn-imprimir-comanda" onClick={() => pedirSenha(abrirDesconto)}>
          {descontoValor > 0 ? `Desconto · − R$ ${formatarMoeda(descontoValor)}` : "Desconto"}
        </button>
      )}

      {/* Os 10% e o cover ficam AQUI, junto do Desconto, e não escondidos dentro de "Ver pedido":
          é nesta tela que o garçom mexe na conta. Só aparecem quando a loja cobra. */}
      {servicoCover.servico.ligado && totalItensMesa > 0 && (
        <button
          type="button"
          className="btn-imprimir-comanda"
          onClick={() => salvarNaMesa({ semServico: !semServico }, semServico ? "Pôs os 10% na conta" : "Tirou os 10% da conta")}
          aria-pressed={!semServico}
        >
          {semServico
            ? "Taxa de serviço: cliente não vai pagar · pôr de volta"
            : `Taxa de serviço (${String(servicoCover.servico.pct).replace(".", ",")}%) · R$ ${formatarMoeda(contaGeralMesa.servico)} · tirar`}
        </button>
      )}

      {coverVale && totalItensMesa > 0 && (
        <div className="md-cover-linha">
          <span>Pessoas na mesa (cover)</span>
          <button type="button" onClick={() => salvarNaMesa({ pessoas: Math.max(0, pessoas - 1) })} aria-label="Menos uma pessoa">−</button>
          <strong>{pessoas}</strong>
          <button type="button" onClick={() => salvarNaMesa({ pessoas: pessoas + 1 })} aria-label="Mais uma pessoa">+</button>
          <button
            type="button"
            className="md-cover-tirar"
            onClick={() => salvarNaMesa({ semCover: !semCover }, semCover ? "Pôs o cover na conta" : "Tirou o cover da conta")}
          >
            {semCover ? "pôr de volta" : "tirar"}
          </button>
        </div>
      )}

      {totalItensMesa > 0 && (
        <button type="button" className="btn-imprimir-comanda" onClick={() => setTrocarMesa({ numero: "", erro: "", indo: false, ocupada: null })}>
          Trocar de mesa
        </button>
      )}

      {totalItensMesa > 0 && (
        <button type="button" className="btn-imprimir-comanda" onClick={() => setIrBalcao({ indo: false, erro: "" })}>
          Passar para o balcão
        </button>
      )}
        </>
      )}
      </div>

      {janelaSenha}

      {janelaConta && (
        <div className="modal-overlay">
          <div className="modal-card md-conta">
            <div className="modal-icon">🧾</div>
            <h2>Conta da Mesa {id}</h2>
            <div className="md-conta-soma">
              <p><span>Consumo</span><span>R$ {formatarMoeda(totalMesa + total)}</span></p>
              {descontoValor > 0 && (
                <p><span>{textoDoDesconto(descontoMesa)}</span><span>− R$ {formatarMoeda(descontoValor)}</span></p>
              )}
              {extrasMesa.map((x) => (
                <p key={x.nome}><span>{x.nome}</span><span>R$ {formatarMoeda(x.valor)}</span></p>
              ))}
              <p className="md-conta-total"><span>Total</span><strong>R$ {formatarMoeda(totalGeralMesa)}</strong></p>
              {jaPagoMesa > 0 && (
                <>
                  <p><span>Já pago</span><span>− R$ {formatarMoeda(jaPagoMesa)}</span></p>
                  <p className="md-conta-total"><span>Falta</span><strong>R$ {formatarMoeda(faltaGeralMesa)}</strong></p>
                </>
              )}
            </div>

            <div className="md-conta-botoes">
              <button type="button" onClick={() => { setJanelaConta(false); setContaParcial(true); }}>
                Conta parcial (caixa){pagamentosMesa.length ? ` · falta R$ ${formatarMoeda(faltaDaConta(totalContaMesa, pagamentosMesa))}` : ""}
              </button>
              {/* Impressora do caixa, nunca a da cozinha: aquela sai sozinha ao salvar o pedido. */}
              {configImpressora.habilitada && (
                <button type="button" onClick={() => { setJanelaConta(false); imprimirComandaManual(); }}>
                  Imprimir comanda (caixa)
                </button>
              )}
              <button type="button" onClick={() => { setJanelaConta(false); pedirSenha(abrirDesconto); }}>
                {descontoValor > 0 ? `Desconto · − R$ ${formatarMoeda(descontoValor)}` : "Desconto"}
              </button>
              {servicoCover.servico.ligado && (
                <button
                  type="button"
                  className={semServico ? "fora" : ""}
                  onClick={() => salvarNaMesa({ semServico: !semServico }, semServico ? "Pôs os 10% na conta" : "Tirou os 10% da conta")}
                  aria-pressed={!semServico}
                >
                  {semServico
                    ? "Taxa de serviço: cliente não vai pagar · pôr de volta"
                    : `Taxa de serviço (${String(servicoCover.servico.pct).replace(".", ",")}%) · tirar desta conta`}
                </button>
              )}
            </div>

            {coverVale && (
              <div className="md-cover-linha">
                <span>Pessoas na mesa (cover)</span>
                <button type="button" onClick={() => salvarNaMesa({ pessoas: Math.max(0, (pessoas ?? 1) - 1) })} aria-label="Menos uma pessoa">−</button>
                <strong>{pessoas ?? 1}</strong>
                <button type="button" onClick={() => salvarNaMesa({ pessoas: (pessoas ?? 1) + 1 })} aria-label="Mais uma pessoa">+</button>
                <button
                  type="button"
                  className="md-cover-tirar"
                  onClick={() => salvarNaMesa({ semCover: !semCover }, semCover ? "Pôs o cover na conta" : "Tirou o cover da conta")}
                >
                  {semCover ? "pôr de volta" : "tirar"}
                </button>
              </div>
            )}

            <button type="button" className="btn-imprimir-comanda" onClick={() => setJanelaConta(false)}>Fechar</button>
          </div>
        </div>
      )}

      {janelaDesconto && (
        <div className="modal-overlay">
          <div className="modal-card md-desconto">
            <div className="modal-icon">🏷️</div>
            <h2>Desconto na Mesa {id}</h2>
            <p>Comanda: R$ {formatarMoeda(totalMesa)}</p>
            <div className="md-desconto-tipo" role="group" aria-label="Tipo de desconto">
              <button type="button" className={janelaDesconto.tipo === "valor" ? "ativo" : ""} onClick={() => setJanelaDesconto({ ...janelaDesconto, tipo: "valor", erro: "" })}>R$</button>
              <button type="button" className={janelaDesconto.tipo === "pct" ? "ativo" : ""} onClick={() => setJanelaDesconto({ ...janelaDesconto, tipo: "pct", erro: "" })}>%</button>
            </div>
            <input
              className="input-cliente-mesa"
              type="text"
              inputMode="decimal"
              placeholder={janelaDesconto.tipo === "pct" ? "Ex: 10 (%)" : "Ex: 5,00 (R$)"}
              value={janelaDesconto.valor}
              onChange={(e) => setJanelaDesconto({ ...janelaDesconto, valor: e.target.value.replace(/[^\d.,]/g, ""), erro: "" })}
              onKeyDown={(e) => e.key === "Enter" && confirmarDesconto()}
              autoFocus
            />
            <input
              className="input-cliente-mesa"
              type="text"
              maxLength={80}
              placeholder="Motivo (opcional)"
              value={janelaDesconto.motivo}
              onChange={(e) => setJanelaDesconto({ ...janelaDesconto, motivo: e.target.value })}
              onKeyDown={(e) => e.key === "Enter" && confirmarDesconto()}
            />
            {(() => {
              const v = Math.round(Number(String(janelaDesconto.valor).replace(",", ".")) * 100) / 100;
              const d = valorDoDesconto({ tipo: janelaDesconto.tipo, valor: v }, totalMesa);
              return d > 0 ? (
                <p className="md-desconto-previa">
                  Desconto <b>− R$ {formatarMoeda(d)}</b> · a mesa fica <b>R$ {formatarMoeda(totalMesa - d)}</b>
                </p>
              ) : null;
            })()}
            {janelaDesconto.erro && <p style={{ color: "#b91c1c", fontWeight: 700 }}>{janelaDesconto.erro}</p>}
            <div className="modal-acoes">
              <button type="button" className="modal-btn cancelar" onClick={() => setJanelaDesconto(null)}>
                Cancelar
              </button>
              {descontoMesa && (
                <button type="button" className="modal-btn cancelar" onClick={() => salvarDesconto(null)}>
                  Tirar desconto
                </button>
              )}
              <button type="button" className="modal-btn confirmar" onClick={confirmarDesconto}>
                Aplicar
              </button>
            </div>
          </div>
        </div>
      )}

      {irBalcao && (
        <div className="modal-overlay">
          <div className="modal-card">
            <div className="modal-icon">🛍️</div>
            <h2>Passar para o balcão</h2>
            {jaPagoMesa > 0 || descontoMesa ? (
              <p>
                Essa mesa já tem {jaPagoMesa > 0 ? "pagamento lançado" : "desconto"}. O pedido de balcão não guarda{" "}
                {jaPagoMesa > 0 ? "pagamento parcial" : "desconto"}, então passar agora apagaria isso. Encerre pela própria mesa.
              </p>
            ) : (
              <p>
                Tudo o que está na Mesa {id} vira um pedido de balcão em nome de{" "}
                <strong>{String(nomeCliente || "").trim() || `Mesa ${id}`}</strong>, e a mesa fica livre. Os itens e os preços vão do
                jeito que estão.
              </p>
            )}
            {irBalcao.erro && <p style={{ color: "#b91c1c", fontWeight: 700 }}>{irBalcao.erro}</p>}
            <div className="modal-acoes">
              <button type="button" className="modal-btn cancelar" onClick={() => setIrBalcao(null)} disabled={irBalcao.indo}>
                Cancelar
              </button>
              {!(jaPagoMesa > 0 || descontoMesa) && (
                <button type="button" className="modal-btn confirmar" onClick={passarParaBalcao} disabled={irBalcao.indo}>
                  {irBalcao.indo ? "Passando…" : "Passar"}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {trocarMesa && (
        <div className="modal-overlay">
          <div className="modal-card">
            <div className="modal-icon">🔁</div>
            {trocarMesa.ocupada ? (
              <>
                <h2>Mesa {trocarMesa.ocupada} já está aberta</h2>
                <p>Juntar a comanda da Mesa {id} com a da Mesa {trocarMesa.ocupada}? Tudo fica na Mesa {trocarMesa.ocupada}.</p>
              </>
            ) : (
              <>
                <h2>Trocar de mesa</h2>
                <p>Lançou na mesa errada? Tudo o que está na Mesa {id} (pedidos, nome e o que já foi pago) passa para a mesa certa.</p>
                <input
                  className="input-cliente-mesa"
                  type="number"
                  inputMode="numeric"
                  min="1"
                  placeholder="Número da mesa certa"
                  value={trocarMesa.numero}
                  onChange={(e) => setTrocarMesa({ ...trocarMesa, numero: e.target.value, erro: "" })}
                  onKeyDown={(e) => e.key === "Enter" && !trocarMesa.indo && trocarDeMesa()}
                  autoFocus
                />
              </>
            )}
            {trocarMesa.erro && <p style={{ color: "#b91c1c", fontWeight: 700 }}>{trocarMesa.erro}</p>}
            <div className="modal-acoes">
              <button type="button" className="modal-btn cancelar" onClick={() => setTrocarMesa(null)} disabled={trocarMesa.indo}>
                Cancelar
              </button>
              <button type="button" className="modal-btn confirmar" onClick={() => trocarDeMesa(!!trocarMesa.ocupada)} disabled={trocarMesa.indo}>
                {trocarMesa.indo ? "Trocando…" : trocarMesa.ocupada ? "Juntar" : "Trocar"}
              </button>
            </div>
          </div>
        </div>
      )}

      {contaParcial && (
        <ContaParcial
          mesa={id}
          itens={itensMesa}
          itensPorPessoa={itensBrutosMesa}
          total={totalContaMesa}
          naoSalvo={total}
          pagamentos={pagamentosMesa}
          taxas={taxas}
          podeImprimir={configImpressora.habilitada}
          onFechar={() => setContaParcial(false)}
          onImprimir={async () => {
            const abriu = await imprimirComandaAgora(itensMesa, totalMesa, `CONTA PARCIAL (a mesa continua aberta)${pagamentosMesa.length ? ` · Já pago R$ ${formatarMoeda(totalPagoMesa(pagamentosMesa))} · Falta R$ ${formatarMoeda(faltaDaConta(totalContaMesa, pagamentosMesa))}` : ""}`, "salao");
            if (!abriu) mostrarNotificacao("O celular bloqueou a janela de impressão. Libere as janelas (pop-ups) do site e tente de novo.");
          }}
          onReceber={async (partes, troco) => {
            // Uma pessoa pode pagar em mais de uma forma: cada forma vira um pagamento (todos gravados juntos).
            const agora = new Date().toISOString();
            const novos = partes.map((p, k) => ({ id: `p${Date.now()}${k}`, ...p, em: agora, por: auth.currentUser?.email || "" }));
            await setDoc(doc(db, ...L(), "mesas", String(id)), { numero: Number(id), pagamentos: [...pagamentosMesa, ...novos] }, { merge: true });
            mostrarNotificacao(`Recebido: ${textoPagamentos(partes)}${troco > 0 ? ` · Troco R$ ${formatarMoeda(troco)}` : ""}.`);
            registrar({ area: "dinheiro", acao: "Recebeu parte da conta", mesa: id, texto: `Mesa ${id}: ${textoPagamentos(partes)}${troco > 0 ? ` · troco R$ ${formatarMoeda(troco)}` : ""}`, valor: partes.reduce((t, x) => t + Number(x.valor || 0), 0) });
          }}
          onTirar={async (p) => {
            await setDoc(doc(db, ...L(), "mesas", String(id)), { pagamentos: pagamentosMesa.filter((x) => x.id !== p.id) }, { merge: true });
            mostrarNotificacao("Pagamento desfeito.");
            registrar({ area: "dinheiro", acao: "Desfez pagamento", mesa: id, texto: `Mesa ${id}: ${textoPagamentos([p])}`, valor: -Number(p.valor || 0) });
          }}
        />
      )}

      {pedidoMesa && totalItensMesa > 0 && (
        <button type="button" className="pm-resumo" onClick={() => setMostrarPedidoMesa(true)}>
          <span className="pm-resumo-icone" aria-hidden="true">🧾</span>
          <span className="pm-resumo-texto">
            <small>Já na comanda</small>
            <strong>
              {totalItensMesa} {totalItensMesa === 1 ? "item" : "itens"} · R$ {formatarMoeda(totalMesa)}
            </strong>
          </span>
          <span className="pm-resumo-ver">Ver pedido ›</span>
        </button>
      )}

      {itensPedido.length > 0 && (
        <div className="resumo-pedido">
          <h3>Pedido atual</h3>

          {itensPedido.map((item) => (
            <div className="resumo-linha" key={item.nome}>
              <span className="resumo-ajuste">
                <button type="button" onClick={() => ajustarItemPedido(item.nome, -1)} aria-label={`Tirar 1 ${item.nome}`}>−</button>
                <b>{item.qtd}</b>
                <button type="button" onClick={() => ajustarItemPedido(item.nome, 1)} aria-label={`Mais 1 ${item.nome}`}>+</button>
              </span>
              <span className="resumo-nome">
                {item.nome}
                {item.montagem && produtoPorId(item.produtoId) && (
                  <button type="button" className="resumo-editar" onClick={() => editarLinha(item)}>
                    Editar
                  </button>
                )}
                <button type="button" className={`resumo-editar btn-viagem${item.viagem ? " on" : ""}`} onClick={() => alternarViagem(item.nome)} aria-pressed={!!item.viagem}>
                  {item.viagem ? "🛍️ Para viagem ✓" : "🛍️ Para viagem"}
                </button>
              </span>
              <strong>R$ {formatarMoeda(item.preco * item.qtd)}</strong>
            </div>
          ))}
        </div>
      )}

      {montando && (
        <MontarPrato
          podeTrocarValor
          key={saiuDif ? `d:${saiuDif.nome}` : editandoSalvo ? `s:${editandoSalvo}` : editando || "novo"}
          produto={montando}
          foto={fotos[montando.id] || null}
          fotos={fotos}
          bebidas={editando || editandoSalvo || saiuDif ? [] : sugestoesBebida(produtos)}
          permitirOutros
          inicial={saiuDif ? itensMesa.find((i) => i.nome === saiuDif.nome)?.montagem || null : editandoSalvo ? itensMesa.find((i) => i.nome === editandoSalvo)?.montagem || null : editando ? pedido[editando]?.montagem : null}
          textoBotao={saiuDif ? "Isso foi o que saiu" : editando || editandoSalvo ? "Salvar alteração" : "Adicionar"}
          onAdicionar={adicionarMontado}
          onFechar={() => { setMontando(null); setEditando(null); if (saiuDif) { setSaiuDif(null); setMostrarPedidoMesa(true); } if (editandoSalvo) { setEditandoSalvo(null); setMostrarPedidoMesa(true); } }}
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

      {!organizarAberto && (
        <>
          <div className="titulo-secao-linha">
            <h2 className="titulo-secao">Adicionar pedido</h2>
            {produtos.length > 0 && (
              <button type="button" className="btn-organizar-categorias" onClick={() => { setOrganizarAberto(true); setOrganizandoCategorias(true); }}>
                ↕ Organizar
              </button>
            )}
          </div>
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
          {precificando && <PrecoNaHora item={precificando} onFechar={() => setPrecificando(null)} onConfirmar={(v) => adicionarComPreco(precificando, v)} />}
          {trocandoValor && (
            <TrocarValor
              item={trocandoValor}
              onFechar={() => setTrocandoValor(null)}
              onConfirmar={(v, nota) => salvarTrocaDeValor(trocandoValor, v, nota)}
            />
          )}
          {pesando && (
            <PesarItem item={pesando} onFechar={() => setPesando(null)} onConfirmar={(kg) => adicionarPesado(pesando, kg)} />
          )}
        </>
      )}

      {organizarAberto && (() => {
        const fechar = () => { setOrganizarAberto(false); setOrganizandoCategorias(false); setCategoriaOrganizando(""); };
        const catProdutos = categoriasOrganizar.find((c) => c.categoria === categoriaOrganizando) || categoriasOrganizar[0];
        const setas = (i, total, mover, nome) => (
          <span className="org-setas">
            <button type="button" disabled={i === 0} onClick={() => mover(i, -1)} aria-label={`Subir ${nome}`}>▲</button>
            <button type="button" disabled={i === total - 1} onClick={() => mover(i, 1)} aria-label={`Descer ${nome}`}>▼</button>
          </span>
        );
        return (
          <div className="md-organizar org">
            <div className="org-topo">
              <div>
                <h2>Organizar o cardápio</h2>
                <p>Toque em ▲ ▼ para mudar a ordem. Já fica salvo em todos os aparelhos.</p>
              </div>
              <button type="button" className="org-pronto" onClick={fechar}>✓ Pronto</button>
            </div>
            <div className="org-abas" role="tablist">
              <button type="button" role="tab" aria-selected={organizandoCategorias} className={organizandoCategorias ? "ativa" : ""} onClick={() => setOrganizandoCategorias(true)}>Categorias</button>
              <button type="button" role="tab" aria-selected={!organizandoCategorias} className={!organizandoCategorias ? "ativa" : ""} onClick={() => setOrganizandoCategorias(false)}>Produtos</button>
            </div>

            {produtos.length === 0 ? (
              <p className="org-vazio">Nenhum produto cadastrado. Importe o cardápio na tela Produtos.</p>
            ) : organizandoCategorias ? (
              <div className="org-lista">
                {categoriasOrganizar.map((c, i) => (
                  <div className="org-linha" key={c.categoria}>
                    <span className="org-pos">{i + 1}</span>
                    <span className="org-icone" aria-hidden="true">{emojiCategoria(c.categoria)}</span>
                    <span className="org-nome">
                      <strong>{c.categoria}</strong>
                      <small>{c.itens.length} {c.itens.length === 1 ? "item" : "itens"}</small>
                    </span>
                    {setas(i, categoriasOrganizar.length, moverCategoria, c.categoria)}
                  </div>
                ))}
              </div>
            ) : (
              <>
                <div className="org-chips">
                  {categoriasOrganizar.map((c) => (
                    <button type="button" key={c.categoria} className={c.categoria === catProdutos?.categoria ? "ativa" : ""} onClick={() => setCategoriaOrganizando(c.categoria)}>
                      <span aria-hidden="true">{emojiCategoria(c.categoria)}</span> {c.categoria}
                    </button>
                  ))}
                </div>
                <div className="org-lista">
                  {(catProdutos?.itens || []).map((item, i, lista) => (
                    <div className="org-linha" key={item.id}>
                      <span className="org-pos">{i + 1}</span>
                      {fotos[item.id] ? <img className="org-icone" src={fotos[item.id]} alt="" /> : <span className="org-icone" aria-hidden="true">{emojiCategoria(catProdutos.categoria)}</span>}
                      <span className="org-nome">
                        <strong>{item.nome}</strong>
                        <small>{item.aConsultar ? "a consultar" : `R$ ${formatarMoeda(item.preco)}`}</small>
                      </span>
                      {setas(i, lista.length, (k, d) => moverItemCategoria(db, lista, k, d), item.nome)}
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        );
      })()}

      {/* Barra presa embaixo (celular): encerrar e salvar, sempre à mão. No computador fica na comanda ao lado. */}
      <div className="md-barra">
        <button type="button" className="md-btn" onClick={abrirModalEncerrar} disabled={encerrando} data-atalho="F9">
          {encerrando ? <><span className="girando" aria-hidden="true" />Encerrando…</> : "Encerrar"}
        </button>
        <button type="button" className="md-btn verde" onClick={salvarPedido} disabled={!totalItens || salvandoPedido} data-atalho="F8">
          {totalItens > 0 && <i>{totalItens}</i>}
          <span>{salvandoPedido ? "Salvando…" : "Salvar pedido"}</span>
          {totalItens > 0 && <b>R$ {formatarMoeda(total)}</b>}
        </button>
      </div>

      {/* Computador: a comanda fica aberta ao lado dos produtos. */}
      <aside className="md-comanda" aria-label={`Comanda da mesa ${id}`}>
        <div className="md-com-topo">
          <small>Comanda</small>
          <h2>
            Mesa {id}
            {nomeCliente ? <span className="md-com-nome">{nomeCliente}</span> : null}
          </h2>
        </div>
        <div className="md-com-lista">
          {itensPedido.length > 0 && <p className="md-com-grupo">Agora (falta salvar)</p>}
          {itensPedido.map((item) => (
            <div className="md-com-item" key={`n:${item.nome}`}>
              {fotos[item.produtoId] ? <img src={fotos[item.produtoId]} alt="" /> : <span className="md-com-sem" aria-hidden="true">🍽️</span>}
              <span className="md-com-txt">
                <span className="md-com-nome">{item.qtd}× {partesItem(item).nome}</span>
                {partesItem(item).detalhes.map((d, i) => <span key={i} className="md-com-det">{d}</span>)}
                <span className="md-com-links">
                  {item.montagem && produtoPorId(item.produtoId) && (
                    <button type="button" className="md-com-link" onClick={() => editarLinha(item)}>Editar</button>
                  )}
                  <button type="button" className="md-com-link" onClick={() => setTrocandoValor(item)}>💲 Trocar valor</button>
                  <button type="button" className={`md-com-link btn-viagem${item.viagem ? " on" : ""}`} onClick={() => alternarViagem(item.nome)} aria-pressed={!!item.viagem}>
                    {item.viagem ? "🛍️ Para viagem ✓" : "🛍️ Para viagem"}
                  </button>
                </span>
              </span>
              <span className="md-com-qtd">
                <button type="button" onClick={() => ajustarItemPedido(item.nome, -1)} aria-label={`Tirar 1 ${item.nome}`}>−</button>
                <button type="button" onClick={() => ajustarItemPedido(item.nome, 1)} aria-label={`Mais 1 ${item.nome}`}>+</button>
              </span>
              <b>{formatarMoeda(item.preco * item.qtd)}</b>
            </div>
          ))}
          {itensMesa.length > 0 && <p className="md-com-grupo">Já na comanda</p>}
          {itensMesa.map((item) => (
            <div className="md-com-item" key={`m:${item.nome}`}>
              {fotos[item.produtoId] ? <img src={fotos[item.produtoId]} alt="" /> : <span className="md-com-sem" aria-hidden="true">🧾</span>}
              <span className="md-com-txt">
                <span className="md-com-nome">{item.qtd}× {partesItem(item).nome}</span>
                {partesItem(item).detalhes.map((d, i) => <span key={i} className="md-com-det">{d}</span>)}
                {item.saiuDiferente && <span className="md-com-saiu">Saiu diferente</span>}
                <span className="md-com-links">
                  {item.montagem && produtoPorId(item.produtoId) && (
                    <>
                      <button type="button" className="md-com-link" onClick={() => editarSalvo(item)}>Editar</button>
                      {dinheiroCompleto && <button type="button" className="md-com-link" onClick={() => saiuDiferente(item)}>Saiu diferente</button>}
                    </>
                  )}
                  <button type="button" className={`md-com-link btn-viagem${item.viagem ? " on" : ""}`} onClick={() => alternarViagemMesa(item)} aria-pressed={!!item.viagem}>
                    {item.viagem ? "🛍️ Para viagem ✓" : "🛍️ Para viagem"}
                  </button>
                </span>
              </span>
              <span className="md-com-qtd">
                <button type="button" onClick={() => diminuirItemMesa(item)} aria-label={Number(item.qtd) === 1 ? `Tirar ${item.nome}` : `Menos 1 ${item.nome}`}>{Number(item.qtd) === 1 ? "🗑" : "−"}</button>
                <button type="button" onClick={() => aumentarItemMesa(item)} aria-label={`Mais 1 ${item.nome}`}>+</button>
              </span>
              <b>{formatarMoeda(Number(item.preco || 0) * Number(item.qtd || 0))}</b>
            </div>
          ))}
          {!itensPedido.length && !itensMesa.length && <p className="md-com-vazio">Sem itens.</p>}
        </div>
        <div className="md-com-pe">
          {itensMesa.length > 0 && <p className="md-com-linha"><span>Já na comanda</span><span>R$ {formatarMoeda(totalMesa)}</span></p>}
          {descontoValor > 0 && (
            <p className="md-com-linha md-com-desconto">
              <button type="button" onClick={() => pedirSenha(abrirDesconto)}>{textoDoDesconto(descontoMesa)}{descontoMesa.motivo ? ` · ${descontoMesa.motivo}` : ""}</button>
              <span>− R$ {formatarMoeda(descontoValor)}</span>
            </p>
          )}
          {itensPedido.length > 0 && <p className="md-com-linha"><span>Agora</span><span>R$ {formatarMoeda(total)}</span></p>}
          {extrasMesa.map((x) => (
            <p className="md-com-linha" key={x.nome}><span>{x.nome}</span><span>R$ {formatarMoeda(x.valor)}</span></p>
          ))}
          {(servicoCover.servico.ligado || coverVale) && (
            <div className="md-extras">
              {coverVale && (
                <div className="md-extras-pessoas">
                  <span>Pessoas na mesa</span>
                  <button type="button" onClick={() => salvarNaMesa({ pessoas: Math.max(0, (pessoas ?? 1) - 1) })} aria-label="Menos uma pessoa">−</button>
                  <strong>{pessoas ?? 1}</strong>
                  <button type="button" onClick={() => salvarNaMesa({ pessoas: (pessoas ?? 1) + 1 })} aria-label="Mais uma pessoa">+</button>
                </div>
              )}
              {servicoCover.servico.ligado && (
                <button
                  type="button"
                  className={semServico ? "md-extras-btn fora" : "md-extras-btn"}
                  onClick={() => salvarNaMesa({ semServico: !semServico }, semServico ? "Pôs os 10% na conta" : "Tirou os 10% da conta")}
                >
                  {semServico ? "Pôr os 10% de volta" : "Cliente não quer pagar os 10%"}
                </button>
              )}
              {coverVale && (
                <button
                  type="button"
                  className={semCover ? "md-extras-btn fora" : "md-extras-btn"}
                  onClick={() => salvarNaMesa({ semCover: !semCover }, semCover ? "Pôs o cover na conta" : "Tirou o cover da conta")}
                >
                  {semCover ? "Pôr o cover de volta" : "Tirar o cover desta conta"}
                </button>
              )}
              {/* Zero é escolha de alguém (baixou até 0), não esquecimento: sem contagem vale 1. */}
              {coverVale && pessoas === 0 && !semCover && (
                <p className="md-extras-aviso">Com zero pessoas o cover não entra na conta.</p>
              )}
            </div>
          )}
          <p className="md-com-linha md-com-total"><span>Total</span><strong>R$ {formatarMoeda(totalGeralMesa)}</strong></p>
          <div className="md-com-botoes">
            <button type="button" className="md-btn" onClick={abrirModalEncerrar} disabled={encerrando}>{encerrando ? <><span className="girando" aria-hidden="true" />Encerrando…</> : "Encerrar mesa"}</button>
            <button type="button" className="md-btn verde" onClick={salvarPedido} disabled={!totalItens || salvandoPedido}>
              {totalItens > 0 && <i>{totalItens}</i>}
              <span>{salvandoPedido ? "Salvando…" : "Salvar pedido"}</span>
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}

export default MesaDetalhe;
