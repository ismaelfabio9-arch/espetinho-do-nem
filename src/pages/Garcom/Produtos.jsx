import { L } from "../../loja";
import { useEffect, useMemo, useState, useRef } from "react";
import {
  collection,
  onSnapshot,
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  writeBatch,
} from "../../firestore";
import { registrar } from "../../utils/registro";
import { avisar, avisarErro } from "../../utils/aviso";
import { Link, useSearchParams } from "react-router-dom";
import { FichaDoProduto } from "../../components/FichaTecnica";
import { db } from "../../firebase";
import { produtos as produtosEspetinho, CATEGORIAS_PRONTAS, CARDAPIOS_EXEMPLO } from "../../data/produtos";
import {
  SEM_CATEGORIA,
  migrarCategoriasSeNecessario,
  criarCategoria,
  renomearCategoria,
  excluirCategoria,
  moverProdutoParaCategoria,
  salvarOrdemCategorias,
  trocarPosicao,
} from "../../utils/categorias";
import { ordenarItensCategoria } from "../../utils/produtosOrdem";
import { quantidadeInicial } from "../../utils/estoqueProduto";
import { slugify, formatarMoeda } from "../../utils/texto";
import "../../styles/Garcom/Produtos.css";
import { useRecurso } from "../../recursos";
import FotoProduto from "../../components/FotoProduto";
import { useSouDono } from "../../tenant";
import EditorOpcoes, { erroDasOpcoes, indicePrecoCheio, opcoesParaEditar, opcoesParaSalvar, precoPelasOpcoes } from "../../components/EditorOpcoes";
import { apagarFoto, useFotos } from "../../utils/fotos";
import { MODELOS, TIPOS, fazMeioAMeio, lerMontagem, precosDoCardapio, temMontagem, textoMontagem, tipoDe, tipoInfo, tipoPelaCategoria } from "../../utils/montagem";
const brl = (v) => `R$ ${Number(v || 0).toFixed(2).replace(".", ",")}`;


// Lojas da IFTech (e a demonstração do site): categorias prontas, cardápios de exemplo e tipo nas categorias.
// A loja original do espetinho continua com o cardápio dela.
const LOJA_IFTECH = process.env.REACT_APP_MULTI === "1";

const normalizar = (t) =>
  String(t || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

/**
 * Escolhas do produto com 2 ou mais opções (ex.: Tamanho: Pequeno, Médio, Grande), com o preço de venda de
 * cada opção, para a ficha dizer o ingrediente que muda com a escolha e o custo e a sobra de cada uma.
 */
export function gruposDaFicha(ficha) {
  const n = (t) => {
    const v = Number(String(t ?? "").trim().replace(/\./g, "").replace(",", "."));
    return Number.isFinite(v) ? v : 0;
  };
  const escolhas = ficha?.ed?.escolhas || [];
  const ic = indicePrecoCheio(ficha.tipo, escolhas);
  const base = precoPelasOpcoes(ficha.tipo, ficha.ed) ?? n(ficha.preco);
  return escolhas
    .map((g, i) => {
      const ops = (g.opcoes || []).filter((o) => String(o.nome || "").trim());
      if (ops.length < 2 || Number(g.max) > 1 || g.livre || g.maxDe) return null;
      const preco = Object.fromEntries(ops.map((o) => [o.nome.trim(), i === ic ? n(o.mais) || base : base + n(o.mais)]));
      const temPreco = ops.some((o) => n(o.mais) > 0);
      return { nome: String(g.nome || "").trim() || "Escolha", opcoes: ops.map((o) => o.nome.trim()), preco, temPreco };
    })
    .filter(Boolean);
}

/** Valor do seletor de categoria para "+ Categoria nova" (o dono escreve o nome). */
const NOVA_CATEGORIA = "__nova__";

function Produtos() {
  // Planos Completo e Premium: ingredientes (ficha técnica), custo e preço certo dentro do produto.
  const souDono = useSouDono();
  const porQuilo = useRecurso("por-quilo");
  const custosLigado = useRecurso("custos");
  const financasLigado = custosLigado && souDono;
  // Fotos dos produtos: planos Completo e Premium.
  const fotosLigado = useRecurso("fotos");
  const fotos = useFotos(fotosLigado);
  const [produtos, setProdutos] = useState([]);
  const [categorias, setCategorias] = useState([]);
  // Editar produto: toca na linha e abre a ficha (nome, preço, categoria, opções e excluir).
  const [ficha, setFicha] = useState(null);
  // Nomes dos ingredientes do produto aberto (dono com Ingredientes): viram o "O que vem" do cardápio ao salvar.
  const [nomesIngredientes, setNomesIngredientes] = useState(null);
  const [params, setParams] = useSearchParams();
  const [busca, setBusca] = useState("");
  // Montagem do prato (almoço): o que vem, as escolhas e o que vai a mais.
  const [montagemAberta, setMontagemAberta] = useState(null);
  const [prontasAbertas, setProntasAbertas] = useState(false);
  const [pondoPronta, setPondoPronta] = useState(false);
  const [produtoParaExcluir, setProdutoParaExcluir] = useState(null);
  // Combo (preço fixo): junta itens do cardápio num só produto com um preço só. { nome, preco, categoria, itens:[{nome,qtd}], escolha, qtd, erro, salvando }
  const [combo, setCombo] = useState(null);
  // Colar cardápio: cola um texto (ex.: tirado de uma foto do cardápio) e importa tudo de uma vez.
  const [colar, setColar] = useState(null);

  // ── Estado da gestão de categorias ──
  const [gerenciandoCategorias, setGerenciandoCategorias] = useState(false);
  const [criandoCategoria, setCriandoCategoria] = useState(false);
  const [nomeNovaCategoria, setNomeNovaCategoria] = useState("");
  const [erroCategoria, setErroCategoria] = useState("");
  const [categoriaEditando, setCategoriaEditando] = useState(null);
  const [nomeEditadoCategoria, setNomeEditadoCategoria] = useState("");
  const [categoriaParaExcluir, setCategoriaParaExcluir] = useState(null);
  const [acaoExclusao, setAcaoExclusao] = useState("sem-categoria");
  const [categoriaDestinoExclusao, setCategoriaDestinoExclusao] = useState("");
  const [mensagemCategoria, setMensagemCategoria] = useState("");

  const arrastandoIndex = useRef(null);
  const [indexSobre, setIndexSobre] = useState(null);

  function criarIdProduto(texto) {
    return slugify(texto);
  }

  useEffect(() => {
    migrarCategoriasSeNecessario().catch((erro) =>
      console.error("Erro ao migrar categorias:", erro)
    );

    const cancelarProdutos = onSnapshot(collection(db, ...L(), "produtos"), (snapshot) => {
      const lista = snapshot.docs.map((documento) => ({
        id: documento.id,
        ...documento.data(),
      }));

      setProdutos(lista);
    });

    const cancelarCategorias = onSnapshot(collection(db, ...L(), "categorias"), (snapshot) => {
      const lista = snapshot.docs
        .map((documento) => ({ id: documento.id, ...documento.data() }))
        .sort((a, b) => (a.ordem ?? 9999) - (b.ordem ?? 9999));

      setCategorias(lista);
    });

    return () => {
      cancelarProdutos();
      cancelarCategorias();
    };
  }, []);

  function mostrarMensagemCategoria(texto) {
    setMensagemCategoria(texto);
    setTimeout(() => setMensagemCategoria(""), 2500);
  }

  /** Tipo da categoria: o que o dono marcou nela ou, sem marcar, o sugerido pelo nome. */
  function tipoDaCategoria(nome) {
    const c = categorias.find((x) => x.nome.toLowerCase() === String(nome || "").trim().toLowerCase());
    return c?.tipo || tipoPelaCategoria(nome);
  }

  /** Grava categorias com seus produtos (cardápio de exemplo ou categoria pronta). Não repete produto com o mesmo nome. */
  async function gravarCategorias(lista) {
    try {
      let ordemBase = categorias.reduce((max, c) => Math.max(max, typeof c.ordem === "number" ? c.ordem : 0), -1) + 1;
      const nomesAtuais = new Set(produtos.map((p) => `${p.categoria}|${p.nome}`.toLowerCase()));
      let novos = 0;
      for (const categoria of lista) {
        for (const item of categoria.itens) {
          if (nomesAtuais.has(`${categoria.categoria}|${item.nome}`.toLowerCase())) continue;
          const produtoId = item.id || criarIdProduto(`${categoria.categoria}-${item.nome}`);
          const tipo = item.tipo || categoria.tipo;
          await setDoc(
            doc(db, ...L(), "produtos", produtoId),
            {
              categoria: categoria.categoria,
              nome: item.nome,
              preco: Number(item.preco),
              ativo: true,
              ...(tipo ? { tipo } : {}),
              ...(item.montagem ? { montagem: item.montagem } : {}),
              ...(item.aConsultar ? { aConsultar: true } : {}),
              criadoEm: serverTimestamp(),
            },
            { merge: true }
          );
          await setDoc(
            doc(db, ...L(), "estoque", produtoId),
            { nome: item.nome, categoria: categoria.categoria, quantidade: 0, atualizadoEm: new Date().toISOString() },
            { merge: true }
          );
          novos++;
        }
        // Loja da IFTech: a categoria entra no fim da lista, já com o tipo dos produtos novos.
        if (LOJA_IFTECH) {
          const existente = categorias.find((c) => c.nome.toLowerCase() === categoria.categoria.toLowerCase());
          if (existente) {
            if (categoria.tipo && !existente.tipo) await setDoc(doc(db, ...L(), "categorias", existente.id), { tipo: categoria.tipo }, { merge: true });
          } else {
            await setDoc(
              doc(db, ...L(), "categorias", slugify(categoria.categoria) || `categoria-${ordemBase}`),
              { nome: categoria.categoria, ordem: ordemBase++, ativo: true, ...(categoria.tipo ? { tipo: categoria.tipo } : {}), criadoEm: serverTimestamp(), atualizadoEm: new Date().toISOString() },
              { merge: true }
            );
          }
        }
      }
      return novos;
    } catch {
      avisarErro("Não foi possível salvar as categorias. Confira a internet.");
    }
  }

  /**
   * Lê um texto colado (ex.: o cardápio de uma loja, digitado ou tirado de uma foto) e separa em
   * categorias e itens. Formato: uma linha "## Categoria" começa uma categoria nova; depois, uma linha
   * por item, "Nome | preço" (ou com "-" ou "R$" no lugar do "|"). Preço "a consultar" também vale.
   */
  function lerCardapioColado(texto) {
    const linhas = String(texto || "").split("\n");
    const categorias = [];
    let atual = null;
    for (const bruta of linhas) {
      const linha = bruta.trim();
      if (!linha) continue;
      const cabecalho = /^#{1,3}\s*(.+)$/.exec(linha);
      if (cabecalho) {
        atual = { categoria: cabecalho[1].trim(), itens: [] };
        categorias.push(atual);
        continue;
      }
      const item = /^(.+?)[|\-–]\s*(?:R\$\s*)?([\d.,]+)\s*$/.exec(linha);
      const consultar = !item && /^(.+?)[|\-–]\s*(?:pre[çc]o\s+)?a?\s*consultar\s*$/i.exec(linha);
      if (!item && !consultar) continue;
      const nome = (item ? item[1] : consultar[1]).trim();
      const preco = item ? Number(item[2].replace(/\./g, "").replace(",", ".")) : 0;
      if (!nome || !Number.isFinite(preco)) continue;
      if (!atual) {
        atual = { categoria: "Sem categoria", itens: [] };
        categorias.push(atual);
      }
      atual.itens.push({ nome, preco, aConsultar: !item });
    }
    return categorias.filter((c) => c.itens.length > 0);
  }

  function abrirColar() {
    setColar({ texto: "", importando: false, erro: "" });
  }

  async function confirmarColar() {
    const categorias = lerCardapioColado(colar.texto);
    if (!categorias.length) return setColar({ ...colar, erro: "Não encontrei nenhum item. Confira o formato: uma linha por item, \"Nome | Preço\"." });
    setColar({ ...colar, erro: "", importando: true });
    try {
      const n = await gravarCategorias(categorias);
      setColar(null);
      mostrarMensagemCategoria(n ? `${n} produto(s) importado(s)!` : "Os itens colados já estavam todos no cardápio.");
    } catch {
      setColar((c) => c && { ...c, importando: false, erro: "Não foi possível importar agora. Tente de novo." });
    }
  }

  async function importarProdutosPadrao(exemploId) {
    // Lojas da IFTech escolhem um cardápio de exemplo pelo tipo de negócio; a loja original mantém o dela.
    if (LOJA_IFTECH) {
      const ex = CARDAPIOS_EXEMPLO.find((c) => c.id === exemploId) || CARDAPIOS_EXEMPLO[0];
      await gravarCategorias(ex.categorias.map((id) => CATEGORIAS_PRONTAS.find((c) => c.id === id)).filter(Boolean));
    } else {
      await gravarCategorias(produtosEspetinho);
    }
    await migrarCategoriasSeNecessario();
  }

  async function porCategoriaPronta(pronta) {
    setPondoPronta(true);
    try {
      const n = await gravarCategorias([pronta]);
      mostrarMensagemCategoria(n ? `${pronta.categoria}: ${n} produto(s) de exemplo. Mude nomes e preços à vontade.` : `${pronta.categoria} já estava no cardápio.`);
      setProntasAbertas(false);
    } catch {
      mostrarMensagemCategoria("Não foi possível pôr a categoria agora.");
    }
    setPondoPronta(false);
  }

  /**
   * Tipo sugerido para um produto novo: o que os produtos daquela categoria usam de verdade
   * (produto sem opções conta como "pronto, sem perguntar"); categoria vazia: pelo nome dela.
   */
  function sugerirTipo(categoria) {
    const daCategoria = produtos.filter((p) => (p.categoria || "").toLowerCase() === String(categoria || "").toLowerCase());
    if (!daCategoria.length) return tipoDaCategoria(categoria);
    const conta = {};
    daCategoria.forEach((p) => {
      const t = temMontagem(p) ? tipoDe(p) : "simples";
      conta[t] = (conta[t] || 0) + 1;
    });
    return Object.entries(conta).sort((a, b) => b[1] - a[1])[0][0];
  }

  // "+ Produto" abre direto a mesma tela de editar, em branco: nome, preço, categoria e como o cliente pede.
  function abrirNovo() {
    setNomesIngredientes(null);
    const semCategorias = categoriasExibidas.length === 0;
    // Código do produto já na abertura: a foto e os ingredientes entram nesta mesma tela.
    const id = `prod-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    setFicha({ novo: true, id, nome: "", preco: "", quantidade: "", categoria: semCategorias ? NOVA_CATEGORIA : "", novaCategoria: "", tipo: "simples", tipoEscolhido: false, ed: { vem: [], extras: [], escolhas: [] }, erro: "", salvando: false });
  }

  /** Fecha a tela; produto novo não salvo: apaga a foto e os ingredientes que já tinham sido postos. */
  function fecharFicha() {
    if (ficha?.novo && ficha.id) {
      const id = ficha.id;
      // Depois que a tela fecha (os ingredientes pendentes são gravados ao fechar): apaga tudo do rascunho.
      setTimeout(() => {
        apagarFoto(id).catch(() => {});
        deleteDoc(doc(db, ...L(), "fichas", id)).catch(() => {});
      }, 400);
    }
    setFicha(null);
  }

  /** Cria o produto novo (e a categoria, se for nova). Devolve o produto salvo. */
  async function criarProduto({ id, nome, categoria, preco, tipo, montagem, porKg = false, combo = null, aConsultar = false, meioAMeio, quantidade = "" }) {
    const produtoId = id || criarIdProduto(`${categoria}-${nome}`);
    const agora = new Date().toISOString();
    await setDoc(
      doc(db, ...L(), "produtos", produtoId),
      { nome, categoria, preco, ativo: true, tipo, ...(montagem ? { montagem } : {}), ...(porKg ? { porKg: true } : {}), ...(aConsultar ? { aConsultar: true } : {}), ...(typeof meioAMeio === "boolean" ? { meioAMeio } : {}), ...(combo && combo.length ? { combo } : {}), criadoEm: serverTimestamp(), atualizadoEm: agora },
      { merge: true }
    );
    // A quantidade só entra quando a pessoa escreve uma. Escrevendo, o produto passa a ser contado
    // (grava o mínimo), e é isso que faz ele sumir do cardápio ao zerar. Em branco, nasce com zero e
    // sem controle, como sempre foi: nada muda para quem não usa o campo.
    const qtdInicial = quantidadeInicial(quantidade);
    // Quantidade em branco: NÃO cria a linha de estoque. Criar uma linha zerada faria o produto
    // parecer esgotado para quem conta o estoque, e sumir do cardápio sem ninguém ter pedido isso.
    // Linha de estoque existindo quer dizer que a loja controla esse produto de propósito.
    if (qtdInicial !== null)
      await setDoc(
        doc(db, ...L(), "estoque", produtoId),
        { nome, categoria, quantidade: qtdInicial, minimo: 0, atualizadoEm: agora },
        { merge: true }
      );
    // Categoria nova: entra no fim da lista, já com o tipo do produto.
    if (!categorias.some((c) => c.nome.toLowerCase() === categoria.toLowerCase())) {
      try {
        const idCategoria = await criarCategoria(categoria, categorias);
        await setDoc(doc(db, ...L(), "categorias", idCategoria), { tipo }, { merge: true });
      } catch {
        // categoria pode já existir por corrida entre abas — ignora
      }
    }
    registrar({ area: "cardapio", acao: "Produto novo", texto: `${nome} em ${categoria}`, depois: brl(preco) });
    return { id: produtoId, nome, categoria, preco, tipo, ...(montagem ? { montagem } : {}) };
  }

  // ── Combo (preço fixo) ──
  function abrirCombo() {
    setCombo({ nome: "", preco: "", categoria: "Combos", itens: [], escolha: "", qtd: "1", erro: "", salvando: false });
  }
  function addItemCombo() {
    const nome = (combo.escolha || "").trim();
    const q = Math.max(1, Math.round(Number(combo.qtd) || 1));
    if (!nome) return setCombo({ ...combo, erro: "Escolha um item para incluir." });
    const i = combo.itens.findIndex((x) => x.nome === nome);
    const itens = i >= 0 ? combo.itens.map((x, k) => (k === i ? { ...x, qtd: x.qtd + q } : x)) : [...combo.itens, { nome, qtd: q }];
    setCombo({ ...combo, itens, escolha: "", qtd: "1", erro: "" });
  }
  function tiraItemCombo(idx) {
    setCombo((c) => c && { ...c, itens: c.itens.filter((_, k) => k !== idx) });
  }
  async function salvarCombo() {
    const nome = combo.nome.trim();
    const preco = Number(String(combo.preco).replace(",", "."));
    const categoria = (combo.categoria || "Combos").trim() || "Combos";
    if (!nome) return setCombo({ ...combo, erro: "Escreva o nome do combo." });
    if (!Number.isFinite(preco) || preco <= 0) return setCombo({ ...combo, erro: "Confira o preço do combo." });
    if (!combo.itens.length) return setCombo({ ...combo, erro: "Inclua pelo menos um item no combo." });
    if (produtos.some((p) => (p.categoria || "").toLowerCase() === categoria.toLowerCase() && (p.nome || "").trim().toLowerCase() === nome.toLowerCase()))
      return setCombo({ ...combo, erro: "Já existe um produto com esse nome nessa categoria." });
    setCombo({ ...combo, erro: "", salvando: true });
    try {
      await criarProduto({ nome, categoria, preco, tipo: "simples", combo: combo.itens.map((x) => ({ nome: x.nome, qtd: x.qtd })) });
      setCombo(null);
    } catch {
      setCombo((c) => c && { ...c, salvando: false, erro: "Não foi possível salvar. Tente de novo." });
    }
  }

  // ?editar=<id> (link do Preço certo): abre o produto direto.
  useEffect(() => {
    const id = params.get("editar");
    if (!id || ficha) return;
    const prod = produtos.find((x) => x.id === id);
    if (!prod) return;
    abrirFicha(prod);
    const p = new URLSearchParams(params);
    p.delete("editar");
    setParams(p, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params, produtos]);

  function abrirFicha(produto) {
    setNomesIngredientes(null);
    setFicha({ id: produto.id, nome: produto.nome || "", porKg: produto.porKg === true, aConsultar: produto.aConsultar === true && !(Number(produto.preco) > 0), preco: produto.aConsultar === true && !(Number(produto.preco) > 0) ? "" : String(produto.preco ?? ""), categoria: produto.categoria || "", tipo: tipoDe(produto), meio: fazMeioAMeio(produto), ed: opcoesParaEditar(produto), erro: "", salvando: false });
  }

  async function salvarFicha() {
    if (ficha?.novo) return salvarNovo();
    const produto = produtos.find((p) => p.id === ficha?.id);
    if (!produto) return setFicha(null);
    const nomeTratado = ficha.nome.trim();
    // Com o preço de cada opção (6 sabores R$ 13, 10 sabores R$ 16), o preço do produto é o menor deles.
    const precoOpcoes = precoPelasOpcoes(ficha.tipo, ficha.ed);
    const preco = ficha.aConsultar && precoOpcoes === null ? 0 : precoOpcoes ?? Number(String(ficha.preco).replace(",", "."));
    const categoria = ficha.categoria || produto.categoria;
    if (!nomeTratado) return setFicha({ ...ficha, erro: "O nome não pode ficar em branco." });
    if (!ficha.aConsultar && precoOpcoes === null && String(ficha.preco).trim() === "") return setFicha({ ...ficha, erro: "Escreva o preço (ou marque Preço a consultar)." });
    if (!Number.isFinite(preco) || preco < 0) return setFicha({ ...ficha, erro: "Confira o preço." });
    const nomeJaExiste = produtos.some(
      (item) =>
        item.id !== produto.id &&
        item.categoria === categoria &&
        (item.nome || "").trim().toLowerCase() === nomeTratado.toLowerCase()
    );
    if (nomeJaExiste) return setFicha({ ...ficha, erro: "Já existe um produto com esse nome nessa categoria." });
    const erroOpcoes = erroDasOpcoes(ficha.tipo, ficha.ed);
    if (erroOpcoes) return setFicha({ ...ficha, erro: erroOpcoes });
    // Com os ingredientes no produto, o que vem no prato/lanche = os ingredientes (uma lista só).
    const comVem = ficha.tipo === "prato" || ficha.tipo === "lanche";
    const edSalvar = financasLigado && comVem && nomesIngredientes?.length ? { ...ficha.ed, vem: nomesIngredientes } : ficha.ed;
    const montagem = opcoesParaSalvar(ficha.tipo, edSalvar);

    setFicha({ ...ficha, erro: "", salvando: true });
    try {
      const agora = new Date().toISOString();
      const muda = {};
      if (nomeTratado !== produto.nome) muda.nome = nomeTratado;
      if (preco !== Number(produto.preco)) muda.preco = preco;
      if (!!ficha.porKg !== (produto.porKg === true)) muda.porKg = !!ficha.porKg;
      if (!!ficha.aConsultar !== (produto.aConsultar === true && !(Number(produto.preco) > 0))) muda.aConsultar = !!ficha.aConsultar;
      // Meio a meio: só grava quando foge do normal (pizza faz, o resto não).
      if (typeof ficha.meio === "boolean" && ficha.meio !== fazMeioAMeio({ ...produto, categoria })) muda.meioAMeio = ficha.meio;
      // Opções (o que vem, o que o cliente escolhe, adicionais) e o jeito de pedir.
      if (ficha.tipo !== tipoDe(produto) || JSON.stringify(montagem) !== JSON.stringify(produto.montagem ?? null)) {
        muda.tipo = ficha.tipo;
        muda.montagem = montagem;
      }
      if (Object.keys(muda).length) {
        const batch = writeBatch(db);
        batch.update(doc(db, ...L(), "produtos", produto.id), { ...muda, atualizadoEm: agora });
        if (muda.nome) batch.set(doc(db, ...L(), "estoque", produto.id), { nome: nomeTratado, atualizadoEm: agora }, { merge: true });
        await batch.commit();
        if (muda.preco !== undefined) registrar({ area: "cardapio", acao: "Mudou o preço", texto: nomeTratado, antes: brl(produto.preco), depois: brl(preco) });
        if (muda.nome) registrar({ area: "cardapio", acao: "Mudou o nome", texto: nomeTratado, antes: produto.nome, depois: nomeTratado });
        if (muda.montagem !== undefined) registrar({ area: "cardapio", acao: "Mudou as opções", texto: `${nomeTratado}: o que vem, escolhas ou adicionais` });
      }
      if (categoria !== produto.categoria) {
        await moverProdutoParaCategoria(produto.id, categoria);
        registrar({ area: "cardapio", acao: "Mudou de categoria", texto: nomeTratado, antes: produto.categoria, depois: categoria });
      }
      setFicha(null);
    } catch (erro) {
      console.error("Erro ao salvar produto:", erro);
      setFicha((f) => f && { ...f, salvando: false, erro: "Não foi possível salvar. Tente novamente." });
    }
  }

  async function salvarNovo() {
    const nomeTratado = ficha.nome.trim();
    const categoria = (ficha.categoria === NOVA_CATEGORIA ? ficha.novaCategoria : ficha.categoria).trim();
    const precoOpcoes = ficha.porKg ? null : precoPelasOpcoes(ficha.tipo, ficha.ed);
    const preco = ficha.aConsultar && precoOpcoes === null ? 0 : precoOpcoes ?? Number(String(ficha.preco).replace(",", "."));
    if (!nomeTratado) return setFicha({ ...ficha, erro: "Escreva o nome do produto." });
    if (!categoria) return setFicha({ ...ficha, erro: ficha.categoria === NOVA_CATEGORIA ? "Escreva o nome da categoria nova." : "Escolha a categoria." });
    if (String(ficha.preco).trim() === "" && precoOpcoes === null && !ficha.aConsultar) return setFicha({ ...ficha, erro: "Escreva o preço." });
    if (!Number.isFinite(preco) || preco < 0) return setFicha({ ...ficha, erro: "Confira o preço." });
    const nomeJaExiste = produtos.some((item) => (item.categoria || "").toLowerCase() === categoria.toLowerCase() && (item.nome || "").trim().toLowerCase() === nomeTratado.toLowerCase());
    if (nomeJaExiste) return setFicha({ ...ficha, erro: "Já existe um produto com esse nome nessa categoria." });
    const erroOpcoes = erroDasOpcoes(ficha.tipo, ficha.ed);
    if (erroOpcoes) return setFicha({ ...ficha, erro: erroOpcoes });
    setFicha({ ...ficha, erro: "", salvando: true });
    try {
      // Prato e lanche: o que vem = os ingredientes postos aqui (uma lista só), como no editar.
      const comVem = ficha.tipo === "prato" || ficha.tipo === "lanche";
      const edSalvar = financasLigado && comVem && nomesIngredientes?.length ? { ...ficha.ed, vem: nomesIngredientes } : ficha.ed;
      await criarProduto({ id: ficha.id, nome: nomeTratado, categoria, preco, quantidade: ficha.quantidade, tipo: ficha.tipo, montagem: opcoesParaSalvar(ficha.tipo, edSalvar), porKg: !!ficha.porKg, aConsultar: !!ficha.aConsultar, meioAMeio: typeof ficha.meio === "boolean" && ficha.meio !== fazMeioAMeio({ categoria }) ? ficha.meio : undefined });
      setFicha(null);
    } catch (erro) {
      console.error("Erro ao criar produto:", erro);
      setFicha((f) => f && { ...f, salvando: false, erro: "Não foi possível salvar. Tente novamente." });
    }
  }

  async function confirmarExcluirProduto() {
    try {
      if (!produtoParaExcluir) return;

      await deleteDoc(doc(db, ...L(), "produtos", produtoParaExcluir.id));
      await deleteDoc(doc(db, ...L(), "estoque", produtoParaExcluir.id));
      registrar({ area: "cardapio", acao: "Apagou produto", texto: `${produtoParaExcluir.nome} (${produtoParaExcluir.categoria || "sem categoria"})`, antes: brl(produtoParaExcluir.preco) });

      setProdutoParaExcluir(null);
      avisar("✓ Produto excluído");
    } catch {
      avisarErro("Não foi possível excluir o produto. Confira a internet e tente de novo.");
    }
  }

  // ── Ordenação das categorias exibidas ──
  const categoriasExibidas = useMemo(() => {
    const nomesComProdutos = new Set(produtos.map((p) => p.categoria));
    const nomesCadastrados = new Set(categorias.map((c) => c.nome));

    const extras = Array.from(nomesComProdutos)
      .filter((nome) => nome && !nomesCadastrados.has(nome))
      .sort((a, b) => a.localeCompare(b, "pt-BR"))
      .map((nome, i) => ({
        id: `nao-cadastrada-${slugify(nome)}`,
        nome,
        ordem: 9000 + i,
        virtual: true,
      }));

    return [...categorias, ...extras];
  }, [categorias, produtos]);

  const produtosPorCategoria = produtos.reduce((grupos, produto) => {
    const chave = produto.categoria || SEM_CATEGORIA;
    if (!grupos[chave]) grupos[chave] = [];
    grupos[chave].push(produto);
    return grupos;
  }, {});

  // ── CRUD de categorias ──
  async function confirmarCriarCategoria() {
    try {
      await criarCategoria(nomeNovaCategoria, categorias);
      setNomeNovaCategoria("");
      setCriandoCategoria(false);
      setErroCategoria("");
      mostrarMensagemCategoria("Categoria criada!");
    } catch (erro) {
      setErroCategoria(erro.message);
    }
  }

  function iniciarEdicaoCategoria(categoria) {
    setCategoriaEditando(categoria);
    setNomeEditadoCategoria(categoria.nome);
  }

  async function confirmarRenomearCategoria() {
    if (!categoriaEditando) return;
    try {
      await renomearCategoria(categoriaEditando, nomeEditadoCategoria);
      setCategoriaEditando(null);
      mostrarMensagemCategoria("Categoria renomeada!");
    } catch (erro) {
      setErroCategoria(erro.message);
    }
  }

  function abrirExclusaoCategoria(categoria) {
    setCategoriaParaExcluir(categoria);
    setAcaoExclusao("sem-categoria");
    setCategoriaDestinoExclusao("");
  }

  async function confirmarExclusaoCategoria() {
    if (!categoriaParaExcluir) return;

    const destino =
      acaoExclusao === "apagar"
        ? { tipo: "apagar" }
        : acaoExclusao === "mover" && categoriaDestinoExclusao
        ? { tipo: "mover", categoriaDestino: categoriaDestinoExclusao }
        : { tipo: "sem-categoria" };

    await excluirCategoria(categoriaParaExcluir, destino);
    setCategoriaParaExcluir(null);
    mostrarMensagemCategoria(acaoExclusao === "apagar" ? "Categoria e produtos apagados!" : "Categoria excluída!");
  }

  async function moverCategoriaBotao(index, direcao) {
    const novaOrdem = trocarPosicao(categorias, index, index + direcao);
    if (novaOrdem === categorias) return;
    setCategorias(novaOrdem);
    await salvarOrdemCategorias(novaOrdem);
  }

  // ── Drag & drop de categorias (mouse + touch via HTML5 draggable) ──
  function aoIniciarArrasto(index) {
    arrastandoIndex.current = index;
  }

  function aoPassarPorCima(e, index) {
    e.preventDefault();
    setIndexSobre(index);
  }

  async function aoSoltar(index) {
    const origem = arrastandoIndex.current;
    arrastandoIndex.current = null;
    setIndexSobre(null);

    if (origem === null || origem === index) return;

    // Ao arrastar uma categoria sobre outra, as duas trocam de lugar.
    // Assim, a categoria que estava no destino ocupa exatamente o lugar
    // que a categoria arrastada deixou.
    const nova = trocarPosicao(categorias, origem, index);

    setCategorias(nova);
    await salvarOrdemCategorias(nova);
  }

  async function salvarMontagem() {
    try {
      const tipo = montagemAberta.tipo || "simples";
      const m = tipo === "simples" ? null : lerMontagem(tipo === "prato" || tipo === "lanche" ? montagemAberta : { ...montagemAberta, vem: "" });
      if ((tipo === "sabor" || tipo === "recheio") && !(m?.escolhas || []).length) {
        setMontagemAberta({ ...montagemAberta, erro: tipo === "sabor" ? "Escreva os sabores. Ex.: Sabor: Coco, Morango" : "Escreva as opções. Ex.: Recheio: Queijo, Frango = 2" });
        return;
      }
      await setDoc(doc(db, ...L(), "produtos", montagemAberta.id), { tipo, montagem: m }, { merge: true });
      setMontagemAberta(null);
      mostrarMensagemCategoria(tipo === "simples" ? "Produto simples: entra direto, sem opções." : `${tipoInfo(tipo).nome}: opções salvas!`);
      avisar("✓ Opções salvas");
    } catch {
      avisarErro("Não foi possível salvar as opções. Confira a internet e tente de novo.");
    }
  }

  async function mudarTipoCategoria(categoria, tipo) {
    try {
      await setDoc(doc(db, ...L(), "categorias", categoria.id), { tipo }, { merge: true });
      mostrarMensagemCategoria(`Produtos novos em "${categoria.nome}": ${tipoInfo(tipo).nome}.`);
    } catch {
      avisarErro("Não foi possível mudar a categoria. Confira a internet.");
    }
  }

  const produtosDisponiveisComoDestino = (categoriaAtual) =>
    categorias.filter((c) => c.nome !== categoriaAtual);

  return (
    <div className="container prod-pagina">
      <Link to="/" className="voltar">
        ← Voltar
      </Link>

      <div className="prod-topo">
        <div className="prod-titulo">
          <h1>Produtos</h1>
          <p>Toque num produto para mudar nome, preço, categoria ou opções.</p>
        </div>
        <button
          className="prod-acao principal"
          onClick={abrirNovo}
        >
          + Produto
        </button>
      </div>

      <div className="prod-barra">
        <input
          className="prod-busca"
          type="search"
          placeholder="Buscar produto"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          aria-label="Buscar produto"
        />
        <div className="prod-acoes">
          <button className="prod-acao" onClick={abrirCombo}>
            🍔 Criar combo
          </button>
          <button className="prod-acao" onClick={abrirColar}>
            📋 Colar cardápio
          </button>
          <button className={gerenciandoCategorias ? "prod-acao ativo" : "prod-acao"} onClick={() => setGerenciandoCategorias((v) => !v)}>
            {gerenciandoCategorias ? "✕ Fechar categorias" : "🗂️ Categorias"}
          </button>
          {LOJA_IFTECH && (
            <button className="prod-acao" onClick={() => setProntasAbertas(true)}>
              🧩 Categoria pronta
            </button>
          )}
          <Link to="/cardapio-hoje" className="prod-acao">
            📅 Cardápio de hoje
          </Link>
        </div>
      </div>

      {mensagemCategoria && <div className="toast">{mensagemCategoria}</div>}

      {montagemAberta && (() => {
        const tipo = montagemAberta.tipo || "simples";
        const info = tipoInfo(tipo);
        const muda = (campos) => setMontagemAberta({ ...montagemAberta, erro: "", ...campos });
        return (
          <div className="modal-overlay" onClick={() => setMontagemAberta(null)}>
            <div className="modal-card montagem-card" onClick={(e) => e.stopPropagation()}>
              <h2>{info.emoji} {montagemAberta.nome}</h2>
              <label>
                Tipo do produto
                <div className="tipo-opcoes">
                  {TIPOS.map((t) => (
                    <button
                      type="button"
                      key={t.id}
                      className={t.id === tipo ? "tipo-op ativo" : "tipo-op"}
                      onClick={() => muda({ tipo: t.id })}
                    >
                      <strong>{t.emoji} {t.nome}</strong>
                      <small>{t.exemplo}</small>
                    </button>
                  ))}
                </div>
              </label>
              {tipo === "simples" && <p>Entra direto no pedido com um toque, sem perguntar nada. Bom para bebida, sobremesa, doce e salgado.</p>}
              {tipo === "prato" && (
                <>
                  <p>Na hora de lançar, o garçom (e o cliente no QR Code) monta o prato com isto. Deixe em branco o que não usar.</p>
                  <label>
                    Vem no prato <small>(separe por vírgula)</small>
                    <input value={montagemAberta.vem} onChange={(e) => muda({ vem: e.target.value })} placeholder="Arroz, Feijão, Salada, Farofa" />
                  </label>
                </>
              )}
              {tipo === "lanche" && (
                <>
                  <p>Na hora do pedido o garçom (e o cliente no QR Code) tira o que não quer (ex.: sem cebola) e põe os adicionais. Deixe em branco o que não usar.</p>
                  <label>
                    Vem no lanche <small>(separe por vírgula)</small>
                    <input value={montagemAberta.vem} onChange={(e) => muda({ vem: e.target.value })} placeholder="Pão, Hambúrguer, Queijo, Alface, Tomate, Molho" />
                  </label>
                </>
              )}
              {tipo === "sabor" && <p>Um produto só, e na hora do pedido escolhe o sabor. Se um sabor custar mais, ponha "= preço" depois dele.</p>}
              {tipo === "recheio" && <p>Na hora do pedido escolhe o recheio ou o tamanho. Ponha "= preço" no que custar mais que o preço do produto.</p>}
              {tipo !== "simples" && (
                <>
                  <label>
                    {tipo === "sabor" ? "Sabores" : tipo === "recheio" ? "Recheios e tamanhos" : "Escolhas"} <small>(uma por linha: Grupo: opção, opção = preço · para escolher mais de uma: Grupo (até 2): …)</small>
                    <textarea
                      rows={3}
                      value={montagemAberta.escolhas}
                      onChange={(e) => muda({ escolhas: e.target.value })}
                      placeholder={tipo === "sabor" ? "Sabor: Coco, Morango, Chocolate" : tipo === "recheio" ? "Recheio: Queijo, Frango = 2, Carne de sol = 4\nTamanho: Pequeno, Grande = 3" : tipo === "lanche" ? "Hambúrguer: Normal, Artesanal = 4\nPatê (até 2): Frango, Atum, Peito de peru" : "Feijão: Carioca, Preto, Macassar\nSalada: Verdura, Vinagrete"}
                    />
                  </label>
                  <label>
                    {tipo === "prato" ? "A mais, com preço" : "Adicionais, com preço"} <small>(uma por linha: nome = preço)</small>
                    <textarea rows={2} value={montagemAberta.extras} onChange={(e) => muda({ extras: e.target.value })} placeholder={tipo === "prato" ? "Ovo = 2\nBatata frita = 6" : tipo === "lanche" ? "Bacon = 4\nOvo = 2\nCheddar = 3" : tipo === "sabor" ? "Cobertura = 2" : "Ovo = 2\nQueijo a mais = 3"} />
                  </label>
                  <button type="button" className="montagem-modelo" onClick={() => muda(textoMontagem(MODELOS[tipo]))}>
                    Usar o exemplo de {info.nome.toLowerCase()}
                  </button>
                </>
              )}
              {montagemAberta.erro && <p className="montagem-erro">{montagemAberta.erro}</p>}
              <div className="modal-acoes">
                <button type="button" className="modal-btn cancelar" onClick={() => setMontagemAberta(null)}>{montagemAberta.novo ? "Depois" : "Cancelar"}</button>
                <button type="button" className="modal-btn confirmar" onClick={salvarMontagem}>Salvar</button>
              </div>
            </div>
          </div>
        );
      })()}

      {prontasAbertas && (
        <div className="modal-overlay" onClick={() => !pondoPronta && setProntasAbertas(false)}>
          <div className="modal-card montagem-card" onClick={(e) => e.stopPropagation()}>
            <h2>➕ Categoria pronta</h2>
            <p>A categoria entra no fim do cardápio com produtos de exemplo, já com sabores, recheios ou montagem. Depois é só mudar nomes e preços.</p>
            <div className="prontas-grade">
              {CATEGORIAS_PRONTAS.map((c) => (
                <button type="button" key={c.id} className="tipo-op" disabled={pondoPronta} onClick={() => porCategoriaPronta(c)}>
                  <strong>{c.emoji} {c.categoria}</strong>
                  <small>{tipoInfo(c.tipo).nome} · {c.itens.map((i) => i.nome).slice(0, 3).join(", ")}</small>
                </button>
              ))}
            </div>
            <div className="modal-acoes">
              <button type="button" className="modal-btn cancelar" disabled={pondoPronta} onClick={() => setProntasAbertas(false)}>Fechar</button>
            </div>
          </div>
        </div>
      )}

      {gerenciandoCategorias && (
        <div className="pedido-card categorias-painel">
          <div className="categorias-painel-header">
            <h3>Categorias</h3>
            <button
              className="produto-mini-btn"
              onClick={() => {
                setCriandoCategoria(true);
                setErroCategoria("");
              }}
              title="Nova categoria"
            >
              +
            </button>
          </div>

          <p className="categorias-dica">
            Arraste (ou use as setas) para reordenar. A ordem aparece no
            cardápio do cliente e na tela de pedidos.
          </p>

          {categorias.length === 0 && (
            <p className="categorias-vazio">Nenhuma categoria cadastrada ainda.</p>
          )}

          <ul className="categorias-lista">
            {categorias.map((categoria, index) => (
              <li
                key={categoria.id}
                className={`categoria-linha ${indexSobre === index ? "sobre" : ""}`}
                draggable
                onDragStart={() => aoIniciarArrasto(index)}
                onDragOver={(e) => aoPassarPorCima(e, index)}
                onDrop={() => aoSoltar(index)}
                onDragEnd={() => setIndexSobre(null)}
              >
                <span className="categoria-alca" title="Arraste para reordenar">
                  ⠿
                </span>

                <span className="categoria-nome">{categoria.nome}</span>

                <span className="categoria-contagem">
                  {(produtosPorCategoria[categoria.nome] || []).length} itens
                </span>

                <select
                  className="categoria-tipo"
                  value={categoria.tipo || tipoPelaCategoria(categoria.nome)}
                  onChange={(e) => mudarTipoCategoria(categoria, e.target.value)}
                  title="Tipo dos produtos novos desta categoria"
                  aria-label={`Tipo dos produtos de ${categoria.nome}`}
                >
                  {TIPOS.map((t) => (
                    <option key={t.id} value={t.id}>{t.emoji} {t.nome}</option>
                  ))}
                </select>

                <div className="categoria-acoes">
                  <button
                    onClick={() => moverCategoriaBotao(index, -1)}
                    disabled={index === 0}
                    title="Mover para cima"
                  >
                    ▲
                  </button>
                  <button
                    onClick={() => moverCategoriaBotao(index, 1)}
                    disabled={index === categorias.length - 1}
                    title="Mover para baixo"
                  >
                    ▼
                  </button>
                  <button
                    onClick={() => iniciarEdicaoCategoria(categoria)}
                    title="Renomear"
                  >
                    ✏️
                  </button>
                  <button
                    onClick={() => abrirExclusaoCategoria(categoria)}
                    title="Excluir"
                    className="categoria-btn-excluir"
                  >
                    🗑️
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {combo && (() => {
        const opcoes = Array.from(new Set(produtos.filter((p) => !Array.isArray(p.combo)).map((p) => (p.nome || "").trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b, "pt-BR"));
        return (
          <div className="modal-fechar-dia" onClick={() => !combo.salvando && setCombo(null)}>
            <div className="modal-fechar-dia-card produto-modal-card" onClick={(e) => e.stopPropagation()}>
              <div className="modal-fechar-dia-icone">🍔</div>
              <h2>Criar combo</h2>
              <p>Junta itens num só produto com um preço só. Aparece no cardápio como um item; o cliente toca e pede o combo inteiro.</p>
              {combo.erro && <strong>{combo.erro}</strong>}
              <div className="produto-modal-form">
                <input placeholder="Nome do combo (ex.: Combo 2 Duplo Cheddar + Batata)" value={combo.nome} onChange={(e) => setCombo({ ...combo, nome: e.target.value, erro: "" })} maxLength={80} autoFocus />
                <input placeholder="Preço do combo (ex.: 79,99)" inputMode="decimal" value={combo.preco} onChange={(e) => setCombo({ ...combo, preco: e.target.value, erro: "" })} />
                <input placeholder="Categoria (ex.: Combos)" value={combo.categoria} onChange={(e) => setCombo({ ...combo, categoria: e.target.value, erro: "" })} maxLength={40} />

                <p className="combo-rotulo">Itens do combo</p>
                {combo.itens.length > 0 && (
                  <ul className="combo-itens">
                    {combo.itens.map((it, i) => (
                      <li key={i}>
                        <span>{it.qtd > 1 ? `${it.qtd}x ` : ""}{it.nome}</span>
                        <button type="button" onClick={() => tiraItemCombo(i)} aria-label={`Tirar ${it.nome}`}>✕</button>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="combo-add">
                  <input type="number" min="1" max="20" value={combo.qtd} onChange={(e) => setCombo({ ...combo, qtd: e.target.value })} aria-label="Quantidade" className="combo-qtd" />
                  {opcoes.length ? (
                    <select value={combo.escolha} onChange={(e) => setCombo({ ...combo, escolha: e.target.value, erro: "" })} aria-label="Item do combo">
                      <option value="">Escolha um item…</option>
                      {opcoes.map((n) => <option key={n} value={n}>{n}</option>)}
                    </select>
                  ) : (
                    <input value={combo.escolha} onChange={(e) => setCombo({ ...combo, escolha: e.target.value, erro: "" })} placeholder="Nome do item" maxLength={60} />
                  )}
                  <button type="button" className="combo-add-btn" onClick={addItemCombo}>Adicionar</button>
                </div>
              </div>
              <div className="modal-fechar-dia-botoes">
                <button className="modal-btn-cancelar" disabled={combo.salvando} onClick={() => setCombo(null)}>Cancelar</button>
                <button className="modal-btn-confirmar" disabled={combo.salvando} onClick={salvarCombo}>{combo.salvando ? "Salvando…" : "Criar combo"}</button>
              </div>
            </div>
          </div>
        );
      })()}

      {colar && (() => {
        const previa = lerCardapioColado(colar.texto);
        const totalItens = previa.reduce((n, c) => n + c.itens.length, 0);
        return (
          <div className="modal-fechar-dia" onClick={() => !colar.importando && setColar(null)}>
            <div className="modal-fechar-dia-card produto-modal-card" onClick={(e) => e.stopPropagation()}>
              <div className="modal-fechar-dia-icone">📋</div>
              <h2>Colar cardápio</h2>
              <p>
                Cole o cardápio em texto, uma linha por item: <code>Nome | Preço</code>. Uma linha
                começando com <code>##</code> abre uma categoria nova. Itens sem preço fixo: <code>Nome | a consultar</code>.
              </p>
              {colar.erro && <strong>{colar.erro}</strong>}
              <div className="produto-modal-form">
                <textarea
                  rows={10}
                  placeholder={"## Bebidas\nCoca-Cola lata | 7,00\nÁgua | 3,00\n\n## Sobremesas\nPudim | a consultar"}
                  value={colar.texto}
                  onChange={(e) => setColar({ ...colar, texto: e.target.value, erro: "" })}
                  autoFocus
                />
              </div>
              {totalItens > 0 && (
                <div className="combo-rotulo" style={{ textAlign: "left" }}>
                  <p>
                    <strong>{totalItens}</strong> item(ns) em <strong>{previa.length}</strong> categoria(s):
                  </p>
                  <ul className="combo-itens" style={{ maxHeight: 160, overflow: "auto" }}>
                    {previa.map((c) => (
                      <li key={c.categoria} style={{ display: "block" }}>
                        <span>{c.categoria} · {c.itens.length} item(ns)</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="modal-fechar-dia-botoes">
                <button className="modal-btn-cancelar" disabled={colar.importando} onClick={() => setColar(null)}>
                  Cancelar
                </button>
                <button className="modal-btn-confirmar" disabled={colar.importando || !totalItens} onClick={confirmarColar}>
                  {colar.importando ? "Importando…" : `Importar ${totalItens || ""}`.trim()}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {criandoCategoria && (
        <div className="modal-fechar-dia">
          <div className="modal-fechar-dia-card produto-modal-card">
            <div className="modal-fechar-dia-icone">🗂️</div>
            <h2>Nova categoria</h2>
            <p>Ela aparecerá ao final da lista, você pode reordenar depois.</p>

            {erroCategoria && <strong>{erroCategoria}</strong>}

            <div className="produto-modal-form">
              <input
                placeholder="Nome da categoria"
                value={nomeNovaCategoria}
                onChange={(e) => setNomeNovaCategoria(e.target.value)}
                autoFocus
              />
            </div>

            <div className="modal-fechar-dia-botoes">
              <button
                className="modal-btn-cancelar"
                onClick={() => {
                  setCriandoCategoria(false);
                  setErroCategoria("");
                }}
              >
                Cancelar
              </button>
              <button className="modal-btn-confirmar" onClick={confirmarCriarCategoria}>
                Criar
              </button>
            </div>
          </div>
        </div>
      )}

      {categoriaEditando && (
        <div className="modal-fechar-dia">
          <div className="modal-fechar-dia-card produto-modal-card">
            <div className="modal-fechar-dia-icone">✏️</div>
            <h2>Renomear categoria</h2>
            <p>Os produtos dessa categoria são atualizados automaticamente.</p>

            {erroCategoria && <strong>{erroCategoria}</strong>}

            <div className="produto-modal-form">
              <input
                value={nomeEditadoCategoria}
                onChange={(e) => setNomeEditadoCategoria(e.target.value)}
                autoFocus
              />
            </div>

            <div className="modal-fechar-dia-botoes">
              <button
                className="modal-btn-cancelar"
                onClick={() => {
                  setCategoriaEditando(null);
                  setErroCategoria("");
                }}
              >
                Cancelar
              </button>
              <button className="modal-btn-confirmar" onClick={confirmarRenomearCategoria}>
                Salvar
              </button>
            </div>
          </div>
        </div>
      )}

      {categoriaParaExcluir && (
        <div className="modal-fechar-dia">
          <div className="modal-fechar-dia-card produto-modal-card">
            <div className="modal-fechar-dia-icone">🗑️</div>
            <h2>Excluir "{categoriaParaExcluir.nome}"?</h2>

            {(produtosPorCategoria[categoriaParaExcluir.nome] || []).length > 0 ? (
              <>
                <p>
                  Essa categoria tem{" "}
                  <strong>
                    {(produtosPorCategoria[categoriaParaExcluir.nome] || []).length}
                  </strong>{" "}
                  produto(s). Escolha o que fazer com eles:
                </p>

                <div className="produto-modal-form">
                  <label className="opcao-radio">
                    <input
                      type="radio"
                      checked={acaoExclusao === "sem-categoria"}
                      onChange={() => setAcaoExclusao("sem-categoria")}
                    />
                    Deixar sem categoria
                  </label>

                  <label className="opcao-radio">
                    <input
                      type="radio"
                      checked={acaoExclusao === "mover"}
                      onChange={() => setAcaoExclusao("mover")}
                    />
                    Mover para outra categoria
                  </label>

                  <label className="opcao-radio">
                    <input
                      type="radio"
                      checked={acaoExclusao === "apagar"}
                      onChange={() => setAcaoExclusao("apagar")}
                    />
                    Apagar também os produtos dela (ex.: cardápio de exemplo)
                  </label>
                  {acaoExclusao === "apagar" && (
                    <p className="montagem-erro">
                      Some do cardápio: {(produtosPorCategoria[categoriaParaExcluir.nome] || []).map((p) => p.nome).join(", ")}. As vendas já feitas continuam no histórico.
                    </p>
                  )}

                  {acaoExclusao === "mover" && (
                    <select
                      value={categoriaDestinoExclusao}
                      onChange={(e) => setCategoriaDestinoExclusao(e.target.value)}
                    >
                      <option value="">Selecione...</option>
                      {produtosDisponiveisComoDestino(categoriaParaExcluir.nome).map(
                        (c) => (
                          <option key={c.id} value={c.nome}>
                            {c.nome}
                          </option>
                        )
                      )}
                    </select>
                  )}
                </div>
              </>
            ) : (
              <p>Essa categoria não tem produtos.</p>
            )}

            <div className="modal-fechar-dia-botoes">
              <button
                className="modal-btn-cancelar"
                onClick={() => setCategoriaParaExcluir(null)}
              >
                Cancelar
              </button>
              <button
                className="modal-btn-confirmar"
                onClick={confirmarExclusaoCategoria}
                disabled={
                  acaoExclusao === "mover" && !categoriaDestinoExclusao
                }
              >
                Excluir
              </button>
            </div>
          </div>
        </div>
      )}

      {produtoParaExcluir && (
        <div className="modal-fechar-dia">
          <div className="modal-fechar-dia-card">
            <div className="modal-fechar-dia-icone">🗑️</div>

            <h2>Excluir produto?</h2>

            <p>
              Você está prestes a excluir{" "}
              <strong>{produtoParaExcluir.nome}</strong> do cardápio.
            </p>

            <strong>Essa ação não pode ser desfeita.</strong>

            <div className="modal-fechar-dia-botoes">
              <button
                className="modal-btn-cancelar"
                onClick={() => setProdutoParaExcluir(null)}
              >
                Cancelar
              </button>

              <button
                className="modal-btn-confirmar"
                onClick={confirmarExcluirProduto}
              >
                Excluir
              </button>
            </div>
          </div>
        </div>
      )}

      {produtos.length === 0 && (
        <div style={{ marginBottom: "16px" }}>
          {LOJA_IFTECH ? (
            <>
              <p style={{ margin: "0 2px 8px", fontWeight: 700 }}>Começar com um cardápio de exemplo. O que a loja vende?</p>
              <div className="prontas-grade">
                {CARDAPIOS_EXEMPLO.map((c) => (
                  <button type="button" key={c.id} className="tipo-op" onClick={() => importarProdutosPadrao(c.id)}>
                    <strong>{c.emoji} {c.nome}</strong>
                    <small>{c.descricao}</small>
                  </button>
                ))}
              </div>
              <p style={{ margin: "8px 2px 0", fontSize: 13, opacity: 0.75 }}>
                Depois é só mudar nomes e preços. Vende mais coisas? Toque em 🧩 para pôr outra categoria pronta.
              </p>
            </>
          ) : (
            <button className="btn-verde" style={{ width: "100%" }} onClick={() => importarProdutosPadrao()}>
              Importar cardápio padrão
            </button>
          )}
        </div>
      )}
      {(() => {
        const termo = normalizar(busca);
        let algum = false;
        const blocos = categoriasExibidas.map((categoria) => {
          const itens = ordenarItensCategoria(produtosPorCategoria[categoria.nome] || []).filter(
            (p) => !termo || normalizar(p.nome).includes(termo)
          );
          if (termo && !itens.length) return null;
          algum = algum || itens.length > 0;
          return (
            <section key={categoria.id} className="prod-cat">
              <h3>
                {categoria.nome} <small>{itens.length}</small>
              </h3>
              {itens.length === 0 && <p className="prod-vazio">Nenhum produto nesta categoria.</p>}
              <div className="prod-lista">
                {itens.map((produto) => {
                  const tipo = tipoDe(produto);
                  const info = tipoInfo(tipo);
                  const comOpcoes = tipo !== "simples";
                  const ok = comOpcoes && temMontagem(produto);
                  return (
                    <button type="button" key={produto.id} className="prod-item" onClick={() => abrirFicha(produto)}>
                      {fotos[produto.id] && <img className="prod-item-foto" src={fotos[produto.id]} alt="" loading="lazy" />}
                      <span className="prod-item-nome">
                        {produto.nome}
                        {Array.isArray(produto.combo) && produto.combo.length > 0 ? (
                          <small className="prod-item-vem">🍔 {produto.combo.map((c) => `${c.qtd > 1 ? `${c.qtd}x ` : ""}${c.nome}`).join(" + ")}</small>
                        ) : (
                          (produto.montagem?.vem || []).length > 0 && <small className="prod-item-vem">{produto.montagem.vem.join(", ")}</small>
                        )}
                        {comOpcoes && !ok && <small className="prod-tag falta">{info.emoji} falta pôr as opções</small>}
                      </span>
                      <strong className="prod-item-preco">
                        {precosDoCardapio(produto)
                          ? precosDoCardapio(produto).map((x) => (
                              <span key={x.nome} className="prod-item-preco-op"><small>{x.nome}</small> R$ {formatarMoeda(x.preco)}</span>
                            ))
                          : produto.aConsultar === true && !(Number(produto.preco) > 0) ? "a consultar" : `R$ ${formatarMoeda(produto.preco)}${produto.porKg ? " o kg" : ""}`}
                      </strong>
                    </button>
                  );
                })}
              </div>
            </section>
          );
        });
        return termo && !algum ? <p className="prod-vazio">Nenhum produto com “{busca}”.</p> : blocos;
      })()}

      {ficha && (() => {
        // Produto novo: ainda não está no banco; a tela usa o que já foi escrito.
        const produto = ficha.novo ? { id: ficha.id, nome: ficha.nome, categoria: ficha.categoria } : produtos.find((p) => p.id === ficha.id);
        if (!produto) return null;
        const escolherCategoria = (categoria) =>
          setFicha({ ...ficha, categoria, erro: "", ...(ficha.novo && !ficha.tipoEscolhido && categoria !== NOVA_CATEGORIA ? { tipo: sugerirTipo(categoria) } : {}) });
        return (
          <div className="modal-overlay prod-ficha-fundo" onClick={() => !ficha.salvando && fecharFicha()}>
            <div className="prod-ficha" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={ficha.novo ? "Novo produto" : `Editar ${produto.nome}`}>
              <div className="prod-ficha-topo">
                <h2>{ficha.novo ? "Novo produto" : "Editar produto"}</h2>
                <button type="button" className="prod-ficha-x" onClick={fecharFicha} aria-label="Fechar">✕</button>
              </div>
              <label>
                Nome
                <input value={ficha.nome} placeholder={ficha.novo ? "Ex.: Coca-Cola lata, Prato do dia, Pastel" : undefined} autoFocus={ficha.novo} onChange={(e) => setFicha({ ...ficha, nome: e.target.value, erro: "" })} />
              </label>
              {(porQuilo || ficha.porKg) && (
              <label className="prod-porkg">
                <input type="checkbox" checked={!!ficha.porKg} onChange={(e) => setFicha({ ...ficha, porKg: e.target.checked, erro: "" })} />
                <span>
                  <b>Vendido por quilo (self-service)</b>
                  <small>Açaí, sorvete, comida a quilo: no pedido o sistema pergunta quanto pesou (ex.: 1,14 kg) e calcula o valor.</small>
                </span>
              </label>
              )}
              {!ficha.porKg && (
              <label className="prod-porkg">
                <input type="checkbox" checked={!!ficha.aConsultar} onChange={(e) => setFicha({ ...ficha, aConsultar: e.target.checked, erro: "" })} />
                <span>
                  <b>Preço a consultar</b>
                  <small>Sobremesa do dia, peixe, prato que muda de valor: no cardápio aparece &quot;Preço a consultar&quot; e o garçom digita o valor na hora de lançar.</small>
                </span>
              </label>
              )}
              {!ficha.porKg && (
              <label className="prod-porkg">
                <input type="checkbox" checked={typeof ficha.meio === "boolean" ? ficha.meio : fazMeioAMeio({ categoria: ficha.categoria })} onChange={(e) => setFicha({ ...ficha, meio: e.target.checked, erro: "" })} />
                <span>
                  <b>Pode pedir meio a meio</b>
                  <small>Pizza: na hora de pedir aparece &quot;Meio a meio com&quot; e os outros sabores da mesma categoria. Cobra o preço da mais cara.</small>
                </span>
              </label>
              )}
              <div className="prod-ficha-dupla">
                <label>
                  {ficha.porKg ? "Preço do quilo (R$)" : ficha.aConsultar ? "Preço (deixe vazio)" : "Preço (R$)"}
                  {!ficha.porKg && precoPelasOpcoes(ficha.tipo, ficha.ed) !== null ? (
                    <>
                      <input type="text" readOnly value={String(precoPelasOpcoes(ficha.tipo, ficha.ed).toFixed(2)).replace(".", ",")} aria-describedby="prod-preco-op" />
                      <small id="prod-preco-op" className="prod-preco-op">pelo preço das opções (o menor)</small>
                    </>
                  ) : (
                    <input type="number" inputMode="decimal" step="0.01" value={ficha.preco} onChange={(e) => setFicha({ ...ficha, preco: e.target.value, erro: "" })} />
                  )}
                </label>
                {ficha.novo && (
                  <label>
                    Quantidade em estoque
                    <input type="number" inputMode="numeric" min="0" step="1" placeholder="0" value={ficha.quantidade ?? ""} onChange={(e) => setFicha({ ...ficha, quantidade: e.target.value, erro: "" })} aria-describedby="prod-qtd-ajuda" />
                    <small id="prod-qtd-ajuda" className="prod-preco-op">Quantos você tem agora. Pondo um número, o produto some do cardápio quando chegar a zero. Em branco, fica como sempre foi: sem controle de quantidade.</small>
                  </label>
                )}
                <label>
                  Categoria
                  <select value={ficha.categoria} onChange={(e) => escolherCategoria(e.target.value)}>
                    {ficha.novo && <option value="" disabled>Escolha…</option>}
                    {categoriasExibidas.map((c) => (
                      <option key={c.id} value={c.nome}>{c.nome}</option>
                    ))}
                    {ficha.novo && <option value={NOVA_CATEGORIA}>+ Categoria nova</option>}
                  </select>
                </label>
              </div>
              {ficha.novo && ficha.categoria === NOVA_CATEGORIA && (
                <label>
                  Nome da categoria nova
                  <input value={ficha.novaCategoria} placeholder="Ex.: Bebidas, Sobremesas, Porções" onChange={(e) => setFicha({ ...ficha, novaCategoria: e.target.value, erro: "", ...(!ficha.tipoEscolhido ? { tipo: tipoDaCategoria(e.target.value) } : {}) })} />
                </label>
              )}
              {fotosLigado && <FotoProduto produto={produto} foto={fotos[produto.id] || null} />}
              <EditorOpcoes porQuilo={porQuilo} precoBase={ficha.preco} semVem={financasLigado} ingredientes={nomesIngredientes || []} tipo={ficha.tipo} ed={ficha.ed} onTipo={(t) => setFicha({ ...ficha, tipo: t, tipoEscolhido: true, erro: "" })} onChange={(ed) => setFicha({ ...ficha, ed, erro: "" })} />
              {financasLigado && (
                <div className="prod-ficha-ingred prod-ficha-custo">
                  <span className="eo-rotulo">🧮 Ingredientes</span>
                  <p className="eo-dica">O que vai em 1 {produto.nome || "unidade"} e quanto de cada (arroz, feijão, frango…). Soma o custo; o preço de cada ingrediente fica na aba Ingredientes. Produto comprado pronto (refrigerante) não precisa.</p>
                  <FichaDoProduto key={produto.id} produto={produto} precoAtual={ficha.preco} onNomes={setNomesIngredientes} grupos={gruposDaFicha(ficha)} />
                </div>
              )}
              {!financasLigado && custosLigado && (
                <div className="prod-ficha-ingred prod-ficha-custo">
                  <span className="eo-rotulo">🧮 Ingredientes</span>
                  <p className="eo-dica">Os ingredientes, as gramas de cada marmita e o custo só aparecem para o dono da loja. Saia e entre com a conta do dono para ver e mexer.</p>
                </div>
              )}
              {ficha.erro && <p className="prod-ficha-erro">{ficha.erro}</p>}
              <div className="prod-ficha-botoes">
                {ficha.novo ? (
                  <button type="button" className="prod-ficha-excluir" onClick={fecharFicha}>
                    Cancelar
                  </button>
                ) : (
                <button
                  type="button"
                  className="prod-ficha-excluir"
                  onClick={() => {
                    setFicha(null);
                    setProdutoParaExcluir(produto);
                  }}
                >
                  Excluir
                </button>
                )}
                <button type="button" className="btn-verde" disabled={ficha.salvando} onClick={salvarFicha}>
                  {ficha.salvando ? <><span className="girando" aria-hidden="true" />Salvando…</> : "Salvar"}
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}

export default Produtos;
