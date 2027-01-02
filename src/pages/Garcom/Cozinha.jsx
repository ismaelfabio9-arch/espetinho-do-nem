// Tela de Cozinha: o tablet (ou computador) que fica na parede da cozinha, para a loja que não tem
// impressora lá dentro. Mostra só o que está para fazer, em cartão grande, sem preço e sem nada de
// dinheiro: se alguém tocar errado, nada de ruim acontece.
//
// Regras que vieram da conversa com a loja, e por quê:
// - Um cartão por mesa, igual à comanda de papel que a cozinha já conhece (a mesma conta da tela de
//   Pedidos: utils/pedidosAgrupados).
// - Mais velho primeiro, sempre na mesma ordem. Nada de ordenar por outra coisa.
// - Não rola a tela: mão suja não rola. Os que não couberem ficam contados em "+N esperando".
// - A cor diz o que o relógio diria: branco, amarelo passando do tempo, vermelho atrasado.
// - Observação ("sem feijão") em caixa amarela, porque é onde a cozinha erra e o prato volta.
// - Um toque só: entrar na tela já conta como "Em preparo", e o único toque é o PRONTO.
// - Bebida não aparece. A cozinha não faz cerveja, e num cardápio com 6 categorias de bebida a tela
//   viraria lixo na primeira noite. O dono ajusta a lista em "Ajustes" nesta própria tela.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { addDoc, arrayRemove, arrayUnion, collection, doc, onSnapshot, serverTimestamp, setDoc, updateDoc } from "../../firestore";
import { db } from "../../firebase";
import { L } from "../../loja";
import { agruparMesas } from "../../utils/pedidosAgrupados";
import CategoriasCozinha from "../../components/CategoriasCozinha";
import { salvarCategoriasDaTela, useCategoriasDaTela } from "../../utils/telaCozinha";
import { atualizarCategoriasDoAviso } from "../../push";
import { ehCategoriaDeBebida, partesDoItem } from "../../utils/montagem";
import { registrar } from "../../utils/registro";
import { comPrazo, textoDoErroPronto } from "../../utils/erroPronto";
import { chaveDoItem } from "../../utils/itensMesa";
import { useRecurso } from "../../recursos";
import { mesasApi } from "../../tenant";
import { liberarSomNoPrimeiroToque, ligarSons, meuAparelho, sonsLigados, tocarSom } from "../../utils/sons";
import { ligarModoCozinha, useModoCozinha } from "../../utils/modoCozinha";
import { useLiberado, useSenhaDona } from "../../utils/senhaDona";
import { TelaSenha } from "../../components/SenhaDona";
import { escondidosDaCozinha, itensDaPraca, naFila, textoEscondidos } from "../../utils/cozinhaFila";
import "../../styles/Garcom/Cozinha.css";

/** Passando disso o cartão fica amarelo; do segundo, vermelho. */
const MIN_ATENCAO = 10;
const MIN_ATRASO = 15;
/** Cabem na tela sem rolar, em cartão grande o bastante para ler de longe. O resto espera. */
const CABEM = 6;
/** Tempo para desfazer um PRONTO tocado sem querer. */
const DESFAZER_MS = 10000;

const minutosDe = (iso, agora) => Math.max(0, Math.floor((agora - (Date.parse(iso || "") || agora)) / 60000));
const nivelDe = (min) => (min >= MIN_ATRASO ? "atraso" : min >= MIN_ATENCAO ? "atencao" : "ok");

/** Nome do cartão: "Mesa 7", "Balcão · Hellen", "Entrega #12". Sem valor nenhum. */
function tituloDoPedido(p, nomesMesas) {
  if (p.tipo === "mesa") {
    const cliente = nomesMesas[String(p.mesa)];
    return `Mesa ${p.mesa}${cliente ? ` · ${cliente}` : ""}`;
  }
  if (p.tipo === "entrega") return `${p.modo === "retirada" ? "Retirada" : "Entrega"}${p.numero ? ` #${p.numero}` : ""}${p.cliente ? ` · ${p.cliente}` : ""}`;
  if (p.titulo) return p.titulo;
  return `Balcão${p.cliente ? ` · ${p.cliente}` : ""}`;
}

/** Quem lançou, para a cozinha saber a quem entregar.
 *
 *  Pedido do QR da mesa e do cardápio online não tem garçom: ninguém vai aparecer para explicar, e
 *  no online tem cliente esperando em casa. Dizer de onde veio vale mais que deixar a linha vazia. */
function quemLancou(p) {
  const nomes = p.porNomes?.length ? p.porNomes : p.porNome ? [String(p.porNome)] : [];
  if (nomes.length) return nomes.join(" · ");
  if (p.origem === "qrcode") return "Pelo QR da mesa";
  if (p.origem === "online") return "Pelo cardápio online";
  return "";
}

/** A observação do item ("Obs.: sem feijão", "sem cebola") sai da lista de detalhes para a faixa amarela. */
function separarObservacao(detalhes) {
  const aviso = [];
  const resto = [];
  for (const d of detalhes || []) {
    if (/^obs\.?:/i.test(d) || /^sem\s/i.test(d)) aviso.push(d.replace(/^obs\.?:\s*/i, ""));
    else resto.push(d);
  }
  return { aviso, resto };
}

function Cozinha() {
  const navegar = useNavigate();
  // Modo Cozinha: este tablet só abre esta tela. Para sair dele, ou mexer no que a cozinha faz,
  // pede a senha da dona — a mesma das telas de dinheiro. Loja que nunca criou senha não é
  // barrada (seria trancar o dono para fora do próprio sistema); a tela de Configurações avisa isso.
  const trancado = useModoCozinha();
  const cfgSenha = useSenhaDona();
  const liberado = useLiberado();
  const precisaSenha = trancado && !!cfgSenha?.dona && !liberado;
  /** Ação esperando a senha: "ajustes" ou "sair". */
  const [pedindo, setPedindo] = useState(null);
  const [pedidos, setPedidos] = useState([]);
  const [nomesMesas, setNomesMesas] = useState({});
  /** id do produto -> categoria. O item salvo no pedido não guarda a categoria, só o id do produto. */
  const [categoriaDoProduto, setCategoriaDoProduto] = useState({});
  const [categorias, setCategorias] = useState([]);
  /** Categorias que a cozinha faz. null = ainda não escolheram: vale o padrão (tudo menos bebida). */
  const [escolhidas, setEscolhidas] = useState(null);
  const [agora, setAgora] = useState(Date.now());
  const [online, setOnline] = useState(typeof navigator === "undefined" || navigator.onLine !== false);
  const [som, setSom] = useState(sonsLigados());
  const [ajustes, setAjustes] = useState(false);
  /** Praça desta tela: cozinheiro da comida e cara do bar cada um na sua. null = padrão da loja. */
  const daTela = useCategoriasDaTela();
  const [praca, setPraca] = useState(false);
  // Avisar prato a prato: pedido de uma loja só (Central da Loja no Admin). Sem a chave, o cartão
  // continua sendo um bloco só, com o PRONTO no fim.
  const pratoAPrato = useRecurso("prato-a-prato");
  const [verProntos, setVerProntos] = useState(false);
  const [menu, setMenu] = useState(false);
  /** Cartões marcados agora, ainda dentro do tempo de desfazer: { [id]: { titulo, ids, volta } } */
  const [desfazer, setDesfazer] = useState(null);
  const [erroPronto, setErroPronto] = useState("");
  const vistos = useRef(null);
  /* A assinatura do Firestore só responde depois da primeira pintura. Sem esta marca, o efeito do
     som rodava uma vez com a fila ainda VAZIA e gastava ali a proteção de "primeira carga"; quando
     os pedidos chegavam, um instante depois, todos contavam como novos e a tela apitava toda vez
     que era aberta. Tem de ser ESTADO, não referência: mudando junto com os pedidos, o efeito só
     roda quando a fila já é a de verdade. */
  const [carregou, setCarregou] = useState(false);

  // Relógio do "há X min".
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), 20000);
    return () => clearInterval(t);
  }, []);

  // A tela do tablet não pode apagar no meio do serviço, senão a cozinha acha que o sistema quebrou.
  useEffect(() => {
    let trava = null;
    let vivo = true;
    const pegar = () => {
      if (!navigator.wakeLock?.request) return;
      navigator.wakeLock
        .request("screen")
        .then((t) => {
          if (!vivo) return t.release().catch(() => {});
          trava = t;
        })
        .catch(() => {});
    };
    const devolta = () => document.visibilityState === "visible" && !trava && pegar();
    pegar();
    document.addEventListener("visibilitychange", devolta);
    return () => {
      vivo = false;
      document.removeEventListener("visibilitychange", devolta);
      trava?.release?.().catch(() => {});
    };
  }, []);

  // Internet caindo é normal em cozinha. Tem que aparecer, senão os pedidos entram calados.
  useEffect(() => {
    const sobe = () => setOnline(true);
    const cai = () => setOnline(false);
    window.addEventListener("online", sobe);
    window.addEventListener("offline", cai);
    return () => {
      window.removeEventListener("online", sobe);
      window.removeEventListener("offline", cai);
    };
  }, []);

  useEffect(() => {
    liberarSomNoPrimeiroToque();
    const sairPedidos = onSnapshot(
      collection(db, ...L(), "pedidos"),
      (snap) => {
        setPedidos(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        setCarregou(true);
      },
      () => {}
    );
    const sairMesas = onSnapshot(
      collection(db, ...L(), "mesas"),
      (snap) => {
        const nomes = {};
        snap.docs.forEach((d) => (nomes[d.id] = d.data().cliente || ""));
        setNomesMesas(nomes);
      },
      () => {}
    );
    const sairProdutos = onSnapshot(
      collection(db, ...L(), "produtos"),
      (snap) => {
        const porId = {};
        const nomes = new Set();
        snap.docs.forEach((d) => {
          const cat = String(d.data().categoria || "");
          porId[d.id] = cat;
          if (cat) nomes.add(cat);
        });
        setCategoriaDoProduto(porId);
        setCategorias([...nomes].sort((a, b) => a.localeCompare(b, "pt-BR")));
      },
      () => {}
    );
    const sairConfig = onSnapshot(
      doc(db, ...L(), "configuracoes", "cozinha"),
      (s) => setEscolhidas(Array.isArray(s.data()?.categorias) ? s.data().categorias : null),
      () => setEscolhidas(null)
    );
    return () => {
      sairPedidos();
      sairMesas();
      sairProdutos();
      sairConfig();
    };
  }, []);

  /** A LOJA manda esta categoria para a cozinha? Sem lista escolhida, tudo menos bebida. */
  const vaiParaCozinha = useCallback(
    (categoria) => (escolhidas ? escolhidas.includes(categoria) : !ehCategoriaDeBebida(categoria)),
    [escolhidas]
  );

  /** ESTA tela mostra esta categoria? A praça do aparelho manda; sem praça, vale o padrão da loja. */
  const apareceAqui = useCallback(
    (categoria) => (daTela ? daTela.includes(categoria) : vaiParaCozinha(categoria)),
    [daTela, vaiParaCozinha]
  );

  /** Cartões para fazer: só o que ainda não ficou pronto, só com os itens que são da cozinha.
   *
   *  Os lançamentos de "ajuste" TÊM de entrar aqui. Quando o garçom tira um item da comanda, a
   *  mesa não é reescrita: entra um ajuste com a quantidade negativa. Deixar o ajuste de fora era
   *  somar só o que entrou e nunca o que saiu, e o prato cancelado continuava na tela da cozinha.
   *  Quem faz a conta líquida é liquidar(), dentro de agruparMesas: o que zera some sozinho. */
  /* O que a cozinha já marcou como pronto, do mais recente para o mais antigo. Serve para conferir
     ("já saiu o da 12?") e para devolver à fila o que foi marcado sem querer — o desfazer da faixa
     verde dura poucos segundos e some. Não custa leitura nova: estes pedidos já estão na assinatura.
     Pedido entregue ou de mesa encerrada sai da coleção, então a lista é naturalmente do dia. */
  const prontos = useMemo(() => {
    return pedidos
      .filter((p) => String(p.status || "") === "Pronto")
      .map((p) => {
        const itens = (p.itens || []).filter((i) => {
          const cat = categoriaDoProduto[i.id ?? i.produtoId];
          return cat === undefined ? true : apareceAqui(cat);
        });
        return itens.length ? { ...p, itens } : null;
      })
      .filter(Boolean)
      .sort((a, b) => (Date.parse(b.salvoEm || "") || 0) - (Date.parse(a.salvoEm || "") || 0))
      .slice(0, 40);
  }, [pedidos, categoriaDoProduto, apareceAqui]);

  async function voltarParaFila(p) {
    try {
      await comPrazo(updateDoc(doc(db, ...L(), "pedidos", p.id), { status: "aberto" }));
    } catch (e) {
      setErroPronto(textoDoErroPronto(e, tituloDoPedido(p, nomesMesas)));
      return;
    }
    registrar({ area: "pedidos", acao: "Cozinha devolveu para a fila", texto: tituloDoPedido(p, nomesMesas), depois: "aberto" });
  }

  const categoriaDeItem = useCallback((i) => categoriaDoProduto[i?.id ?? i?.produtoId], [categoriaDoProduto]);
  const fila = useMemo(() => {
    const emAberto = pedidos.filter(naFila);
    return agruparMesas(emAberto)
      .map((p) => {
        const itens = itensDaPraca(p, categoriaDeItem, apareceAqui);
        // O que a cozinha já marcou prato a prato. O cartão junta vários lançamentos da mesma mesa,
        // então a lista é a soma do que está gravado em cada um deles.
        const saiu = new Set((p.ids || [p.id]).flatMap((id) => pedidos.find((x) => x.id === id)?.itensProntos || []));
        return itens.length ? { ...p, itens, saiu } : null;
      })
      .filter(Boolean)
      .sort((a, b) => (Date.parse(a.salvoEm || "") || 0) - (Date.parse(b.salvoEm || "") || 0));
  }, [pedidos, categoriaDeItem, apareceAqui]);

  // A tela some com o cartão inteiro quando nenhum item é da praça deste aparelho, e fica igual a
  // um dia parado. A cozinha precisa saber que tem pedido que ela não está vendo.
  const escondidos = useMemo(
    () => escondidosDaCozinha(pedidos, categoriaDeItem, apareceAqui),
    [pedidos, categoriaDeItem, apareceAqui]
  );
  const avisoEscondidos = textoEscondidos(escondidos);

  // Trocar a praça muda a fila inteira de uma vez. Sem isto, os cartões que passaram a aparecer
  // contariam como "pedido novo" e a tela apitaria à toa logo depois do ajuste.
  useEffect(() => {
    vistos.current = null;
  }, [daTela]);

  // Som quando entra pedido novo. Na primeira carga não toca (senão apita tudo ao abrir a tela), e
  // vários juntos tocam uma vez só.
  useEffect(() => {
    // Antes da primeira resposta do banco não há com o que comparar: nem guarda a lista ainda.
    if (!carregou) return;
    const agoraIds = new Set(fila.map((p) => p.id));
    if (vistos.current === null) {
      vistos.current = agoraIds;
      return;
    }
    const novos = [...agoraIds].filter((id) => !vistos.current.has(id));
    vistos.current = agoraIds;
    if (novos.length && sonsLigados()) tocarSom("mesa");
  }, [fila, carregou]);

  const mostrados = fila.slice(0, CABEM);
  const esperando = Math.max(0, fila.length - CABEM);

  /**
   * Avisa que o prato saiu. Vai só para o aparelho de quem lançou: na loja cada um cuida das mesas
   * que atendeu, então o garçom da Mesa 3 não quer apito da Mesa 10.
   * Sem ninguém guardado (pedido feito pelo cliente no QR, ou lançado antes desta versão), avisa a
   * equipe toda — melhor um apito a mais do que o prato esfriando no balcão.
   */
  function avisarQuemLancou(p, mensagem = "") {
    const texto = mensagem || `${tituloDoPedido(p, nomesMesas)}: o prato está pronto`;
    const paras = p.pors?.length ? p.pors : p.por ? [p.por] : [];
    addDoc(collection(db, ...L(), "notificacoes"), {
      tipo: "pronto",
      som: "garcom",
      paras,
      mesa: p.tipo === "mesa" ? Number(p.mesa) : null,
      mensagem: texto,
      de: meuAparelho(),
      lida: false,
      horario: new Date().toISOString(),
      criadoEm: serverTimestamp(),
    }).catch(() => {});
    // O de cima só toca em quem está com o sistema aberto. Este acende a tela do garçom que
    // lançou, mesmo com o celular bloqueado: ele também não fica com o aparelho na mão.
    // Só para ele, não para a loja inteira. Falhar aqui não desfaz o "pronto".
    if (paras.length) {
      mesasApi("aviso-garcom", {
        titulo: "Prato pronto",
        texto: mensagem || `${tituloDoPedido(p, nomesMesas)}: pode levar`,
        paras,
      }).catch(() => {});
    }
  }

  /**
   * Prato a prato: a mesa pede três coisas e uma sai antes. Marcar o prato avisa o garçom na hora,
   * em vez de deixar o que já saiu esfriando no balcão esperando o resto do pedido.
   *
   * O cartão junta vários lançamentos da mesma mesa e os itens iguais viram uma linha só, então o
   * que identifica a linha é a chave do item (nome, cliente e preço), gravada em cada lançamento do
   * cartão. Tocar de novo desmarca, para o toque sem querer não virar apito falso.
   */
  async function marcarItem(p, item) {
    const chave = chaveDoItem(item);
    const jaSaiu = p.saiu?.has(chave);
    const ids = p.ids?.length ? p.ids : [p.id];
    setErroPronto("");
    try {
      await comPrazo(
        Promise.all(ids.map((id) => updateDoc(doc(db, ...L(), "pedidos", id), { itensProntos: jaSaiu ? arrayRemove(chave) : arrayUnion(chave) })))
      );
    } catch (e) {
      setErroPronto(textoDoErroPronto(e, tituloDoPedido(p, nomesMesas)));
      return;
    }
    if (jaSaiu) return;
    const { nome } = partesDoItem(item);
    const faltam = p.itens.filter((i) => chaveDoItem(i) !== chave && !p.saiu?.has(chaveDoItem(i))).length;
    avisarQuemLancou(
      p,
      `${tituloDoPedido(p, nomesMesas)}: ${Number(item.qtd || 0)}x ${nome} pronto${faltam ? ` · faltam ${faltam}` : " · era o último"}`
    );
  }

  async function marcarPronto(p) {
    const ids = p.ids?.length ? p.ids : [p.id];
    const volta = {};
    for (const id of ids) volta[id] = pedidos.find((x) => x.id === id)?.status || "aberto";
    const titulo = tituloDoPedido(p, nomesMesas);
    setErroPronto("");
    // O Firestore tira o cartão da tela na hora, pelo cache, e devolve o prato à fila se o servidor
    // recusar. Engolir o erro aqui fazia parecer que a tela voltava sozinha: a cozinheira marcava,
    // o prato sumia e reaparecia depois sem explicação nenhuma.
    try {
      await comPrazo(Promise.all(ids.map((id) => updateDoc(doc(db, ...L(), "pedidos", id), { status: "Pronto" }))));
    } catch (e) {
      setErroPronto(textoDoErroPronto(e, titulo));
      return;
    }
    registrar({ area: "pedidos", acao: "Cozinha marcou pronto", texto: titulo, depois: "Pronto" });
    // Pedido de casa: avisa o cliente no WhatsApp, como a tela de Pedidos já fazia. Sem isto, o
    // pedido marcado aqui na cozinha ficava pronto sem ninguém avisar quem está esperando.
    const lojaId = L()[1];
    if (lojaId)
      for (const id of ids)
        if (pedidos.find((x) => x.id === id)?.tipo === "entrega") mesasApi("aviso-pedido", { loja: lojaId, pedidoId: id }, false).catch(() => {});
    avisarQuemLancou(p);
    setDesfazer({ titulo, volta });
  }

  async function desfazerPronto() {
    const alvo = desfazer;
    setDesfazer(null);
    if (!alvo) return;
    try {
      await comPrazo(Promise.all(Object.entries(alvo.volta).map(([id, status]) => updateDoc(doc(db, ...L(), "pedidos", id), { status }))));
    } catch (e) {
      setErroPronto(textoDoErroPronto(e, alvo.titulo));
      return;
    }
    registrar({ area: "pedidos", acao: "Cozinha desfez o pronto", texto: alvo.titulo });
  }

  useEffect(() => {
    if (!desfazer) return;
    const t = setTimeout(() => setDesfazer(null), DESFAZER_MS);
    return () => clearTimeout(t);
  }, [desfazer]);

  const fazer = useCallback(
    (acao) => {
      if (acao === "ajustes") setAjustes(true);
      if (acao === "sair") {
        ligarModoCozinha(false);
        navegar("/");
      }
    },
    [navegar]
  );
  const pedir = (acao) => (precisaSenha ? setPedindo(acao) : fazer(acao));
  // Digitou a senha certa: faz o que estava esperando.
  useEffect(() => {
    if (pedindo && liberado) {
      fazer(pedindo);
      setPedindo(null);
    }
  }, [pedindo, liberado, fazer]);

  async function salvarCategorias(lista) {
    const antes = escolhidas;
    setEscolhidas(lista);
    try {
      await setDoc(doc(db, ...L(), "configuracoes", "cozinha"), { categorias: lista, em: new Date().toISOString() }, { merge: true });
    } catch (e) {
      // Volta ao que era e deixa o erro subir: quem mostra o motivo é CategoriasCozinha.
      setEscolhidas(antes);
      throw e;
    }
  }

  return (
    <div className="cozinha">
      <header className="cozinha-barra">
        <span className="cozinha-marca">COZINHA</span>
        {!online && <span className="cozinha-sem-net">SEM INTERNET — pedido novo pode demorar a aparecer</span>}
        <span className="cozinha-fila">
          <strong>{fila.length}</strong> na fila
        </span>
        <button
          type="button"
          className="cozinha-btn-barra"
          onClick={() => {
            ligarSons(!som);
            setSom(!som);
          }}
          aria-label={som ? "Desligar o som dos avisos" : "Ligar o som dos avisos"}
        >
          {som ? "Som" : "Mudo"}<span className="cozinha-so-grande">{som ? " ligado" : " desligado"}</span>
        </button>
        {/* Sem senha de propósito: escolher a praça muda só o que ESTA tela mostra. Não mexe em
            dado da loja nem em dinheiro, e o cozinheiro precisa poder acertar a tela dele sozinho. */}
        <button type="button" className="cozinha-btn-barra" onClick={() => setVerProntos(true)}>
          Já saiu{prontos.length ? ` (${prontos.length})` : ""}
        </button>

        <span className="cozinha-barra-grupo">
        <button type="button" className="cozinha-btn-barra" onClick={() => setPraca(true)}>
          Tela
        </button>
        <button type="button" className="cozinha-btn-barra" onClick={() => pedir("ajustes")}>
          Ajustes
        </button>
        {trancado ? (
          <button type="button" className="cozinha-btn-barra" onClick={() => pedir("sair")}>
            Sair<span className="cozinha-so-grande"> do modo cozinha</span>
          </button>
        ) : (
          <Link to="/" className="cozinha-btn-barra">
            Sair
          </Link>
        )}
        </span>
        <button type="button" className="cozinha-btn-barra cozinha-mais" onClick={() => setMenu(true)}>
          Mais
        </button>
      </header>

      {avisoEscondidos ? <div className="cozinha-escondidos">{avisoEscondidos}</div> : null}

      {fila.length === 0 ? (
        <div className="cozinha-vazio">
          <div className="cozinha-vazio-caixa">
            <strong>{avisoEscondidos ? "Nada para fazer nesta praça" : "Tudo em dia"}</strong>
            <span>
              {avisoEscondidos
                ? "Tem pedido no sistema, mas nenhum item dele é desta praça."
                : "Os pedidos aparecem aqui sozinhos assim que forem lançados."}
            </span>
          </div>
        </div>
      ) : (
        <div className="cozinha-grade">
          {mostrados.map((p) => {
            const min = minutosDe(p.salvoEm, agora);
            return (
              <article key={p.id} className={`cozinha-cartao cozinha-${nivelDe(min)}`}>
                <div className="cozinha-topo">
                  <span className="cozinha-mesa">{tituloDoPedido(p, nomesMesas)}</span>
                  <span className="cozinha-tempo">{min === 0 ? "agora" : `${min} min`}</span>
                </div>
                {/* De quem é a mesa: a cozinha vê na hora quem chamar quando o prato sai. */}
                {quemLancou(p) && <span className="cozinha-quem">{quemLancou(p)}</span>}
                <div className="cozinha-itens">
                  {p.itens.map((i, n) => {
                    const { nome, detalhes } = partesDoItem(i);
                    const { aviso, resto } = separarObservacao(detalhes);
                    const saiu = pratoAPrato && p.saiu?.has(chaveDoItem(i));
                    if (!pratoAPrato)
                      return (
                        <div key={n} className="cozinha-item">
                          <span className="cozinha-item-nome">
                            {Number(i.qtd || 0)}x {nome}
                            {i.acrescentado > 0 && <span className="cozinha-novo">ITEM NOVO</span>}
                          </span>
                          {resto.length > 0 && <span className="cozinha-item-det">{resto.join(" · ")}</span>}
                          {aviso.length > 0 && <span className="cozinha-obs">{aviso.join(" · ")}</span>}
                        </div>
                      );
                    return (
                      <button
                        key={n}
                        type="button"
                        className={`cozinha-item${saiu ? " saiu" : ""}`}
                        onClick={() => marcarItem(p, i)}
                        aria-pressed={!!saiu}
                        title={saiu ? "Tocar de novo para voltar à fila" : "Avisar que este prato saiu"}
                      >
                        <span className="cozinha-item-nome">
                          {Number(i.qtd || 0)}x {nome}
                          {i.acrescentado > 0 && <span className="cozinha-novo">ITEM NOVO</span>}
                          {saiu && <span className="cozinha-item-saiu">saiu</span>}
                        </span>
                        {resto.length > 0 && <span className="cozinha-item-det">{resto.join(" · ")}</span>}
                        {aviso.length > 0 && <span className="cozinha-obs">{aviso.join(" · ")}</span>}
                      </button>
                    );
                  })}
                </div>
                <button type="button" className="cozinha-pronto" onClick={() => marcarPronto(p)}>
                  PRONTO
                </button>
              </article>
            );
          })}
          {esperando > 0 && (
            <div className="cozinha-esperando">
              <strong>+{esperando}</strong>
              <span>
                esperando
                <br />
                entram quando sair um pronto
              </span>
            </div>
          )}
        </div>
      )}

      {erroPronto && (
        <div className="cozinha-erro" role="alert">
          <span>{erroPronto}</span>
          <button type="button" onClick={() => setErroPronto("")}>Fechar</button>
        </div>
      )}

      {desfazer && (
        <div className="cozinha-desfazer" role="status">
          <span>{desfazer.titulo} saiu da fila.</span>
          <button type="button" onClick={desfazerPronto}>
            Desfazer
          </button>
        </div>
      )}

      {pedindo && <TelaSenha cfg={cfgSenha} titulo="Senha da dona" emJanela onCancelar={() => setPedindo(null)} />}

      {menu && (
        <div className="cozinha-janela" role="dialog" aria-label="Mais">
          <div className="cozinha-janela-caixa">
            <h2>Mais</h2>
            <div className="cozinha-menu">
              <button type="button" onClick={() => { setMenu(false); setPraca(true); }}>O que esta tela mostra</button>
              <button type="button" onClick={() => { setMenu(false); pedir("ajustes"); }}>Ajustes</button>
              {trancado ? (
                <button type="button" onClick={() => { setMenu(false); pedir("sair"); }}>Sair do modo cozinha</button>
              ) : (
                <Link to="/" onClick={() => setMenu(false)}>Sair</Link>
              )}
            </div>
            <button type="button" className="cozinha-btn-janela" onClick={() => setMenu(false)}>Fechar</button>
          </div>
        </div>
      )}
      {verProntos && (
        <div className="cozinha-janela" role="dialog" aria-label="O que já saiu">
          <div className="cozinha-janela-caixa">
            <h2>O que já saiu</h2>
            <p>Do mais recente para o mais antigo. Marcou sem querer? Toque em "Voltar para a fila".</p>
            {prontos.length === 0 ? (
              <p>Ainda não saiu nada.</p>
            ) : (
              <ul className="cozinha-saiu">
                {prontos.map((x) => (
                  <li key={x.id}>
                    <div className="cozinha-saiu-texto">
                      <strong>{tituloDoPedido(x, nomesMesas)}</strong>
                      <span>{x.itens.map((i) => `${i.qtd}x ${i.nome}`).join(" · ")}</span>
                    </div>
                    <button type="button" onClick={() => voltarParaFila(x)}>
                      Voltar para a fila
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <button type="button" className="cozinha-btn-janela" onClick={() => setVerProntos(false)}>
              Fechar
            </button>
          </div>
        </div>
      )}
      {praca && (
        <div className="cozinha-janela" role="dialog" aria-label="O que esta tela mostra">
          <div className="cozinha-janela-caixa">
            <h2>O que esta tela mostra</h2>
            <p>
              Para separar as praças: o cozinheiro da comida marca os pratos, o do bar marca as bebidas. Vale só neste aparelho
              e não atrapalha as outras telas.
            </p>
            <div className="cozinha-lista">
              {categorias.map((c) => (
                <label key={c}>
                  <input
                    type="checkbox"
                    checked={apareceAqui(c)}
                    onChange={(e) => {
                      salvarCategoriasDaTela(
                        e.target.checked
                          ? [...categorias.filter((x) => x !== c && apareceAqui(x)), c]
                          : categorias.filter((x) => x !== c && apareceAqui(x))
                      );
                      // O servidor precisa saber: senão continua avisando pela lista velha.
                      atualizarCategoriasDoAviso();
                    }}
                  />
                  {c}
                </label>
              ))}
              {categorias.length === 0 && <p className="cozinha-aviso">Nenhuma categoria cadastrada ainda.</p>}
            </div>
            {daTela?.length === 0 && categorias.length > 0 && (
              <p className="cozinha-aviso">Nada marcado: esta tela vai ficar vazia.</p>
            )}
            {daTela && (
              <button type="button" className="cozinha-fechar" onClick={() => salvarCategoriasDaTela(null)}>
                Voltar ao que a loja manda para a cozinha
              </button>
            )}
            <button type="button" className="cozinha-fechar" onClick={() => setPraca(false)}>
              Fechar
            </button>
          </div>
        </div>
      )}

      {ajustes && (
        <div className="cozinha-janela" role="dialog" aria-label="Ajustes da Tela de Cozinha">
          <div className="cozinha-janela-caixa">
            <h2>O que a cozinha faz</h2>
            <p>Marque as categorias que aparecem nesta tela. Bebida costuma ficar de fora.</p>
            <CategoriasCozinha categorias={categorias} escolhidas={escolhidas} vaiParaCozinha={vaiParaCozinha} aoSalvar={salvarCategorias} />
            <button type="button" className="cozinha-fechar" onClick={() => setAjustes(false)}>
              Fechar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default Cozinha;
