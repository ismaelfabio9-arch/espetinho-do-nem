import { liquidar } from "../../utils/itensMesa";
import { L, MULTI } from "../../loja";
import useNomeLoja from "../../hooks/useNomeLoja";
import Equipe from "../../components/Equipe";
import { useSouDono } from "../../tenant";
import TaxasMaquininha from "../../components/TaxasMaquininha";
import CardapioOnlineConfig, { PagamentoOnlineConfig } from "../../components/CardapioOnlineConfig";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  collection,
  getDoc,
  getDocs,
  addDoc,
  deleteDoc,
  doc,
  setDoc,
  updateDoc,
  serverTimestamp,
  writeBatch,
} from "../../firestore";
import { db } from "../../firebase";
import "../../styles/Garcom/Config.css";
import InstallModal from "../../components/InstallApp";
import { isInstalled } from "../../utils/installPrompt";
import { useRecurso } from "../../recursos";
import { useCaixaAberto } from "../../components/AvisoCaixa";
import "../../styles/Garcom/AvisoCaixa.css";
import WhatsLojaConfig from "../../components/WhatsLojaConfig";
import WhatsAppAuto from "../../components/WhatsAppAuto";
import { ConfigNotaFiscal } from "../../components/NotaFiscal";
import MotoboyConfig from "../../components/MotoboyConfig";
import SonsConfig from "../../components/SonsConfig";
import ModoCozinhaConfig from "../../components/ModoCozinhaConfig";
import ServicoCoverConfig from "../../components/ServicoCoverConfig";
import MeuNomeConfig from "../../components/MeuNomeConfig";
import ResumoDia, { calcularResumoDia } from "../../components/ResumoDia";
import { aconteceuNoDia, isoDoDia } from "../../utils/aconteceu";
import FechamentoDia from "../../components/FechamentoDia";
import CorrigirFechamento from "../../components/CorrigirFechamento";
import ChecklistCaixaConfig from "../../components/ChecklistCaixaConfig";
import { SenhaDonaConfig, useComSenha } from "../../components/SenhaDona";
import { FundoLojaConfig } from "../../components/FundoLoja";
import { isoDia } from "../../utils/financas";
import { movCaixaLoja } from "../../utils/caixaLoja";
import { auth } from "../../firebase";
import { registrar } from "../../utils/registro";
import { avisarErro } from "../../utils/aviso";
import { baixarInsumos } from "../../utils/insumos";
import { textoDoItem } from "../../utils/montagem";
import "../../components/QuerMais.css";

// Prato montado ("Peito empanado — feijão preto, …") conta no relatório como o prato.
const nomeProduto = (item) => item.nomeBase || String(item.nome || "").split(" — ")[0];

/**
 * O dia do fechamento é o dia em que o caixa abriu, não o momento em que a dona aperta "Encerrar":
 * loja que abre dia 13 e só encerra depois da meia-noite (já dia 14) continua fechando como dia 13,
 * sem misturar com as vendas que já começaram no dia novo. Sem caixa aberto (encerramento rápido,
 * sem abrir o Caixa), usa a venda mais antiga do dia; sem nenhuma, só resta o agora mesmo.
 */
function diaDaAbertura(caixa, vendasDia) {
  if (caixa?.abertoEm) {
    const d = new Date(caixa.abertoEm);
    if (!Number.isNaN(d.getTime())) return d;
  }
  const tempos = vendasDia.map((v) => new Date(v.finalizadoEm || v.criadoEm || 0).getTime()).filter((t) => t > 0);
  return tempos.length ? new Date(Math.min(...tempos)) : new Date();
}


function Config() {
  // Configurações da loja, Dinheiro e Preço certo: só o dono. A equipe fica com a impressora e o tema.
  const souDono = useSouDono();
  const financasLigado = useRecurso("financas");
  const caixaAberto = useCaixaAberto(financasLigado);
  const nomeLoja = useNomeLoja();
  const [instalarAberto, setInstalarAberto] = useState(false);
  const [mensagem, setMensagem] = useState("");
  const [encerrando, setEncerrando] = useState(false);
  const [modalEncerrarDia, setModalEncerrarDia] = useState(false);
  const [modalCorrigir, setModalCorrigir] = useState(false);
  // Loja com "resumo-no-fechamento" (Chef Baguette): o resumo do dia aparece ao encerrar o dia.
  const resumoNoFechamento = useRecurso("resumo-no-fechamento");
  const checklistLigado = useRecurso("checklist-caixa");
  const dinheiroCompleto = useRecurso("dinheiro-completo");
  // Loja com "valores-so-dono": o resumo não aparece no aparelho da loja; o dono vê e imprime no Painel do Dono.
  const valoresSoDono = useRecurso("valores-so-dono");
  const notaFiscal = useRecurso("nota-fiscal");
  const whatsappAuto = useRecurso("whatsapp-auto");
  // Nessa loja a equipe também encerra o dia (sem ver valor nenhum); o fechamento fica no Painel do Dono.
  const equipeEncerra = valoresSoDono && !souDono && !dinheiroCompleto;
  const podeEncerrar = souDono || equipeEncerra;
  // Kit Burger: fechamento do dia com tudo (gaveta, dona tirou, comida, o que acabou) e com ou sem impressão.
  const [pedirSenha, janelaSenha] = useComSenha();
  // Veio do Dinheiro → Hoje ("Fechar o caixa e encerrar o dia"): abre o fechamento direto.
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    if (params.get("encerrar") !== "1" || !souDono || !dinheiroCompleto) return;
    const p = new URLSearchParams(params);
    p.delete("encerrar");
    setParams(p, { replace: true });
    pedirSenha(() => setModalEncerrarDia(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params, souDono, dinheiroCompleto]);
  const [resumoDia, setResumoDia] = useState(null);

  function mostrarMensagem(texto) {
    setMensagem(texto);
    setTimeout(() => {
      setMensagem("");
    }, 2500);
  }

  function limparNotificacoes() {
    Object.keys(localStorage).forEach((chave) => {
      if (chave.startsWith("notificacao_")) {
        localStorage.removeItem(chave);
      }
    });

    mostrarMensagem("Notificações limpas com sucesso!");
  }

  /** Fecha as mesas abertas (encerrar o dia). Devolve quantas fechou. */
  async function fecharMesasAbertas() {
    try {
      const pedidosSnap = await getDocs(collection(db, ...L(), "pedidos"));
      const porMesa = {};
      pedidosSnap.docs.forEach((d) => {
        const p = d.data();
        if (p.tipo !== "mesa" || !p.mesa) return;
        (porMesa[p.mesa] = porMesa[p.mesa] || []).push({ id: d.id, ...p });
      });
      let n = 0;
      for (const [mesa, docs] of Object.entries(porMesa)) {
        const itens = liquidar(docs.flatMap((d) => d.itens || []));
        const total = Math.round(itens.reduce((s, i) => s + Number(i.preco || 0) * Number(i.qtd || i.quantidade || 0), 0) * 100) / 100;
        const mesaRef = doc(db, ...L(), "mesas", String(mesa));
        const mesaSnap = await getDoc(mesaRef).catch(() => null);
        const mesaDados = mesaSnap?.exists() ? mesaSnap.data() : {};
        const pagos = (mesaDados.pagamentos || []).map(({ valor, forma }) => ({ valor: Number(valor || 0), forma }));
        const jaPago = Math.round(pagos.reduce((s, p) => s + p.valor, 0) * 100) / 100;
        const falta = Math.max(0, Math.round((total - jaPago) * 100) / 100);
        const pagamentos = [...pagos, ...(falta > 0 ? [{ valor: falta, forma: "Sem forma de pagamento" }] : [])];
        const agora = new Date().toISOString();
        if (itens.length) {
          await addDoc(collection(db, ...L(), "vendasDia"), {
            origem: "mesa",
            mesa: Number(mesa),
            cliente: mesaDados.cliente || "",
            titulo: `Mesa ${mesa}`,
            formaPagamento: pagamentos.length === 1 ? pagamentos[0].forma : "Dividido",
            ...(pagamentos.length > 1 ? { pagamentos } : {}),
            itens,
            total,
            totalItens: itens.reduce((s, i) => s + Number(i.qtd || i.quantidade || 0), 0),
            sessaoMesa: `${mesa}-${Date.now()}`,
            abertaEm: docs.map((d) => d.salvoEm).filter(Boolean).sort()[0] || agora,
            fechadaEm: agora,
            fechadaNoEncerramento: true,
            finalizadoEm: agora,
            criadoEm: serverTimestamp(),
          });
          baixarInsumos(itens, "venda", true); // mesa fechada no encerramento: comeu no local
          registrar({
            area: "dinheiro",
            acao: "Mesa fechada no encerramento",
            mesa,
            texto: `Mesa ${mesa}${mesaDados.cliente ? ` (${mesaDados.cliente})` : ""} estava aberta: R$ ${total.toFixed(2).replace(".", ",")}${falta > 0 ? ` · R$ ${falta.toFixed(2).replace(".", ",")} sem forma de pagamento` : ""}`,
            valor: total,
            motivo: "O dia foi encerrado com a mesa aberta",
            detalhes: itens.map(textoDoItem),
          });
          n++;
        }
        for (const d of docs) await deleteDoc(doc(db, ...L(), "pedidos", d.id));
        await setDoc(mesaRef, { numero: Number(mesa), cliente: "", pagamentos: [] }, { merge: true });
      }
      return n;
    } catch {
      avisarErro("Nem todas as mesas abertas foram fechadas. Confira as mesas antes de encerrar o dia.");
    }
  }

  async function confirmarEncerrarDia({ fechamento = null, caixa = null } = {}) {
    setEncerrando(true);

    try {
      // Mesas que ficaram abertas: fecham agora e entram nas vendas do dia (o que já foi pago com a forma;
      // o resto como "sem forma de pagamento"). Ficam no registro para a dona saber.
      const fechadas = await fecharMesasAbertas();
      const vendasSnapshot = await getDocs(collection(db, ...L(), "vendasDia"));

      const vendasDia = vendasSnapshot.docs.map((documento) => ({
        id: documento.id,
        ...documento.data(),
      }));

      const diaAtual = diaDaAbertura(caixa, vendasDia);
      const chaveAtual = diaAtual.toLocaleDateString("pt-BR");

      // Agrupa pelo dia de verdade de cada venda (pela hora que terminou), não pelo dia de hoje.
      // Loja que esquece de encerrar por vários dias seguidos não perde nem mistura esses dias:
      // cada um vira seu próprio registro no histórico, em vez de tudo virar um só.
      const gruposPorDia = new Map();
      vendasDia.forEach((venda) => {
        const f = venda.finalizadoEm ? new Date(venda.finalizadoEm) : null;
        const chave = f && !Number.isNaN(f.getTime()) ? f.toLocaleDateString("pt-BR") : chaveAtual;
        if (!gruposPorDia.has(chave)) gruposPorDia.set(chave, []);
        gruposPorDia.get(chave).push(venda);
      });
      if (!gruposPorDia.has(chaveAtual)) gruposPorDia.set(chaveAtual, []);

      function resumoDoGrupo(vendasGrupo) {
        const totalVendido = vendasGrupo.reduce((soma, venda) => soma + Number(venda.total || 0), 0);
        const totalItens = vendasGrupo.reduce((soma, venda) => soma + Number(venda.totalItens || 0), 0);
        const produtosVendidos = {};
        vendasGrupo.forEach((venda) => {
          (venda.itens || []).forEach((item) => {
            if (!produtosVendidos[nomeProduto(item)]) {
              produtosVendidos[nomeProduto(item)] = { nome: nomeProduto(item), qtd: 0, total: 0 };
            }
            produtosVendidos[nomeProduto(item)].qtd += Number(item.qtd || 0);
            produtosVendidos[nomeProduto(item)].total += Number(item.preco || 0) * Number(item.qtd || 0);
          });
        });
        return { totalVendido, totalItens, produtosVendidos };
      }

      // Gaveta: o caixa aberto fecha junto (sem contagem: vale o que tinha que ter). O que a dona tirou vira
      // uma retirada do dono no Dinheiro e o resto fica de troco para amanhã.
      const extra = fechamento
        ? { gaveta: fechamento.gaveta, donaTirou: fechamento.donaTirou || 0, ficaNoCaixa: fechamento.ficaNoCaixa ?? null, paraCaixaLoja: fechamento.paraCaixaLoja || 0, metaDona: fechamento.metaDona || 0, sugeridoDona: fechamento.sugeridoDona || 0, saidas: fechamento.saidas || [], saidasTotal: fechamento.saidasTotal || 0, acabou: fechamento.acabou || [], mexido: fechamento.mexido || null }
        : {};
      if (caixa && fechamento?.gaveta) {
        await updateDoc(doc(db, ...L(), "caixas", caixa.id), {
          status: "fechado",
          fechadoEm: new Date().toISOString(),
          fechadoPor: auth.currentUser?.email || "",
          contado: fechamento.gaveta.esperado,
          esperado: fechamento.gaveta.esperado,
          diferenca: 0,
          semContagem: true,
          // Saiu da gaveta: o que a dona tirou e o que foi para o caixa da loja; o resto é o troco de amanhã.
          retiradoNoFechamento: Math.round(((fechamento.donaTirou || 0) + (fechamento.paraCaixaLoja || 0)) * 100) / 100,
          donaTirou: fechamento.donaTirou || 0,
          paraCaixaLoja: fechamento.paraCaixaLoja || 0,
          ficouNaGaveta: fechamento.ficaNoCaixa ?? 0,
          resumo: { total: fechamento.total, pedidos: fechamento.pedidos, formas: [], inicial: fechamento.gaveta.inicial, dinheiro: fechamento.gaveta.dinheiro, suprimentos: fechamento.gaveta.reforcos, sangrias: fechamento.gaveta.sangrias },
        }).catch(() => {});
      }
      if (fechamento?.paraCaixaLoja > 0) {
        await movCaixaLoja({ tipo: "entrada", valor: fechamento.paraCaixaLoja, motivo: "Separado no fechamento do dia", origem: "fechamento" }).catch(() => avisarErro("O dinheiro separado para o caixa da loja não foi guardado. Confira em Dinheiro."));
      }
      if (fechamento?.donaTirou > 0) {
        await addDoc(collection(db, ...L(), "despesas"), { data: isoDia(diaAtual), tipo: "retirada", grupo: "retirada", valor: fechamento.donaTirou, descricao: "Tirou no fechamento do dia", categoria: "", criadoEm: serverTimestamp() }).catch(() => avisarErro("A retirada da dona não foi lançada. Confira em Dinheiro."));
        registrar({ area: "dinheiro", acao: "Retirada no fechamento", texto: `A dona tirou R$ ${Number(fechamento.donaTirou).toFixed(2).replace(".", ",")} · caixa da loja R$ ${Number(fechamento.paraCaixaLoja || 0).toFixed(2).replace(".", ",")} · gaveta R$ ${Number(fechamento.ficaNoCaixa || 0).toFixed(2).replace(".", ",")}`, valor: -fechamento.donaTirou, motivo: fechamento.sugeridoDona && fechamento.donaTirou > fechamento.sugeridoDona ? `Tirou R$ ${(fechamento.donaTirou - fechamento.sugeridoDona).toFixed(2).replace(".", ",")} a mais que o certo para a meta` : "" });
      }
      // O que acabou hoje volta para o cardápio de amanhã.
      const acabados = (await getDocs(collection(db, ...L(), "produtos"))).docs.filter((d) => d.data().acabouEm);
      for (const d of acabados) await setDoc(doc(db, ...L(), "produtos", d.id), { foraHoje: false, acabouEm: null }, { merge: true });

      const horarioFechamento = new Date().toLocaleTimeString("pt-BR");
      // Guardado para o dono poder reabrir o caixa depois: identifica o fechamento de hoje.
      let idDoFechamento = "";
      for (const [chave, vendasGrupo] of gruposPorDia) {
        const souDiaAtual = chave === chaveAtual;
        const { totalVendido, totalItens, produtosVendidos } = resumoDoGrupo(vendasGrupo);
        const fechamentoDoDia = {
          ...(souDiaAtual ? extra : {}),
          data: chave,
          horario: horarioFechamento,
          totalVendido,
          totalPedidos: vendasGrupo.length,
          totalItens,
          produtos: Object.values(produtosVendidos),
          vendasDia: vendasGrupo,
          // Mesas que estavam abertas e fecharam no encerramento (o Painel do Dono mostra no relatório do dia).
          fechadasNoEncerramento: souDiaAtual ? fechadas || 0 : 0,
          criadoEm: serverTimestamp(),
        };

        const refFechamento = await addDoc(collection(db, ...L(), "historicoDias"), fechamentoDoDia);
        if (souDiaAtual) idDoFechamento = refFechamento.id;
        await addDoc(collection(db, ...L(), "relatorioGerencial"), fechamentoDoDia);
      }

      for (const venda of vendasSnapshot.docs) {
        await deleteDoc(doc(db, ...L(), "vendasDia", venda.id));
      }

      const estoqueSnapshot = await getDocs(collection(db, ...L(), "estoque"));

      for (const item of estoqueSnapshot.docs) {
        await setDoc(
          doc(db, ...L(), "estoque", item.id),
          {
            quantidade: 0,
            atualizadoEm: new Date().toISOString(),
          },
          { merge: true }
        );
      }

      const historicoMesasSnapshot = await getDocs(collection(db, ...L(), "historicoMesas"));

      // Guarda o que o encerramento apaga, para o dono poder reabrir o caixa depois. As vendas já vão
      // dentro do fechamento; o histórico de mesas e o estoque não iam, e sumiam para sempre. Vai em
      // pedaços porque um documento do banco não aguenta um dia inteiro de mesas.
      if (idDoFechamento) {
        const mesasSalvas = historicoMesasSnapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
        const POR_PEDACO = 80;
        for (let i = 0; i * POR_PEDACO < mesasSalvas.length; i++) {
          await setDoc(doc(db, ...L(), "fechamentoGuardado", `${idDoFechamento}_mesas_${i}`), {
            fechamentoId: idDoFechamento,
            tipo: "historicoMesas",
            parte: i,
            itens: mesasSalvas.slice(i * POR_PEDACO, (i + 1) * POR_PEDACO),
            criadoEm: new Date().toISOString(),
          });
        }
        await setDoc(doc(db, ...L(), "fechamentoGuardado", `${idDoFechamento}_estoque`), {
          fechamentoId: idDoFechamento,
          tipo: "estoque",
          itens: estoqueSnapshot.docs.map((d) => ({ id: d.id, quantidade: d.data().quantidade ?? 0 })),
          acabados: acabados.map((d) => d.id),
          criadoEm: new Date().toISOString(),
        });
      }

      for (const mesa of historicoMesasSnapshot.docs) {
        await deleteDoc(doc(db, ...L(), "historicoMesas", mesa.id));
      }

      // Retorna todas as mesas para a posição visual original.
      // Isso NUNCA altera número da mesa, pedidos, histórico ou produtos —
      // só o campo "posicao" usado para desenhar a grade de mesas.
      const mesasSnapshot = await getDocs(collection(db, ...L(), "mesas"));
      const batchPosicoes = writeBatch(db);
      let precisaResetarPosicoes = false;

      mesasSnapshot.docs.forEach((mesaDoc) => {
        const dados = mesaDoc.data();
        const posicaoOriginal =
          typeof dados.posicaoOriginal === "number"
            ? dados.posicaoOriginal
            : Number(mesaDoc.id) - 1;

        if (dados.posicao !== posicaoOriginal) {
          precisaResetarPosicoes = true;
          batchPosicoes.update(doc(db, ...L(), "mesas", mesaDoc.id), {
            posicao: posicaoOriginal,
          });
        }
      });

      if (precisaResetarPosicoes) await batchPosicoes.commit();

      Object.keys(localStorage).forEach((chave) => {
        if (
          chave.startsWith("notificacao_") ||
          chave === "faturamentoDia" ||
          chave === "vendasDia"
        ) {
          localStorage.removeItem(chave);
        }
      });

      const resumo = { ...calcularResumoDia(vendasDia), fechadasNoEncerramento: fechadas };
      registrar({ area: "dinheiro", acao: "Encerrou o dia", texto: `Total do dia R$ ${resumo.total.toFixed(2).replace(".", ",")} em ${resumo.pedidos} pedidos`, valor: resumo.total, detalhes: resumo.formas.map((f) => `${f.forma}: R$ ${f.valor.toFixed(2).replace(".", ",")}`) });
      mostrarMensagem(valoresSoDono ? "Dia encerrado. O fechamento fica no Painel do Dono." : "Dia encerrado.");
      setModalEncerrarDia(false);
      if (resumoNoFechamento && !valoresSoDono) setResumoDia({ ...resumo, aconteceu: await aconteceuNoDia(db, L(), isoDoDia()) });
    } catch (erro) {
      console.error("Erro ao encerrar dia:", erro);
      mostrarMensagem("Erro ao encerrar o dia.");
    } finally {
      setEncerrando(false);
    }
  }

  // Recurso ligado pela IFTech só nesta loja (Admin → Contratações).
  const novidadesEmTeste = useRecurso("beta");

  return (
    <div className="container">
      {mensagem && <div className="toast">{mensagem}</div>}

      <Link to="/" className="voltar">
        ← Voltar
      </Link>

      <div className="config-header">
        <div>
          <span>⚙️ Sistema</span>
          <h1>Configurações</h1>
          <p>Ajustes da loja: impressora, equipe, taxas, WhatsApp e fechamento do dia.</p>
        </div>
      </div>

      {novidadesEmTeste && (
        <p className="config-beta" style={{ margin: "0 0 14px", padding: "10px 14px", borderRadius: 12, background: "#dcfce7", color: "#14532d", fontWeight: 700, fontSize: 14 }}>
          Sua loja recebe as novidades em teste antes das outras.
        </p>
      )}

      {!souDono && (
        <p className="config-beta" style={{ margin: "0 0 14px", padding: "10px 14px", borderRadius: 12, background: "#f3f4f6", color: "#374151", fontSize: 14 }}>
          As configurações da loja (equipe, taxas, WhatsApp, cardápio online e fechamento do dia) ficam com o dono da loja.
        </p>
      )}

      {MULTI && souDono && (
        <a href="/sistemas/sistema-de-mesas#planos" style={{ textDecoration: "none" }}>
          <div className="config-card">
            <div className="config-icon">⭐</div>
            <div>
              <h2>Planos e lojas</h2>
              <p>Veja os planos, troque para a licença ou para o combo de mais de uma loja.</p>
              <strong>Ver os planos</strong>
            </div>
          </div>
        </a>
      )}

      {souDono && checklistLigado && <ChecklistCaixaConfig />}

      {MULTI && souDono && (
        <Link to="/dono" style={{ textDecoration: "none" }}>
          <div className="config-card">
            <div className="config-icon">🏪</div>
            <div>
              <h2>Painel do Dono</h2>
              <p>Tem mais de uma loja? Veja cada uma e o total somado. Só com o login do dono, que não fica salvo.</p>
              <strong>Abrir o Painel do Dono</strong>
            </div>
          </div>
        </Link>
      )}

      {MULTI && souDono && <Equipe />}

      {souDono && <WhatsLojaConfig />}
      {MULTI && souDono && whatsappAuto && <WhatsAppAuto />}
      {MULTI && notaFiscal && <ConfigNotaFiscal />}
      {souDono && <MotoboyConfig />}
      <SenhaDonaConfig />
      {souDono && <TaxasMaquininha />}

      {MULTI && souDono && <PagamentoOnlineConfig />}

      {souDono && <CardapioOnlineConfig />}

      <Link to="/config/impressora" style={{ textDecoration: "none" }}>
        <div className="config-card">
          <div className="config-icon">🖨️</div>
          <div>
            <h2>Impressora</h2>
            <p>Comanda, comprovante e dados do estabelecimento.</p>
            <strong>Configurar impressora</strong>
          </div>
        </div>
      </Link>

      <MeuNomeConfig />

      <ModoCozinhaConfig />

      <ServicoCoverConfig />

      <SonsConfig />

      <div className="config-card">
        <div className="config-icon">🔔</div>
        <div>
          <h2>Notificações</h2>
          <p>Limpar notificações antigas do painel.</p>
          <button className="config-btn" onClick={limparNotificacoes}>
            Limpar notificações
          </button>
        </div>
      </div>

      <div className="config-card">
        <div className="config-icon">📱</div>
        <div>
          {MULTI ? (
            <>
              <h2>Instalar o app</h2>
              <p>Coloque o sistema na tela de início: abre como um app, num toque. Sistema de Mesas da IFTech.</p>
              {isInstalled() ? (
                <strong>Já instalado neste aparelho</strong>
              ) : (
                <button className="config-btn" onClick={() => setInstalarAberto(true)}>
                  Instalar o app
                </button>
              )}
            </>
          ) : (
            <>
              <h2>Aplicativo</h2>
              <p>Aplicativo Oficial da ByteForce.</p>
              <strong>{nomeLoja}</strong>
            </>
          )}
        </div>
      </div>
      {instalarAberto && <InstallModal onClose={() => setInstalarAberto(false)} />}

      <div className="config-card">
        <div className="config-icon">✅</div>
        <div>
          <h2>Status</h2>
          <p>Sistema em funcionamento.</p>
          <strong>Versão 2.0</strong>
        </div>
      </div>

      <FundoLojaConfig />

      <div className="config-card">
        <div className="config-icon">🌙</div>
        <div style={{ flex: 1 }}>
          <h2>Tema Escuro</h2>
          <p>Ativar ou desativar o modo escuro.</p>
        </div>

        <label className="switch">
          <input
            type="checkbox"
            defaultChecked={localStorage.getItem("tema") === "dark"}
            onChange={(e) => {
              if (e.target.checked) {
                localStorage.setItem("tema", "dark");
                document.body.classList.add("dark");
              } else {
                localStorage.setItem("tema", "light");
                document.body.classList.remove("dark");
              }
            }}
          />
          <span className="slider"></span>
        </label>
      </div>

      {podeEncerrar && (
      <div className="config-card">
        <div className="config-icon">📊</div>
        <div style={{ flex: 1 }}>
          <h2>Fechamento do Dia</h2>
          <p>
            {encerrando
              ? "Encerrando... aguarde."
              : equipeEncerra
                ? "Fecha as mesas e encerra o dia. O resumo vai para o dono."
                : "Gerar relatório, salvar histórico e zerar estoque."}
          </p>
        </div>

        <label className="switch">
          <input
            type="checkbox"
            checked={modalEncerrarDia || encerrando}
            disabled={encerrando}
            onChange={(e) => {
              if (e.target.checked) {
                if (equipeEncerra) setModalEncerrarDia(true);
                else pedirSenha(() => setModalEncerrarDia(true));
              }
            }}
          />
          <span className="slider"></span>
        </label>
      </div>
      )}

      {souDono && (
        <div className="config-card">
          <div className="config-icon">🔧</div>
          <div>
            <h2>Corrigir fechamento</h2>
            <p>Edite produtos e valores do último fechamento e reimprima o relatório.</p>
            <button className="config-btn" onClick={() => pedirSenha(() => setModalCorrigir(true))}>
              Corrigir e reimprimir
            </button>
          </div>
        </div>
      )}

      {resumoDia && <ResumoDia resumo={resumoDia} loja={nomeLoja} onFechar={() => setResumoDia(null)} />}

      {janelaSenha}
      {modalCorrigir && <CorrigirFechamento onFechar={() => setModalCorrigir(false)} />}
      {modalEncerrarDia && souDono && dinheiroCompleto && (
        <FechamentoDia encerrando={encerrando} onCancelar={() => setModalEncerrarDia(false)} onConfirmar={(dados) => confirmarEncerrarDia(dados)} />
      )}

      {modalEncerrarDia && podeEncerrar && !dinheiroCompleto && (
        <div className="modal-fechar-dia">
          <div className="modal-fechar-dia-card">
            <div className="modal-fechar-dia-icone">⚠️</div>

            <h2>Encerrar o dia?</h2>

            <p>
              Isso vai fechar as mesas que ainda estão abertas (entram no total;
              o que não foi pago fica como "sem forma de pagamento"), salvar o
              relatório no histórico, zerar as vendas do dia, limpar o histórico
              das mesas, zerar o estoque e devolver as mesas à posição original.
            </p>

            <strong>Essa ação não pode ser desfeita.</strong>

            {caixaAberto && !equipeEncerra && (
              <p className="modal-caixa-aviso">
                O caixa ainda está aberto. O certo é <Link to="/caixa">fechar o caixa</Link> (contar o dinheiro da gaveta) antes de encerrar o dia.
              </p>
            )}

            <div className="modal-fechar-dia-botoes">
              <button
                className="modal-btn-cancelar"
                disabled={encerrando}
                onClick={() => setModalEncerrarDia(false)}
              >
                Cancelar
              </button>

              <button
                className="modal-btn-confirmar"
                disabled={encerrando}
                onClick={() => confirmarEncerrarDia()}
              >
                {encerrando ? "Encerrando..." : caixaAberto ? "Encerrar assim mesmo" : "Encerrar Dia"}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="menu-inferior">
        <Link to="/" style={{ textDecoration: "none" }}>
          ▦
          <span>Painel</span>
        </Link>

        <Link to="/pedidos" style={{ textDecoration: "none" }}>
          ▤
          <span>Pedidos</span>
        </Link>

        <Link to="/mesas" style={{ textDecoration: "none" }}>
          ▥
          <span>Mesas</span>
        </Link>

        <Link to="/config" className="ativo" style={{ textDecoration: "none" }}>
          ⚙
          <span>Config.</span>
        </Link>
      </div>
    </div>
  );
}

export default Config;