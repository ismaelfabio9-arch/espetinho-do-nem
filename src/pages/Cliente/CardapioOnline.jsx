// Cardápio online da loja (plano Premium): o cliente pede de casa, para entrega ou retirada, e paga
// na entrega. O pedido vai pelo servidor da IFTech (/mesas/api/entrega), que confere os preços no
// cardápio da loja e grava em Pedidos (tipo "entrega"); o garçom recebe o aviso de pedido novo.
import { useEffect, useMemo, useState } from "react";
import { collection, onSnapshot } from "../../firestore";
import { db } from "../../firebase";
import { L, getLoja, pedidoUrl } from "../../loja";
import useNomeLoja from "../../hooks/useNomeLoja";
import { mesasApi } from "../../tenant";
import { ordenarGruposPorCategoria } from "../../utils/categorias";
import { disponivelAgora, useMinuto } from "../../utils/horario";
import MontarPrato from "../../components/MontarPrato";
import PratoNoPedido from "../../components/PratoNoPedido";
import { BarraSacola, CardapioCliente, ClienteTopo, Folha, ItensSacola, useTemaClaro } from "../../components/cliente/Cliente";
import { useFotos } from "../../utils/fotos";
import { abreEscolha, comMeioAMeio, emojiCategoria, produtoEsgotado, saborEsgotado, sugestoesBebida } from "../../utils/montagem";
import { useRecurso } from "../../recursos";
import { repassaAlguma, useTaxas, totalNoPix } from "../../utils/taxas";
import MeuPedido, { guardarMeuPedido } from "../../components/cliente/MeuPedido";
import { mapaDaLoja, moeda, pegarPosicao, useEntrega, distanciaKm, taxaPorDistancia, lojaNoHorario, proximaAbertura } from "../../utils/entrega";
import "../../styles/Cliente/CardapioOnline.css";
import QuerMais, { sugestoesComplemento } from "../../components/QuerMais";
import { linkWhats, useWhatsLoja } from "../../utils/contato";
import { partesDoItem } from "../../utils/montagem";

const GUARDADO = "iftech:cardapio-online:cliente";
const PAGAMENTOS = ["Dinheiro", "Pix", "Cartão"];

function lerGuardado() {
  try {
    return JSON.parse(localStorage.getItem(GUARDADO) || "{}") || {};
  } catch {
    return {};
  }
}

/**
 * Cardápio do cliente. Com `totem`, é a tela de autoatendimento no aparelho da própria loja: sempre
 * retirada no balcão, pagamento só no Pix da tela, nada do cliente anterior guardado no aparelho, e
 * a tela volta sozinha ao cardápio quando o pagamento é confirmado ou quando o cliente vai embora.
 */
export default function CardapioOnline({ totem = false }) {
  useTemaClaro();
  const nomeLoja = useNomeLoja();
  // Título da aba do cardápio: nome da loja + "Cardápio" (sem "Sistema de Mesas" e sem o código).
  useEffect(() => {
    const antes = document.title;
    document.title = nomeLoja ? `${nomeLoja} · Cardápio` : "Cardápio · IFTech";
    return () => {
      document.title = antes;
    };
  }, [nomeLoja]);
  const [sacolaAberta, setSacolaAberta] = useState(false);
  const entrega = useEntrega();
  const ligadoNoPlano = useRecurso("pedido-online");
  // Autoatendimento é função à parte: a IFTech liga na Central da Loja de quem pediu.
  const totemLigado = useRecurso("autoatendimento");
  const montarLigado = useRecurso("montar-prato");
  // Fotos dos produtos (planos Completo e Premium).
  const fotos = useFotos(useRecurso("fotos"));
  const estoqueLigado = useRecurso("estoque");
  // Chave da Kit Burger: o estoque é contado por sabor, então o sabor que zerou sai sozinho.
  const porSabor = useRecurso("quantidade-por-opcao");
  const porQuantidade = useRecurso("esgotado-por-quantidade");
  // Chave da Kit Burger: ela vende mesmo com o estoque zerado, então nada some do cardápio por
  // causa da contagem — nem o produto, nem o sabor.
  const venderZerado = useRecurso("vender-zerado");
  const taxas = useTaxas();
  const [categoriasDocs, setCategoriasDocs] = useState([]);
  const minuto = useMinuto();
  const [produtos, setProdutos] = useState([]);
  const [estoque, setEstoque] = useState({});
  const [carrinho, setCarrinho] = useState({});
  const [montando, setMontando] = useState(null);
  // Prato que já está no pedido: pergunta se edita (esqueceu o feijão) ou acrescenta mais um.
  const [perguntar, setPerguntar] = useState(null);
  const [editando, setEditando] = useState(null); // chave da linha do pedido que está sendo editada
  const [etapa, setEtapa] = useState("cardapio");
  const whatsLoja = useWhatsLoja();
  // "Vai querer mais alguma coisa?": oferecido uma vez em cada pedido, antes dos dados.
  const [querMais, setQuerMais] = useState(null); // sugestões guardadas ao abrir (o que o cliente toca não some)
  const [ofereceu, setOfereceu] = useState(false);
  // Aparelho da loja é compartilhado: no totem não se lê nem se guarda nada do cliente anterior.
  const g = totem ? {} : lerGuardado();
  const [form, setForm] = useState({ modo: totem ? "retirada" : "entrega", cliente: g.cliente || "", telefone: g.telefone || "", endereco: g.endereco || "", referencia: g.referencia || "", cep: g.cep || "", rua: g.rua || "", numero: g.numero || "", complemento: g.complemento || "", bairro: g.bairro || "", cidade: g.cidade || "", uf: g.uf || "", pagamento: "", troco: "", obs: "" });
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState({ texto: "", campo: "" });
  const [feito, setFeito] = useState(null);
  // Pagamento online (Pix na conta do restaurante): espera a confirmação para o pedido cair no painel.
  const [pagoPix, setPagoPix] = useState(false);
  const [copiado, setCopiado] = useState(false);
  // Taxa por distância (GPS): o cliente compartilha a localização; o servidor é quem confirma a taxa.
  const [local, setLocal] = useState(null);
  const [geoMsg, setGeoMsg] = useState("");
  const [pegandoLocal, setPegandoLocal] = useState(false);
  // iFood Entrega: cotação do iFood para o ponto do cliente (o servidor cota de novo no envio).
  const [cotIfood, setCotIfood] = useState(null); // null | { carregando } | { ifood, taxa, minMin, maxMin, chave }
  const [recotar, setRecotar] = useState(0);
  // iFood Entrega: busca rua, bairro e cidade pelo CEP (ViaCEP), sem apagar o que o cliente já escreveu.
  const [cepMsg, setCepMsg] = useState("");
  async function buscarCep(valor) {
    const cep = String(valor || "").replace(/\D/g, "");
    if (cep.length !== 8) return;
    setCepMsg("Buscando o CEP…");
    try {
      const r = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
      const d = r.ok ? await r.json() : null;
      if (!d || d.erro) return setCepMsg("CEP não encontrado. Confira ou escreva o endereço.");
      setForm((f) => ({
        ...f,
        rua: f.rua || String(d.logradouro || "").slice(0, 120),
        bairro: f.bairro || String(d.bairro || "").slice(0, 80),
        cidade: String(d.localidade || f.cidade || "").slice(0, 60),
        uf: String(d.uf || f.uf || "").slice(0, 2).toUpperCase(),
      }));
      setCepMsg("");
    } catch {
      setCepMsg("Não deu pra buscar o CEP. Escreva o endereço.");
    }
  }
  function pegarMinhaLocal() {
    setPegandoLocal(true);
    setGeoMsg("Pegando sua localização…");
    pegarPosicao({
      semGps: () => {
        setGeoMsg("Seu aparelho não tem localização. Escolha retirar no balcão, se tiver.");
        setPegandoLocal(false);
      },
      sucesso: (p) => {
        setLocal({ lat: p.coords.latitude, lng: p.coords.longitude });
        setGeoMsg("");
        setPegandoLocal(false);
      },
      erro: () => {
        setGeoMsg("Não deu pra pegar sua localização. Permita no navegador e tente de novo.");
        setPegandoLocal(false);
      },
    });
  }

  useEffect(() => {
    const a = onSnapshot(collection(db, ...L(), "categorias"), (s) => setCategoriasDocs(s.docs.map((d) => ({ id: d.id, ...d.data() }))));
    const b = onSnapshot(collection(db, ...L(), "estoque"), (s) => setEstoque(Object.fromEntries(s.docs.map((d) => [d.id, d.data()]))));
    return () => {
      a();
      b();
    };
  }, []);

  useEffect(
    () =>
      onSnapshot(collection(db, ...L(), "produtos"), (s) => {
        const grupos = {};
        // Pizza: ganha a escolha "Meio a meio com" (o servidor monta igual e confere o preço).
        comMeioAMeio(s.docs.map((d) => ({ id: d.id, ...d.data() })))
          .filter((p) => disponivelAgora(p, categoriasDocs))
          .forEach((p) => {
            // Produto sem categoria ou sem nome não pode derrubar a página (tela preta).
            const cat = String(p.categoria || "").trim() || "Outros";
            if (!grupos[cat]) grupos[cat] = { categoria: cat, itens: [] };
            grupos[cat].itens.push({ id: p.id, nome: String(p.nome || "Produto"), ...(p.mostrarPeso && p.peso > 0 ? { peso: p.peso } : {}), preco: Number(p.preco || 0) || 0, ...(p.porKg ? { porKg: true } : {}), ...(p.aConsultar === true && !(Number(p.preco) > 0) ? { aConsultar: true } : {}), montagem: p.montagem || null, tipo: p.tipo || null, ordem: p.ordem });
          });
        setProdutos(ordenarGruposPorCategoria(Object.values(grupos), categoriasDocs));
      }),
    [categoriasDocs, minuto]
  );

  const linhas = Object.values(carrinho);
  const subtotal = linhas.reduce((s, l) => s + l.preco * l.quantidade, 0);
  const qtdItens = linhas.reduce((s, l) => s + l.quantidade, 0);
  const temRetirada = entrega.retirada;
  const modo = totem ? "retirada" : temRetirada ? form.modo : "entrega";
  const ehKm = entrega.modoTaxa === "km";
  const ehIfood = entrega.ifood === true; // entregador do iFood: endereço em partes + GPS
  const distancia = ehKm && entrega.loja && local ? distanciaKm(entrega.loja, local) : null;
  const taxaKm = distancia === null ? null : taxaPorDistancia(entrega.faixas, distancia);
  const precisaLocal = modo === "entrega" && (ehKm || ehIfood) && !local; // ainda não compartilhou a localização
  // Entrega pelo iFood: taxa da cotação e pagamento só Pix online. Sem iFood para o endereço, entrega da loja.
  const chaveCot = ehIfood && modo === "entrega" && local ? `${local.lat},${local.lng},${recotar}` : "";
  const cotando = !!chaveCot && (!cotIfood || cotIfood.chave !== chaveCot || cotIfood.carregando);
  const peloIfood = !!chaveCot && !cotando && cotIfood?.ifood === true;
  const foraDeArea = modo === "entrega" && ehKm && !peloIfood && !cotando && distancia !== null && taxaKm === null; // além da última faixa
  const taxaEntrega = modo !== "entrega" ? 0 : peloIfood ? cotIfood.taxa : ehKm ? (taxaKm ?? 0) : entrega.taxa;
  const total = Math.round((subtotal + taxaEntrega) * 100) / 100;
  // Pix pelo QR Code: quando a loja repassa a taxa, o cliente paga o total mais a taxa do Pix.
  const ehPix = form.pagamento === "Pix";
  const pixInfo = totalNoPix(total, taxas);
  const totalPagar = ehPix ? pixInfo.total : total;
  const avisoCartao = repassaAlguma(taxas);
  const avisoPix = taxas.passarPix && taxas.pix > 0;
  const avisoTaxas =
    avisoCartao || avisoPix
      ? `${avisoCartao ? "No cartão tem o acréscimo da taxa da maquininha. " : ""}${avisoPix ? "No Pix tem o acréscimo da taxa do Pix. " : ""}Dinheiro sem acréscimo.`.trim()
      : null;
  const bloqueiaEnvio = precisaLocal || foraDeArea || cotando;
  // Loja que só aceita pedido pago antes: o cliente paga o Pix na hora, como na entrega pelo iFood.
  const soPago = entrega.pagoAntes === true;
  // O cartão na entrega depende do entregador levar maquininha: cada loja diz se leva.
  const cartaoNaRua = entrega.cartaoNaEntrega;
  const pagamentos =
    totem || peloIfood || soPago
      ? ["Pix"]
      : modo === "entrega" && !cartaoNaRua
        ? PAGAMENTOS.filter((p) => p !== "Cartão")
        : PAGAMENTOS;

  useEffect(() => {
    if (!chaveCot) return;
    let vivo = true;
    setCotIfood({ carregando: true, chave: chaveCot });
    mesasApi("ifood-cotar", { loja: getLoja(), lat: local.lat, lng: local.lng }, false)
      .then((r) => vivo && setCotIfood({ ifood: r?.ifood === true, taxa: Number(r?.taxa) || 0, minMin: r?.minMin ?? null, maxMin: r?.maxMin ?? null, chave: chaveCot }))
      .catch(() => vivo && setCotIfood({ ifood: false, chave: chaveCot }));
    return () => {
      vivo = false;
    };
  }, [chaveCot]); // eslint-disable-line react-hooks/exhaustive-deps

  // Entrega pelo iFood e loja de pedido pago antes são só com Pix: já deixa o Pix escolhido.
  useEffect(() => {
    if ((totem || peloIfood || soPago) && form.pagamento !== "Pix") setForm((f) => ({ ...f, pagamento: "Pix", troco: "" }));
  }, [totem, peloIfood, soPago, form.pagamento]);
  const porProduto = useMemo(() => {
    const m = {};
    linhas.forEach((l) => (m[l.produtoId] = (m[l.produtoId] || 0) + l.quantidade));
    return m;
  }, [linhas]);
  // Contado por sabor: o produto só some do cardápio quando todos os sabores acabaram.
  const esgotado = (item) => estoqueLigado && produtoEsgotado(estoque, item, { porSabor, porQuantidade, venderZerado });

  const produtoPorId = (id) => produtos.flatMap((g) => g.itens).find((i) => i.id === id);
  const linhasDoProduto = (id) => linhas.filter((l) => l.produtoId === id && l.montagem);

  function editarLinha(l) {
    const item = produtoPorId(l.produtoId);
    if (!item) return;
    setPerguntar(null);
    setEditando(l.chave);
    setMontando(item);
  }

  function adicionar(item) {
    if (abreEscolha(item, montarLigado)) {
      if (linhasDoProduto(item.id).length) return setPerguntar(item);
      setEditando(null);
      return setMontando(item);
    }
    setCarrinho((c) => ({ ...c, [item.id]: { chave: item.id, produtoId: item.id, nome: item.nome, preco: item.preco, quantidade: (c[item.id]?.quantidade || 0) + 1 } }));
  }
  function adicionarMontado({ prato, bebidas, qtd: quantos = 1 }) {
    setCarrinho((c) => {
      const novo = { ...c };
      const chave = `m:${prato.nome}`;
      // Editando: a linha antiga sai e a nova fica com a mesma quantidade.
      const antiga = editando ? c[editando] : null;
      if (antiga) delete novo[editando];
      const qtd = antiga ? antiga.quantidade : quantos;
      novo[chave] = { chave, produtoId: prato.produtoId, nome: prato.nome, preco: prato.preco, montagem: prato.montagem, quantidade: (novo[chave]?.quantidade || 0) + qtd };
      bebidas.forEach((b) => (novo[b.id] = { chave: b.id, produtoId: b.id, nome: b.nome, preco: b.preco, quantidade: (c[b.id]?.quantidade || 0) + 1 }));
      return novo;
    });
    setMontando(null);
    setEditando(null);
  }
  function ajustar(chave, d) {
    setCarrinho((c) => {
      const l = c[chave];
      if (!l) return c;
      const copia = { ...c };
      if (l.quantidade + d <= 0) delete copia[chave];
      else copia[chave] = { ...l, quantidade: l.quantidade + d };
      return copia;
    });
  }
  const muda = (campo) => (e) => {
    setForm({ ...form, [campo]: e.target.value });
    if (erro.campo === campo) setErro({ texto: "", campo: "" });
  };

  const enderecoMontado = [[form.rua, form.numero].filter(Boolean).join(", "), form.complemento, form.bairro, [form.cidade, form.uf].filter(Boolean).join("/"), form.cep && `CEP ${form.cep}`]
    .map((x) => String(x || "").trim())
    .filter(Boolean)
    .join(" - ")
    .slice(0, 160);

  async function enviar() {
    setErro({ texto: "", campo: "" });
    setEnviando(true);
    try {
      const r = await mesasApi(
        "entrega",
        {
          loja: getLoja(),
          modo,
          cliente: form.cliente,
          telefone: form.telefone,
          endereco: ehIfood && modo === "entrega" ? enderecoMontado : form.endereco,
          referencia: form.referencia,
          ...(modo === "entrega" && (ehKm || ehIfood) && local ? { lat: local.lat, lng: local.lng } : {}),
          ...(modo === "entrega" && ehIfood
            ? { enderecoIfood: { cep: form.cep.replace(/\D/g, ""), rua: form.rua, numero: form.numero, complemento: form.complemento, bairro: form.bairro, cidade: form.cidade, uf: form.uf, referencia: form.referencia } }
            : {}),
          pagamento: form.pagamento,
          troco: form.pagamento === "Dinheiro" ? form.troco : "",
          obs: form.obs,
          itens: linhas.map((l) => ({ produtoId: l.produtoId, qtd: l.quantidade, ...(l.montagem ? { montagem: l.montagem } : {}) })),
        },
        false
      );
      // No totem o aparelho é da loja: nem os dados nem o pedido do cliente ficam guardados nele.
      if (!totem) {
        try {
          localStorage.setItem(GUARDADO, JSON.stringify({ cliente: form.cliente, telefone: form.telefone, endereco: form.endereco, referencia: form.referencia, cep: form.cep, rua: form.rua, numero: form.numero, complemento: form.complemento, bairro: form.bairro, cidade: form.cidade, uf: form.uf }));
        } catch {
          /* sem armazenamento */
        }
        guardarMeuPedido(r.pedidoId);
      }
      setPagoPix(false);
      setFeito({ ...r, modo, pagamento: form.pagamento });
      setCarrinho({});
      setEtapa("feito");
    } catch (e) {
      setErro({ texto: e.message || "Não foi possível enviar o pedido. Tente de novo.", campo: e.field || "" });
      if (ehIfood && e.field === "pagamento") setRecotar((n) => n + 1); // a entrega pode ter mudado (iFood/loja)
    }
    setEnviando(false);
  }

  // Pix online: pergunta ao servidor, de tempos em tempos, se o pagamento já caiu.
  useEffect(() => {
    if (!feito?.pix || !feito?.pedidoId || pagoPix) return;
    let vivo = true;
    const checar = async () => {
      try {
        const r = await mesasApi("entrega-status", { loja: getLoja(), pedidoId: feito.pedidoId }, false);
        if (vivo && r?.pago) setPagoPix(true);
      } catch {
        /* tenta de novo na próxima */
      }
    };
    const id = setInterval(checar, 4000);
    checar();
    return () => {
      vivo = false;
      clearInterval(id);
    };
  }, [feito, pagoPix]);

  // Totem: a tela do aparelho da loja não pode apagar sozinha no meio do atendimento.
  useEffect(() => {
    if (!totem || !navigator.wakeLock) return undefined;
    let trava = null;
    let vivo = true;
    const pegar = () =>
      navigator.wakeLock
        .request("screen")
        .then((t) => {
          if (vivo) trava = t;
          else t.release().catch(() => {});
        })
        .catch(() => {});
    pegar();
    const voltou = () => document.visibilityState === "visible" && pegar();
    document.addEventListener("visibilitychange", voltou);
    return () => {
      vivo = false;
      document.removeEventListener("visibilitychange", voltou);
      if (trava) trava.release().catch(() => {});
    };
  }, [totem]);

  // Totem: deixa a tela pronta para o próximo cliente (sem nome, sem telefone, sem sacola).
  function zerarTotem() {
    setCarrinho({});
    setFeito(null);
    setPagoPix(false);
    setEtapa("cardapio");
    setSacolaAberta(false);
    setOfereceu(false);
    setQuerMais(null);
    setErro({ texto: "", campo: "" });
    setForm((f) => ({ ...f, cliente: "", telefone: "", obs: "", troco: "" }));
  }

  // Totem: pagamento confirmado — mostra o comprovante e volta sozinho ao cardápio.
  const [voltaEm, setVoltaEm] = useState(0);
  useEffect(() => {
    if (!totem || !pagoPix) return undefined;
    setVoltaEm(20);
    const conta = setInterval(() => setVoltaEm((n) => (n <= 1 ? 0 : n - 1)), 1000);
    const volta = setTimeout(zerarTotem, 20000);
    return () => {
      clearInterval(conta);
      clearTimeout(volta);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [totem, pagoPix]);

  // Totem: o cliente foi embora no meio do pedido? A tela zera sozinha e não deixa a sacola dele
  // para o próximo. Esperando o Pix a espera é maior, para ninguém perder o QR Code pagando.
  useEffect(() => {
    if (!totem || pagoPix) return undefined;
    const temCoisa = Object.keys(carrinho).length > 0 || etapa !== "cardapio" || !!form.cliente;
    if (!temCoisa) return undefined;
    const ms = etapa === "feito" ? 600000 : 180000;
    let id = setTimeout(zerarTotem, ms);
    const mexeu = () => {
      clearTimeout(id);
      id = setTimeout(zerarTotem, ms);
    };
    for (const ev of ["pointerdown", "keydown"]) document.addEventListener(ev, mexeu);
    return () => {
      clearTimeout(id);
      for (const ev of ["pointerdown", "keydown"]) document.removeEventListener(ev, mexeu);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [totem, pagoPix, etapa, carrinho, form.cliente]);

  async function copiarPix() {
    try {
      await navigator.clipboard.writeText(feito.pix.payload);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      /* sem área de transferência */
    }
  }

  const noPedido = new Set(Object.values(carrinho).map((l) => l.produtoId));
  const complementos = sugestoesComplemento(produtos, noPedido, esgotado, montarLigado);
  function verPedido() {
    if (!ofereceu && complementos.length) return setQuerMais(complementos);
    setEtapa("dados");
  }

  if (!entrega.carregado) return <div className="online cl-pagina"><p className="online-vazio"><span className="if-carrega" aria-hidden="true"><i /></span>Carregando o cardápio…</p></div>;
  const agora = new Date(minuto * 60000);
  const noHorario = lojaNoHorario(entrega, agora);
  // No totem vale o cardápio online mais a função de autoatendimento ligada para esta loja.
  const aberta = ligadoNoPlano && entrega.ligado && noHorario && (!totem || totemLigado);
  const fechadoPorHorario = ligadoNoPlano && entrega.ligado && !noHorario;
  const abreEm = fechadoPorHorario ? proximaAbertura(entrega, agora) : "";

  return (
    <div className="online cl-pagina">
      {etapa === "cardapio" ? (
        <>
        <ClienteTopo
          nome={nomeLoja}
          linha={
            aberta
              ? `${temRetirada ? "Entrega ou retirada no balcão" : "Entrega"} · ${soPago ? "pagamento no Pix, na hora do pedido" : `pagamento na ${temRetirada ? "entrega ou retirada" : "entrega"}`}`
              : fechadoPorHorario
                ? `Fechado agora${abreEm ? ` · ${abreEm}` : ""}. Você pode ver o cardápio.`
                : "A loja não está recebendo pedidos pelo site agora. Você pode ver o cardápio."
          }
          selos={[
            aberta ? { texto: "Aberto para pedidos", tom: "verde" } : { texto: fechadoPorHorario ? "Fechado agora" : "Pedidos pausados", tom: "laranja" },
            aberta ? { texto: ehIfood ? "Entrega calculada pelo endereço" : `Entrega R$ ${moeda(entrega.taxa)}` } : null,
            aberta && temRetirada ? { texto: "Retirada grátis" } : null,
          ]}
          aviso={aberta ? avisoTaxas : null}
          acoes={[
            whatsLoja && { icone: "💬", texto: "WhatsApp", sub: "falar com a loja", href: linkWhats(whatsLoja, `Olá! Vim pelo cardápio online da ${nomeLoja || "loja"}.`) },
            mapaDaLoja(entrega) && { icone: "📍", texto: "Como chegar", sub: entrega.endereco || "ver no mapa", href: mapaDaLoja(entrega) },
          ]}
        />
        <MeuPedido />
        </>
      ) : (
        <header className="online-topo cl-miolo" style={{ paddingTop: 16 }}>
          <span className="online-eyebrow">{nomeLoja || "Cardápio online"}</span>
        </header>
      )}

      {etapa === "feito" && feito && feito.pix && !pagoPix ? (
        <section className="online-feito online-pix">
          <h2>Pague o Pix para enviar o pedido</h2>
          <p className="online-pix-total">
            Pedido #{feito.numero} · <strong>R$ {moeda(feito.cobrar ?? feito.total)}</strong>
          </p>
          {feito.taxaPix > 0 && (
            <p className="online-pix-taxa">Inclui R$ {moeda(feito.taxaPix)} de taxa do Pix · pedido R$ {moeda(feito.total)}</p>
          )}
          {feito.pix.encodedImage ? (
            <img className="online-pix-qr" src={`data:image/png;base64,${feito.pix.encodedImage}`} alt="QR Code do Pix" width={220} height={220} />
          ) : null}
          <p className="online-pix-ajuda">Abra o app do seu banco, escolha pagar com Pix e escaneie o QR Code, ou use o Pix copia e cola:</p>
          <div className="online-pix-codigo">{feito.pix.payload}</div>
          <button type="button" className="online-btn" onClick={copiarPix}>
            {copiado ? "Código copiado" : "Copiar código Pix"}
          </button>
          <p className="online-pix-status">
            <span className="if-carrega" aria-hidden="true"><i /></span>
            Esperando o pagamento… assim que cair, a loja recebe o pedido na hora. Pode deixar esta tela aberta.
          </p>
          {whatsLoja && !totem && (
            <a className="whats-btn online-whats-pedido" href={linkWhats(whatsLoja, `Olá! Fiz o pedido #${feito.numero} pelo cardápio online (${form.cliente}) e vou pagar no Pix. `)} target="_blank" rel="noopener noreferrer">
              Falar com a loja
            </a>
          )}
          <button type="button" className="online-voltar" onClick={() => { setFeito(null); setPagoPix(false); setOfereceu(false); setEtapa("cardapio"); }}>
            Cancelar e voltar ao cardápio
          </button>
        </section>
      ) : etapa === "feito" && feito ? (
        <section className="online-feito">
          <div className="online-feito-icone">✅</div>
          <h2>{feito.pix ? `Pagamento confirmado! Pedido #${feito.numero}` : `Pedido #${feito.numero} recebido!`}</h2>
          <p>
            {feito.pix
              ? feito.modo === "entrega"
                ? "Pagamento recebido. A loja já está com o seu pedido e vai preparar para entregar."
                : "Pagamento recebido. A loja já está com o seu pedido. Quando estiver pronto, é só buscar no balcão."
              : feito.modo === "entrega"
                ? "A loja já está com o seu pedido e vai preparar para entregar."
                : "A loja já está com o seu pedido. Quando estiver pronto, é só buscar no balcão."}
          </p>
          <p className="online-feito-total">
            Total: <strong>R$ {moeda(feito.total)}</strong>
            {feito.taxaEntrega ? ` (com R$ ${moeda(feito.taxaEntrega)} de entrega)` : ""}
            <br />
            {feito.pix ? "Pago no Pix." : `Pagamento na ${feito.modo === "entrega" ? "entrega" : "retirada"}: ${feito.pagamento}`}
            {feito.troco ? ` · troco para R$ ${moeda(feito.troco)}` : ""}
          </p>
          {pedidoUrl(feito.pedidoId) && !totem && (
            <a className="online-btn online-acompanhar" href={pedidoUrl(feito.pedidoId)}>
              Acompanhar o pedido
            </a>
          )}
          {whatsLoja && !totem && (
            <a className="whats-btn online-whats-pedido" href={linkWhats(whatsLoja, `Olá! Fiz o pedido #${feito.numero} pelo cardápio online (${form.cliente}). `)} target="_blank" rel="noopener noreferrer">
              Falar com a loja sobre o pedido #{feito.numero}
            </a>
          )}
          {totem && <p className="online-totem-nome">Retire no balcão no nome de <strong>{feito.cliente || form.cliente}</strong>.</p>}
          <button type="button" className="online-btn" onClick={totem ? zerarTotem : () => { setFeito(null); setPagoPix(false); setOfereceu(false); setEtapa("cardapio"); }}>
            Fazer outro pedido{totem && voltaEm > 0 ? ` (${voltaEm}s)` : ""}
          </button>
        </section>
      ) : etapa === "dados" ? (
        <section className="online-dados">
          <button type="button" className="online-voltar" onClick={() => setEtapa("cardapio")}>← Voltar ao cardápio</button>
          <h2>Seu pedido</h2>
          <ul className="online-itens">
            {linhas.map((l) => (
              <li key={l.chave}>
                <span className="online-item-nome">
                  <span className="item-partes"><span className="item-nome">{partesDoItem(l).nome}</span>{partesDoItem(l).detalhes.map((d, k) => <span key={k} className="item-det">{d}</span>)}</span>
                  {l.montagem && produtoPorId(l.produtoId) && (
                    <button type="button" className="online-editar" onClick={() => editarLinha(l)}>
                      Editar
                    </button>
                  )}
                </span>
                <span className="online-qtd">
                  <button type="button" onClick={() => ajustar(l.chave, -1)} aria-label={`Tirar 1 ${l.nome}`}>−</button>
                  {l.quantidade}
                  <button type="button" onClick={() => ajustar(l.chave, 1)} aria-label={`Mais 1 ${l.nome}`}>+</button>
                </span>
                <strong>R$ {moeda(l.preco * l.quantidade)}</strong>
              </li>
            ))}
          </ul>

          {temRetirada && !totem && (
            <div className="online-opcoes" role="radiogroup" aria-label="Entrega ou retirada">
              {[["entrega", ehIfood ? "Entrega (calcular pelo endereço)" : ehKm ? "Entrega (calcular pela distância)" : `Entrega (R$ ${moeda(entrega.taxa)})`], ["retirada", "Retirar no balcão"]].map(([v, t]) => (
                <button type="button" key={v} className={modo === v ? "ativo" : ""} aria-pressed={modo === v} onClick={() => setForm({ ...form, modo: v, pagamento: v === "entrega" && form.pagamento === "Cartão" ? "" : form.pagamento })}>
                  {t}
                </button>
              ))}
            </div>
          )}

          <label className={erro.campo === "cliente" ? "erro" : ""}>
            Seu nome
            <input value={form.cliente} onChange={muda("cliente")} maxLength={60} autoComplete="name" />
          </label>
          <label className={erro.campo === "telefone" ? "erro" : ""}>
            WhatsApp com DDD
            <input value={form.telefone} onChange={muda("telefone")} inputMode="tel" maxLength={20} autoComplete="tel" placeholder="(81) 9 9999-9999" />
          </label>
          {modo === "entrega" && (
            <>
              {ehIfood ? (
                <div className={`online-ifood-end ${erro.campo === "endereco" ? "erro" : ""}`}>
                  <label>
                    CEP
                    <input value={form.cep} onChange={(e) => { muda("cep")(e); buscarCep(e.target.value); }} onBlur={(e) => buscarCep(e.target.value)} inputMode="numeric" maxLength={9} autoComplete="postal-code" placeholder="00000-000" />
                  </label>
                  {cepMsg && <p className="online-geo-msg">{cepMsg}</p>}
                  <label>
                    Rua
                    <input value={form.rua} onChange={muda("rua")} maxLength={120} autoComplete="address-line1" />
                  </label>
                  <div className="online-linha2">
                    <label>
                      Número
                      <input value={form.numero} onChange={muda("numero")} maxLength={12} placeholder="Ex.: 120 ou S/N" />
                    </label>
                    <label>
                      Complemento
                      <input value={form.complemento} onChange={muda("complemento")} maxLength={60} placeholder="Apto, bloco…" autoComplete="address-line2" />
                    </label>
                  </div>
                  <label>
                    Bairro
                    <input value={form.bairro} onChange={muda("bairro")} maxLength={80} />
                  </label>
                  <div className="online-linha2">
                    <label>
                      Cidade
                      <input value={form.cidade} onChange={muda("cidade")} maxLength={60} autoComplete="address-level2" />
                    </label>
                    <label className="online-uf">
                      UF
                      <input value={form.uf} onChange={(e) => setForm({ ...form, uf: e.target.value.toUpperCase().slice(0, 2) })} maxLength={2} autoComplete="address-level1" />
                    </label>
                  </div>
                </div>
              ) : (
                <label className={erro.campo === "endereco" ? "erro" : ""}>
                  Endereço (rua, número e bairro)
                  <input value={form.endereco} onChange={muda("endereco")} maxLength={160} autoComplete="street-address" />
                </label>
              )}
              <label>
                Ponto de referência (opcional)
                <input value={form.referencia} onChange={muda("referencia")} maxLength={120} />
              </label>
              {(ehKm || ehIfood) && (
                <div className="online-geo">
                  <button type="button" className={local ? "online-abrir" : "online-btn"} onClick={pegarMinhaLocal} disabled={pegandoLocal}>
                    {pegandoLocal ? "Pegando sua localização…" : local ? "Localização confirmada ✓ (tocar pra refazer)" : ehKm ? "Usar minha localização para calcular a entrega" : "Usar minha localização (para o entregador achar você)"}
                  </button>
                  {geoMsg && <p className="online-geo-msg">{geoMsg}</p>}
                  {ehIfood && local && cotando && <p className="online-geo-msg">Calculando a entrega…</p>}
                  {peloIfood && (
                    <p className="online-geo-ok">
                      Entrega pelo iFood · R$ {moeda(taxaEntrega)}
                      {cotIfood.minMin && cotIfood.maxMin ? ` · entregador em ${cotIfood.minMin}-${cotIfood.maxMin} min depois de pronto` : ""}. Pagamento só por Pix, aqui no cardápio.
                    </p>
                  )}
                  {ehIfood && local && !cotando && !peloIfood && !foraDeArea && (
                    <p className="online-geo-ok">Entrega feita pela própria loja · R$ {moeda(taxaEntrega)}</p>
                  )}
                  {!ehIfood && local && !foraDeArea && distancia !== null && (
                    <p className="online-geo-ok">Cerca de {moeda(distancia)} km · entrega R$ {moeda(taxaEntrega)}</p>
                  )}
                  {foraDeArea && (
                    <p className="online-erro">Você está a cerca de {moeda(distancia)} km — fora da área de entrega desta loja. {temRetirada ? "Você pode escolher retirar no balcão." : ""}</p>
                  )}
                  {precisaLocal && <p className="online-geo-msg">{ehKm ? "Precisamos da sua localização para calcular a taxa de entrega por distância." : "Precisamos da sua localização para o entregador do iFood chegar até você."}</p>}
                </div>
              )}
            </>
          )}
          <p className={`online-rotulo ${erro.campo === "pagamento" ? "erro" : ""}`}>{totem ? "Pagamento no Pix, aqui na tela" : peloIfood ? "Pagamento (Pix aqui no cardápio)" : `Pagamento na ${modo === "entrega" ? "entrega" : "retirada"}`}</p>
          <div className="online-opcoes">
            {/* Cartão só na retirada (com a maquininha de verdade do balcão): na entrega não tem como passar o cartão. */}
            {pagamentos.map((p) => (
              <button type="button" key={p} className={form.pagamento === p ? "ativo" : ""} aria-pressed={form.pagamento === p} onClick={() => { setForm({ ...form, pagamento: p }); if (erro.campo === "pagamento") setErro({ texto: "", campo: "" }); }}>
                {p}
              </button>
            ))}
          </div>
          {form.pagamento === "Dinheiro" && (
            <label>
              Troco para quanto? (opcional)
              <input value={form.troco} onChange={muda("troco")} inputMode="decimal" placeholder="Ex.: 50" maxLength={8} />
            </label>
          )}
          <label>
            Observação (opcional)
            <input value={form.obs} onChange={muda("obs")} maxLength={200} placeholder="Ex.: sem cebola, interfone 12" />
          </label>

          <div className="online-totais">
            <span>Itens</span>
            <span>R$ {moeda(subtotal)}</span>
            {modo === "entrega" && (
              <>
                <span>Entrega</span>
                <span>{precisaLocal || cotando ? "a calcular" : foraDeArea ? "fora de área" : `R$ ${moeda(taxaEntrega)}`}</span>
              </>
            )}
            {ehPix && pixInfo.taxa > 0 && !bloqueiaEnvio && (
              <>
                <span>Taxa do Pix</span>
                <span>R$ {moeda(pixInfo.taxa)}</span>
              </>
            )}
            <strong>Total</strong>
            <strong>{bloqueiaEnvio ? `R$ ${moeda(subtotal)} + entrega` : `R$ ${moeda(totalPagar)}`}</strong>
          </div>
          {erro.texto && <p className="online-erro">{erro.texto}</p>}
          <button type="button" className="online-btn" disabled={enviando || !linhas.length || bloqueiaEnvio} onClick={enviar}>
            {enviando ? (
              <><span className="girando" aria-hidden="true" />Enviando…</>
            ) : precisaLocal ? (
              "Compartilhe sua localização para continuar"
            ) : cotando ? (
              "Calculando a entrega…"
            ) : foraDeArea ? (
              "Fora da área de entrega"
            ) : (
              `Enviar pedido · R$ ${moeda(totalPagar)}`
            )}
          </button>
        </section>
      ) : (
        <>
          <CardapioCliente
            fotos={fotos}
            categorias={produtos}
            contagem={(item) => porProduto[item.id] || 0}
            onTocar={(item) => (aberta ? adicionar(item) : null)}
            emoji={emojiCategoria}
            indisponivel={esgotado}
            montar={montarLigado}
          />
          {aberta && <BarraSacola qtd={qtdItens} total={subtotal} onClick={() => setSacolaAberta(true)} />}
          {sacolaAberta && (
            <Folha
              titulo="Sua sacola"
              onFechar={() => setSacolaAberta(false)}
              rodape={
                <>
                  <div className="cl-total">
                    <span>{qtdItens} {qtdItens === 1 ? "item" : "itens"} (sem a entrega)</span>
                    <strong>R$ {moeda(subtotal)}</strong>
                  </div>
                  <button type="button" className="cl-btn" disabled={!linhas.length} onClick={() => { setSacolaAberta(false); verPedido(); }}>
                    Continuar: entrega e pagamento
                  </button>
                  <button type="button" className="cl-btn claro" onClick={() => setSacolaAberta(false)}>Continuar escolhendo</button>
                </>
              }
            >
              <ItensSacola
                linhas={linhas}
                onMais={(c) => ajustar(c, 1)}
                onMenos={(c) => ajustar(c, -1)}
                onEditar={(l) => { setSacolaAberta(false); editarLinha(l); }}
                fotos={fotos}
                nomeBase={(l) => produtoPorId(l.produtoId)?.nome}
                podeEditar={(l) => !!produtoPorId(l.produtoId)}
              />
            </Folha>
          )}
        </>
      )}
      {perguntar && (
        <PratoNoPedido
          produto={perguntar}
          linhas={linhasDoProduto(perguntar.id)}
          onEditar={editarLinha}
          onMaisUm={() => { setEditando(null); setMontando(perguntar); setPerguntar(null); }}
          onFechar={() => setPerguntar(null)}
        />
      )}

      {querMais && (
        <QuerMais
          sugestoes={querMais}
          fotos={fotos}
          contagem={(i) => porProduto[i.id] || 0}
          onAdicionar={adicionar}
          total={subtotal}
          textoContinuar="Ver meu pedido"
          onContinuar={() => { setQuerMais(null); setOfereceu(true); setEtapa("dados"); }}
          onFechar={() => setQuerMais(null)}
        />
      )}
      {montando && (
        <MontarPrato
          key={editando || "novo"}
          produto={montando}
          semSabor={porSabor && estoqueLigado && !venderZerado ? (grupo, op) => saborEsgotado(estoque, montando.id, op) : null}
          foto={fotos[montando.id] || null}
          fotos={fotos}
          claro
          bebidas={editando ? [] : sugestoesBebida(produtos)}
          inicial={editando ? carrinho[editando]?.montagem : null}
          textoBotao={editando ? "Salvar alteração" : "Adicionar"}
          onAdicionar={adicionarMontado}
          onFechar={() => { setMontando(null); setEditando(null); }}
        />
      )}
    </div>
  );
}
