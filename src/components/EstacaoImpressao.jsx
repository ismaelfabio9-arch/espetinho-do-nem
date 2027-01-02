import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { collection, doc, onSnapshot, query, runTransaction, serverTimestamp, setDoc, where } from "../firestore";
import { db } from "../firebase";
import { L } from "../loja";
import { useConfigImpressora } from "../hooks/useConfigImpressora";
import {
  configurarImpressaoRemota,
  cupomEmCanvas,
  imprimirAqui,
  papelEsteAparelho,
  registrarSinalPc,
} from "../utils/print";
import { btConectada, btImprimirCanvas, btNomeSalvo } from "../utils/impressoraBt";
import { SEM_IMPRESSORA, larguraDesteComputador, ponteImprimirCanvas } from "../utils/ponteLocal";

// Comanda mandada pelo celular que ficou esperando mais que isso (computador fechado) não sai mais.
const VALIDADE_MS = 30 * 60 * 1000;
// Diferença entre o relógio deste computador e o do servidor. A validade da comanda é contada pela hora
// do servidor: com o relógio do computador adiantado, a comanda do celular parecia velha e era descartada.
let diferencaRelogio = null;

/**
 * Fica ligado em todas as telas da equipe.
 * - Em todo aparelho: avisa o módulo de impressão se a loja imprime pelo computador e
 *   quando o computador deu sinal pela última vez.
 * - No computador da impressora: recebe as comandas dos celulares e imprime na hora,
 *   uma de cada vez, e dá sinal de vida a cada minuto.
 */
export default function EstacaoImpressao() {
  const noPainel = useLocation().pathname === "/";
  const config = useConfigImpressora();
  const ligadoNaLoja = Boolean(config.habilitada && config.imprimirNoPc);
  // O que este aparelho imprime da fila: "tudo", "cozinha" (comandas), "salao" (contas) ou null.
  const [papel, setPapel] = useState(papelEsteAparelho());

  useEffect(() => {
    const atualizar = () => setPapel(papelEsteAparelho());
    window.addEventListener("estacao-impressao", atualizar);
    return () => window.removeEventListener("estacao-impressao", atualizar);
  }, []);

  useEffect(() => {
    configurarImpressaoRemota(ligadoNaLoja);
  }, [ligadoNaLoja]);

  // Sinal de vida dos aparelhos que imprimem (todo aparelho lê, para avisar se estão fechados).
  useEffect(() => {
    if (!ligadoNaLoja) return undefined;
    return onSnapshot(
      collection(db, ...L(), "estacaoImpressao"),
      (snap) => snap.docs.forEach((d) => registrarSinalPc(d.id, d.data().vistoMs)),
      () => {}
    );
  }, [ligadoNaLoja]);

  const imprimeAqui = ligadoNaLoja && papel !== null;

  // Não deixa a tela apagar sozinha por inatividade neste celular enquanto ele for a estação de
  // impressão (com a tela apagada o Android pausa o Bluetooth e os pedidos param de sair). Não
  // segura a tela se a pessoa apertar o botão de ligar/desligar ou trocar de aplicativo — isso o
  // navegador não deixa controlar, é restrição do próprio Android para economizar bateria.
  useEffect(() => {
    if (!imprimeAqui || !("wakeLock" in navigator)) return undefined;
    let travaTela = null;
    let cancelado = false;
    async function pedirTrava() {
      try {
        travaTela = await navigator.wakeLock.request("screen");
        travaTela.addEventListener("release", () => {
          travaTela = null;
        });
      } catch {
        /* navegador recusou (ex.: bateria fraca): segue sem travar a tela */
      }
    }
    function aoVoltarVisivel() {
      if (!cancelado && document.visibilityState === "visible" && !travaTela) pedirTrava();
    }
    pedirTrava();
    document.addEventListener("visibilitychange", aoVoltarVisivel);
    return () => {
      cancelado = true;
      document.removeEventListener("visibilitychange", aoVoltarVisivel);
      try {
        travaTela?.release();
      } catch {
        /* já tinha liberado sozinha */
      }
    };
  }, [imprimeAqui]);

  useEffect(() => {
    if (!imprimeAqui) return undefined;

    const refSinal = doc(db, ...L(), "estacaoImpressao", papel);
    // "pc": o sinal que as telas antigas (e o Painel do Dono) leem.
    const refPc = doc(db, ...L(), "estacaoImpressao", "pc");
    const darSinal = () => {
      setDoc(refSinal, { vistoMs: Date.now(), vistoEm: serverTimestamp() }).catch(() => {});
      setDoc(refPc, { vistoMs: Date.now(), vistoEm: serverTimestamp() }).catch(() => {});
    };
    darSinal();
    // Acerta a diferença de relógio com a hora que o servidor gravou no sinal.
    const cancelarRelogio = onSnapshot(refSinal, (snap) => {
      const d = snap.data();
      if (!snap.metadata?.hasPendingWrites && d?.vistoEm?.toMillis && d.vistoMs) diferencaRelogio = d.vistoEm.toMillis() - d.vistoMs;
    }, () => {});
    const relogio = setInterval(darSinal, 60 * 1000);

    let fila = Promise.resolve();
    const pendentes = query(collection(db, ...L(), "impressoes"), where("status", "==", "pendente"));
    const cancelar = onSnapshot(
      pendentes,
      (snap) => {
        snap.docChanges().forEach((mudanca) => {
          if (mudanca.type !== "added") return;
          // Comanda (cozinha) ou conta (salão): cada aparelho pega só o que é dele. Sem destino = cozinha.
          const destino = mudanca.doc.data().destino === "salao" ? "salao" : "cozinha";
          if (papel !== "tudo" && papel !== destino) return;
          const ref = mudanca.doc.ref;
          fila = fila.then(() => pegarEImprimir(ref)).catch((erro) => console.error("Impressão do celular:", erro));
        });
      },
      (erro) => console.error("Impressão do celular:", erro)
    );

    return () => {
      clearInterval(relogio);
      cancelar();
      cancelarRelogio();
    };
  }, [imprimeAqui, papel]);

  // O aviso só aparece no Painel: nas outras telas ficava por cima das categorias e dos botões
  // (a impressão continua igual em qualquer tela).
  if (!imprimeAqui || !noPainel) return null;
  return (
    <div
      className="no-print"
      role="status"
      style={{
        position: "fixed",
        left: 10,
        bottom: 74,
        zIndex: 9000,
        background: "#15803d",
        color: "#fff",
        fontSize: 12,
        fontWeight: 700,
        padding: "6px 10px",
        borderRadius: 999,
        boxShadow: "0 2px 8px rgba(0,0,0,.2)",
        pointerEvents: "none",
      }}
    >
      {papel === "cozinha" ? "🖨️ Imprimindo as comandas da cozinha" : papel === "salao" ? "🖨️ Imprimindo as contas do salão" : "🖨️ Imprimindo os pedidos dos celulares"}
    </div>
  );
}

/** Pega a comanda (só um computador pega cada uma), apaga da fila e imprime. */
async function pegarEImprimir(ref) {
  let dados = null;
  try {
    dados = await runTransaction(db, async (t) => {
      const snap = await t.get(ref);
      if (!snap.exists() || snap.data().status !== "pendente") return null;
      t.delete(ref);
      return snap.data();
    });
  } catch (erro) {
    console.error("Impressão do celular:", erro);
    return;
  }
  if (!dados || !dados.html) return;
  // Hora do servidor de quando o celular mandou (sem depender do relógio do celular nem deste computador).
  const criado = dados.criadoEm?.toMillis ? dados.criadoEm.toMillis() : 0;
  // Enquanto não sabe a diferença de relógio, imprime (melhor sair do que sumir).
  if (criado && diferencaRelogio !== null && Date.now() + diferencaRelogio - criado > VALIDADE_MS) return;
  // A impressora declarada neste computador vence a largura que veio junto com o pedido: quem mandou
  // não sabe qual impressora está no cabo daqui, e um 58 vindo de lá saía com dois terços do papel.
  const larguraPapel = larguraDesteComputador() || dados.larguraPapel || "58mm";
  // Ponte de impressão neste computador: ela é quem escolhe a impressora pelo nome. Sem ela, a comanda
  // que veio do celular sairia na impressora padrão do Windows, qualquer que fosse o destino — ou seja,
  // a conta sairia na cozinha junto com as comandas.
  const paraOnde = dados.destino === "salao" ? "salao" : "cozinha";
  // Com a ponte aqui, a impressão do Windows não serve de reserva: ela sai na impressora padrão,
  // que neste tipo de loja é a da cozinha. Na cozinha só pode sair comanda — conta ou comprovante
  // ali viram "pedido novo" para quem está preparando.
  let pontePresente = false;
  try {
    const saiuEm = await ponteImprimirCanvas(cupomEmCanvas(dados.html, larguraPapel), paraOnde);
    if (saiuEm === "cozinha" || saiuEm === "balcao") {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      return;
    }
    pontePresente = saiuEm === SEM_IMPRESSORA;
  } catch (erro) {
    console.error("Ponte de impressão (fila do computador):", erro);
    pontePresente = true;
  }
  // Este aparelho (o "computador da impressora") já tem a Bluetooth conectada: imprime direto nela,
  // sem abrir a tela de impressão do navegador (que sempre pede para escolher/confirmar a impressora).
  if (btConectada() || btNomeSalvo()) {
    try {
      await btImprimirCanvas(cupomEmCanvas(dados.html, larguraPapel));
      await new Promise((resolve) => setTimeout(resolve, 1500));
      return;
    } catch (erro) {
      console.error("Impressora Bluetooth (fila do computador):", erro);
      // cai para a impressão do navegador abaixo
    }
  }
  if (pontePresente) {
    // Nada de imprimir na impressora errada: fica para quando a ponte tiver este destino escolhido.
    console.warn("Ponte de impressão sem impressora para", paraOnde, "- nada foi impresso.");
    return;
  }
  await imprimirAqui(dados.html, larguraPapel, true);
  // Um respiro entre uma comanda e outra.
  await new Promise((resolve) => setTimeout(resolve, 1500));
}
