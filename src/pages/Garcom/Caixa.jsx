import { L } from "../../loja";
import useNomeLoja from "../../hooks/useNomeLoja";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { addDoc, collection, deleteDoc, doc, getDoc, getDocs, limit, onSnapshot, orderBy, query, serverTimestamp, updateDoc } from "../../firestore";
import { docChecklist } from "../../components/ChecklistCaixaConfig";
import { registrar } from "../../utils/registro";
import { avisarErro } from "../../utils/aviso";
import { abriuEFechou, correcaoDeForma, descreverVenda, podeCorrigir } from "../../utils/vendaSemForma";
import { completarPeloRegistro } from "../../utils/donoPeloRegistro";
import { useSouDono, useTenant } from "../../tenant";
import { useRecurso } from "../../recursos";
import { useComSenha } from "../../components/SenhaDona";
import { auth, db } from "../../firebase";
import { lerValor } from "../../utils/financas";
import { disponivelParaTirar, resumoCaixa, vendasDoCaixa } from "../../utils/caixa";
import { useTaxas } from "../../utils/taxas";
import LinhasTaxas from "../../components/LinhasTaxas";
import { calcularResumoDia } from "../../components/ResumoDia";
import { useNomeDe } from "../../utils/quem";
import { textoQuemAtendeu } from "../../utils/quemAtendeu";
import { useConfigImpressora } from "../../hooks/useConfigImpressora";
import { gerarResumoDiaHTML, imprimir } from "../../utils/print";
import "../../styles/Garcom/RelatorioGerencial.css";
import "../../styles/Garcom/Financas.css";
import { diferencaDasFormas, textoDiferenca, trocarAjuste } from "../../utils/formasCaixa";
import "../../styles/Garcom/Insumos.css";

const fmt = (v) => Number(v || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num = (v) => parseFloat(String(v ?? "").replace(",", ".")) || 0;
const R = (v) => (v < 0 ? `− R$ ${fmt(-v)}` : `R$ ${fmt(v)}`);
/**
 * Relatório do fechamento de caixa no papel (impressora do salão/caixa): vendas, mais vendidos, como
 * pagaram, a gaveta e a conferência de cada forma.
 */
function imprimirRelatorioCaixa(caixa, r, vendas, cfg, extra = {}) {
  // Se as vendas não estão disponíveis (encerramento do dia já apagou vendasDia),
  // usa o snapshot salvo no fechamento do caixa.
  // Caixa corrigido à mão vale pelo snapshot: a venda lançada errada continua gravada no dia
  // encerrado, então recalcular por ela traria o valor errado de volta ao papel.
  const listaVendas = caixa.corrigidoEm ? null : (vendas && vendas.length ? vendas : null);
  let res;
  if (listaVendas) {
    res = calcularResumoDia(listaVendas);
  } else if (caixa.resumoDia) {
    res = caixa.resumoDia;
  } else if (caixa.resumo && Number(caixa.resumo.total) > 0) {
    // Caixa fechado antes do snapshot: usa os totais salvos (sem lista de produtos/mesas)
    const sv = caixa.resumo;
    res = {
      ...calcularResumoDia([]),
      total: Number(sv.total || 0),
      pedidos: Number(sv.pedidos || 0),
      formas: (sv.formas || []).map((f) => ({ forma: f.nome || f.forma || "", valor: Number(f.valor || 0) })),
    };
  } else {
    res = calcularResumoDia([]);
  }
  const h = (iso) => (iso ? new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "");
  const rel = {
    ...res,
    titulo: "FECHAMENTO DE CAIXA",
    data: new Date(caixa.abertoEm || Date.now()).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit" }),
    de: h(caixa.abertoEm),
    ate: h(extra.fechadoEm || caixa.fechadoEm || new Date().toISOString()),
    gaveta: { inicial: r.inicial, dinheiro: r.dinheiro, movimentos: r.movimentos || [], esperado: r.esperado },
    ...(typeof extra.fica === "number" ? { ficaNoCaixa: extra.fica } : {}),
    conferencia: extra.conferencia || caixa.conferencia || null,
    fechadoPor: extra.fechadoPor || caixa.fechadoPor || "",
    obs: extra.obs ?? caixa.obs ?? "",
  };
  return imprimir(gerarResumoDiaHTML(rel, cfg), cfg?.larguraPapel || "58mm", { destino: "salao" });
}

const hora = (iso) => (iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "");
const quem = () => auth.currentUser?.email || "";

function useLista(q, deps) {
  const [lista, setLista] = useState(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => onSnapshot(q(), (s) => setLista(s.docs.map((d) => ({ id: d.id, ...d.data() }))), () => setLista([])), deps);
  return lista;
}

/**
 * As vendas que ficaram sem forma de pagamento, uma a uma, com o botão de dizer qual foi.
 *
 * Antes isto era só um contador: "1 venda está sem forma de pagamento". Saber que existe e não
 * conseguir achar qual é pior que não saber — o dono fica com um buraco no caixa sem ter o que
 * fazer. Agora diz a mesa e a hora, e dá para consertar ali mesmo.
 */
function SemForma({ vendas }) {
  const lista = vendas || [];
  const { loja } = useTenant();
  const quem = useNomeDe(db, L(), loja);
  const [abrindo, setAbrindo] = useState("");
  const [salvando, setSalvando] = useState("");
  const [erro, setErro] = useState("");
  if (!lista.length) return null;

  async function dizer(venda, forma) {
    const c = correcaoDeForma(venda, forma);
    if (!c) return;
    setSalvando(c.id);
    setErro("");
    try {
      await updateDoc(doc(db, ...L(), "vendasDia", c.id), c.dados);
      registrar(c.registro);
      setAbrindo("");
    } catch {
      setErro("Não deu para salvar. Tente de novo.");
    } finally {
      setSalvando("");
    }
  }

  return (
    <div className="cx-semforma">
      <p className="fin-aviso">
        ⚠️ {lista.length === 1 ? "1 venda está" : `${lista.length} vendas estão`} sem forma de pagamento: não dá para
        saber se entrou na gaveta, no Pix ou no cartão.
      </p>
      <ul className="fin-lista">
        {lista.map((v, i) => (
          <li key={v.id || `${v.finalizadoEm}-${i}`}>
            <span>
              {descreverVenda(v)}
              {/* Quem abriu e quem fechou: numa conta sem forma de pagamento o nome vale mais que
                  o valor, porque alguém sabe se aquele dinheiro entrou. */}
              {abriuEFechou(v, quem) && <small style={{ display: "block", opacity: 0.7 }}>{abriuEFechou(v, quem)}</small>}
              {!podeCorrigir(v) && (
                <small style={{ display: "block", opacity: 0.7 }}>
                  Esta já entrou num dia encerrado: só dá para acertar no relatório daquele dia.
                </small>
              )}
            </span>
            <strong>{R(v.total)}</strong>
            {podeCorrigir(v) && (
              <button type="button" className="cx-dizer" disabled={salvando === v.id} onClick={() => setAbrindo(abrindo === v.id ? "" : v.id)}>
                {abrindo === v.id ? "Deixa" : "Dizer a forma"}
              </button>
            )}
            {abrindo === v.id && (
              <div className="cx-qualforma">
                {["Dinheiro", "Pix", "Débito", "Crédito"].map((f) => (
                  <button type="button" key={f} disabled={salvando === v.id} onClick={() => dizer(v, f)}>
                    {f}
                  </button>
                ))}
              </div>
            )}
          </li>
        ))}
      </ul>
      {erro && <p className="fin-aviso">{erro}</p>}
    </div>
  );
}

function Caixa() {
  const nomeLoja = useNomeLoja();
  const caixas = useLista(() => query(collection(db, ...L(), "caixas"), orderBy("abertoEm", "desc"), limit(40)), []);
  const movs = useLista(() => query(collection(db, ...L(), "caixaMov"), orderBy("em", "desc"), limit(300)), []);
  const hoje = useLista(() => collection(db, ...L(), "vendasDia"), []);
  const dias = useLista(() => query(collection(db, ...L(), "relatorioGerencial"), orderBy("criadoEm", "desc"), limit(15)), []);
  // Venda de antes de 27/12 não guardou quem fechou. O registro guardou: é de lá que vêm os nomes.
  const registro = useLista(() => query(collection(db, ...L(), "registro"), orderBy("em", "desc"), limit(1000)), []);
  const [verId, setVerId] = useState(null);
  const taxas = useTaxas();
  // Guarda só o id: assim a tela acompanha o caixa ao vivo e mostra a correção assim que ela é salva.
  const ver = verId ? (caixas || []).find((c) => c.id === verId) || null : null;
  const carregando = caixas === null || movs === null || hoje === null || dias === null;
  const aberto = (caixas || []).find((c) => c.status === "aberto") || null;
  const fechados = (caixas || []).filter((c) => c.status === "fechado");
  // Nomes já usados em turnos anteriores: viram sugestão na abertura, sem custar leitura nenhuma.
  const nomesConhecidos = [...new Set((caixas || []).map((c) => String(c.responsavel || "").trim()).filter(Boolean))].slice(0, 20);
  // Turnos no caixa: pedido de uma loja só, então fica atrás de chave (Central da Loja no Admin).
  const turnosLigado = useRecurso("turnos-caixa");
  // Os caixas de hoje, para a conferência do dia por turno.
  const diaDe = (iso) => (iso ? new Date(iso).toLocaleDateString("pt-BR") : "");
  const hojeChave = new Date().toLocaleDateString("pt-BR");
  const doDia = (caixas || []).filter((c) => diaDe(c.abertoEm) === hojeChave).slice().reverse();
  const somaDia = doDia.reduce(
    (t, c) => ({
      vendas: t.vendas + Number(c.resumo?.total || 0),
      diferenca: t.diferenca + Number(c.diferenca || 0),
    }),
    { vendas: 0, diferenca: 0 }
  );
  const [confirmaReabrir, setConfirmaReabrir] = useState(null);
  const [reabrindo, setReabrindo] = useState(false);
  const [erroReabrir, setErroReabrir] = useState("");

  // Fechou o caixa sem querer, ou contou errado o dinheiro da gaveta: devolve o caixa para aberto,
  // com as vendas e os lançamentos no lugar - nada é apagado, só a conferência do fechamento, que
  // vai ser refeita. Só o último fechado, e só enquanto não houver outro aberto, para a loja nunca
  // ficar com dois caixas abertos ao mesmo tempo.
  async function reabrirCaixa(c) {
    setReabrindo(true);
    setErroReabrir("");
    try {
      await updateDoc(doc(db, ...L(), "caixas", c.id), {
        status: "aberto",
        fechadoEm: null,
        fechadoPor: null,
        contado: null,
        esperado: null,
        diferenca: null,
        conferencia: null,
        retiradoNoFechamento: null,
        obs: null,
        resumo: null,
        resumoDia: null,
        reabertoEm: new Date().toISOString(),
        reabertoPor: String(auth.currentUser?.email || ""),
      });
      registrar({
        area: "dinheiro",
        acao: "Reabriu o caixa",
        texto: `O caixa fechado em ${hora(c.fechadoEm)} voltou a ficar aberto para refazer a conferência.`,
        valor: Number(c.resumo?.total || 0),
      });
      setConfirmaReabrir(null);
    } catch {
      setErroReabrir("Não foi possível reabrir o caixa. Tente de novo.");
    } finally {
      setReabrindo(false);
    }
  }

  return (
    <div className="container relatorio-page fin-page">
      <div className="no-print">
        <Link to="/config" className="voltar">← Voltar</Link>
        <div className="relatorio-filtros">
          <h1>Caixa</h1>
          <p>Dinheiro da gaveta: abra com o troco, registre retiradas e reforços e feche conferindo o que tem.</p>
        </div>
      </div>
      {carregando ? (
        <p className="fin-carregando"><span className="if-carrega" aria-hidden="true"><i /></span>Carregando…</p>
      ) : ver ? (
        <Fechamento caixa={ver} r={resumoCaixa(ver, completarPeloRegistro(vendasDoCaixa(ver, dias, hoje), registro || []), movs, taxas)} vendas={completarPeloRegistro(vendasDoCaixa(ver, dias, hoje), registro || [])} nomeLoja={nomeLoja} voltar={() => setVerId(null)} />
      ) : aberto ? (
        <Aberto caixa={aberto} r={resumoCaixa(aberto, completarPeloRegistro(vendasDoCaixa(aberto, dias, hoje), registro || []), movs, taxas)} vendas={completarPeloRegistro(vendasDoCaixa(aberto, dias, hoje), registro || [])} />
      ) : (
        <Abrir ultimo={fechados[0]} nomes={nomesConhecidos} />
      )}
      {turnosLigado && !carregando && !ver && doDia.length > 0 && (
        <div className="relatorio-documento no-print">
          <h2>Turnos de hoje</h2>
          <p className="fin-explica">Cada vez que o caixa é aberto e fechado vira um turno. Aqui dá para ver quanto cada pessoa fez e se bateu.</p>
          <ul className="fin-despesas cx-turnos">
            {doDia.map((c) => (
              <li key={c.id}>
                <div>
                  <strong>
                    {c.turno || "Turno"}
                    {c.responsavel ? ` · ${c.responsavel}` : ""}
                  </strong>
                  <small>
                    {hora(c.abertoEm)} {c.status === "aberto" ? "· aberto agora" : `até ${hora(c.fechadoEm)}`}
                    {c.status !== "aberto" && c.fechadoNome && c.fechadoNome !== c.responsavel ? ` · fechou ${c.fechadoNome}` : ""}
                    {c.status !== "aberto" ? ` · vendas ${R(c.resumo?.total || 0)} · na gaveta ${R(c.contado || 0)}` : ""}
                  </small>
                  {Array.isArray(c.checklistPendentes) && c.checklistPendentes.length > 0 && (
                    <small className="ck-pendente">
                      Checklist: faltou {c.checklistPendentes.join(", ")}
                      {c.checklistMotivo ? ` · motivo: ${c.checklistMotivo}` : ""}
                    </small>
                  )}
                </div>
                <span className={`fin-valor ${c.status === "aberto" ? "" : Number(c.diferenca) < 0 ? "fin-neg" : Number(c.diferenca) > 0 ? "fin-pos" : ""}`}>
                  {c.status === "aberto" ? "Em andamento" : Number(c.diferenca) === 0 ? "Bateu" : Number(c.diferenca) > 0 ? `Sobrou ${R(c.diferenca)}` : `Faltou ${R(-c.diferenca)}`}
                </span>
              </li>
            ))}
          </ul>
          <p className="cx-turnos-total">
            <span>Dia inteiro</span>
            <strong>
              {R(somaDia.vendas)} · {somaDia.diferenca === 0 ? "bateu" : somaDia.diferenca > 0 ? `sobrou ${R(somaDia.diferenca)}` : `faltou ${R(-somaDia.diferenca)}`}
            </strong>
          </p>
        </div>
      )}
      {!carregando && !ver && fechados.length > 0 && (
        <div className="relatorio-documento no-print">
          <h2>Caixas fechados</h2>
          <ul className="fin-despesas">
            {fechados.map((c) => (
              <li key={c.id}>
                <div>
                  <strong>{hora(c.abertoEm)} até {hora(c.fechadoEm)}</strong>
                  <small>
                    Vendas {R(c.resumo?.total || 0)} · na gaveta {R(c.contado || 0)}
                    {c.fechadoPor ? ` · ${c.fechadoPor}` : ""}
                  </small>
                </div>
                <span className={`fin-valor ${Number(c.diferenca) < 0 ? "fin-neg" : Number(c.diferenca) > 0 ? "fin-pos" : ""}`}>
                  {Number(c.diferenca) === 0 ? "Bateu" : Number(c.diferenca) > 0 ? `Sobrou ${R(c.diferenca)}` : `Faltou ${R(-c.diferenca)}`}
                </span>
                <button type="button" className="ins-btn" onClick={() => setVerId(c.id)}>Ver</button>
                {!aberto && c.id === fechados[0]?.id && (
                  <button type="button" className="ins-btn" onClick={() => { setErroReabrir(""); setConfirmaReabrir(c); }}>Reabrir</button>
                )}
              </li>
            ))}
          </ul>
          {erroReabrir && <p className="fin-dica" style={{ color: "var(--red)", fontWeight: 700 }}>{erroReabrir}</p>}
          {confirmaReabrir && (
            <div className="cx-reabrir">
              <h3>Reabrir o caixa de {hora(confirmaReabrir.fechadoEm)}?</h3>
              <p>
                O caixa volta a ficar aberto com as vendas e os lançamentos no lugar. Só a conferência do fechamento é
                desfeita: a contagem do dinheiro vai ser feita de novo, na hora de fechar.
              </p>
              <p className="cx-reabrir-aviso">
                O relatório já impresso deste fechamento deixa de valer. Imprima de novo depois de fechar outra vez.
              </p>
              <div className="cx-reabrir-acoes">
                <button type="button" className="ins-btn" onClick={() => setConfirmaReabrir(null)} disabled={reabrindo}>Cancelar</button>
                <button type="button" className="ins-btn cx-reabrir-ok" onClick={() => reabrirCaixa(confirmaReabrir)} disabled={reabrindo}>
                  {reabrindo ? "Reabrindo…" : "Reabrir o caixa"}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// Turno sugerido pela hora, só para o botão já vir marcado: quem abre o caixa pode trocar.
const turnoDaHora = () => {
  const h = new Date().getHours();
  return h < 12 ? "Manhã" : h < 17 ? "Tarde" : "Noite";
};

export function Abrir({ ultimo, onAberto, nomes = [] }) {
  const sugerido = ultimo ? Math.max(0, Number(ultimo.contado || 0) - Number(ultimo.retiradoNoFechamento || 0)) : 0;
  const [valor, setValor] = useState("");
  const turnos = useRecurso("turnos-caixa");
  const [turno, setTurno] = useState(turnoDaHora());
  const [responsavel, setResponsavel] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  async function abrir(e) {
    e.preventDefault();
    // O nome é obrigatório: é ele que separa um turno do outro quando a loja usa o mesmo aparelho.
    if (turnos && responsavel.trim().length < 2) return setErro("Escreva o nome de quem está abrindo o caixa.");
    setErro("");
    setSalvando(true);
    try {
      // Turno e responsável ficam no caixa, não no aparelho: duas pessoas que usam o mesmo notebook
      // continuam separadas na conferência do dia.
      const quemFica = responsavel.trim().slice(0, 40);
      await addDoc(collection(db, ...L(), "caixas"), { status: "aberto", abertoEm: new Date().toISOString(), abertoPor: quem(), turno, responsavel: quemFica, valorInicial: lerValor(valor), criadoEm: serverTimestamp() });
      registrar({
        area: "dinheiro",
        acao: "Abriu o caixa",
        texto: `Caixa aberto com R$ ${lerValor(valor).toFixed(2).replace(".", ",")} de troco · turno ${turno}${quemFica ? ` · ${quemFica}` : ""}`,
        valor: lerValor(valor),
      });
      onAberto?.();
    } catch {
      setErro("Não foi possível abrir. Confira a internet.");
      setSalvando(false);
    }
  }
  return (
    <form className="relatorio-documento fin-form" onSubmit={abrir}>
      <h2>Abrir o caixa do dia</h2>
      {ultimo && Date.now() - Date.parse(ultimo.fechadoEm || 0) < 12 * 3600000 && (
        <p className="fin-dica">✓ Caixa fechado às {new Date(ultimo.fechadoEm).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}. Terminou o expediente? Vá em <Link to="/config">Configurações → Encerrar o dia</Link>.</p>
      )}
      <p className="fin-explica">Conte o dinheiro que está na gaveta para começar (o troco).{sugerido > 0 ? ` No último fechamento ficaram ${R(sugerido)}.` : ""}</p>
      <div className="fin-campos">
        <label className="fin-largo">
          Troco na gaveta (R$)
          <input autoFocus inputMode="decimal" placeholder="0,00" value={valor} onChange={(e) => setValor(e.target.value)} />
        </label>
        {turnos && (
          <label className="fin-largo">
            Quem está abrindo o caixa
            <input list="cx-nomes" placeholder="Nome de quem assume o turno" value={responsavel} onChange={(e) => setResponsavel(e.target.value)} />
            <datalist id="cx-nomes">{nomes.map((n) => <option key={n} value={n} />)}</datalist>
          </label>
        )}
      </div>
      {turnos && (
        <div className="cx-turnos-escolha" role="group" aria-label="Turno">
          {["Manhã", "Tarde", "Noite"].map((t) => (
            <button key={t} type="button" className={`ins-btn${turno === t ? " ativo" : ""}`} onClick={() => setTurno(t)}>{t}</button>
          ))}
        </div>
      )}
      {erro && <p className="fin-erro">{erro}</p>}
      <button className="btn-verde" disabled={salvando}>{salvando ? <><span className="girando" aria-hidden="true" />Abrindo…</> : "Abrir caixa"}</button>
    </form>
  );
}

function Aberto({ caixa, r, vendas }) {
  const [mov, setMov] = useState(null); // "sangria" | "suprimento"
  const [fechar, setFechar] = useState(false);
  // Caixa que atravessou a noite: o formulário de abertura só aparece quando NÃO há caixa aberto,
  // então, com o de ontem em pé, de manhã ninguém é perguntado quem está assumindo e a tela segue
  // mostrando quem abriu no dia anterior. Aqui a tela diz isso e dá o caminho.
  const deOntem = (() => {
    const abriu = Date.parse(caixa.abertoEm || "");
    if (!Number.isFinite(abriu)) return false;
    const d = new Date(abriu);
    const h = new Date();
    return d.getFullYear() !== h.getFullYear() || d.getMonth() !== h.getMonth() || d.getDate() !== h.getDate();
  })();
  return (
    <>
      <div className="relatorio-documento">
        {deOntem && (
          <div className="cx-de-ontem">
            <strong>Este caixa foi aberto em {hora(caixa.abertoEm)}{caixa.responsavel ? `, por ${caixa.responsavel}` : ""}</strong>
            <span>
              O caixa daquele dia não foi fechado, então o sistema não pediu o nome de quem está
              assumindo hoje. Feche este para abrir o de hoje e pôr o seu nome.
            </span>
            <button type="button" className="btn-verde" onClick={() => setFechar(true)}>Fechar este e abrir o de hoje</button>
          </div>
        )}
        <div className="cx-topo">
          <span className="cx-status">● Caixa aberto</span>
          <small>desde {hora(caixa.abertoEm)}{caixa.abertoPor ? ` · ${caixa.abertoPor}` : ""}</small>
        </div>
        <div className="fin-conta">
          <Linha nome="Troco inicial" valor={r.inicial} />
          <Linha nome="Vendas em dinheiro" valor={r.dinheiro} />
          {r.suprimentos > 0 && <Linha nome="Reforço de troco (suprimento)" valor={r.suprimentos} />}
          {r.sangrias > 0 && <Linha nome="Retiradas da gaveta (sangria)" valor={-r.sangrias} />}
          <Linha nome="Tem que ter na gaveta" valor={r.esperado} total />
        </div>
        <div className="ins-modal-botoes cx-botoes">
          <button type="button" className="ins-btn" onClick={() => setMov("sangria")}>− Sangria (retirar)</button>
          <button type="button" className="ins-btn entrada" onClick={() => setMov("suprimento")}>+ Suprimento (troco)</button>
        </div>
      </div>
      <div className="relatorio-documento">
        <h2>Tem que ter em cada lugar</h2>
        <p className="fin-explica">{r.pedidos} {r.pedidos === 1 ? "pedido fechado" : "pedidos fechados"} desde a abertura · vendas {R(r.total)}.</p>
        <TabelaFormas r={r} />
        <SemForma vendas={r.semFormaVendas} />
        <LinhasTaxas servico={r.servico} cover={r.cover} />
        {r.movimentos.length > 0 && (
          <>
            <h3 className="cx-sub">Sangrias e suprimentos</h3>
            <ul className="fin-lista">
              {r.movimentos.map((m) => (
                <li key={m.id}><span>{hora(m.em)} · {m.tipo === "sangria" ? `Sangria${m.origem && m.origem !== "Dinheiro" ? ` (${m.origem})` : ""}` : "Reforço"}{m.motivo ? ` · ${m.motivo}` : ""}</span><strong className={m.tipo === "sangria" ? "fin-neg" : "fin-pos"}>{m.tipo === "sangria" ? "− " : "+ "}R$ {fmt(m.valor)}</strong></li>
              ))}
            </ul>
          </>
        )}
        <button type="button" className="btn-verde cx-fechar" onClick={() => setFechar(true)}>Fechar caixa</button>
      </div>
      <VendasDoDia vendas={vendas} />
      {mov && <Movimento caixa={caixa} tipo={mov} r={r} fechar={() => setMov(null)} />}
      {fechar && <Fechar caixa={caixa} r={r} vendas={vendas} cancelar={() => setFechar(false)} />}
    </>
  );
}

/**
 * As vendas já finalizadas de hoje, uma a uma, com cancelamento para o dono. Cancelar apaga a venda
 * de vendasDia, e com isso o caixa, o fechamento e os relatórios saem certos sozinhos — sem precisar
 * corrigir valor por valor depois. Só entram as vendas de hoje: dia já encerrado não tem mais volta.
 */
function VendasDoDia({ vendas }) {
  const { loja } = useTenant();
  const quemCurto = useNomeDe(db, L(), loja);
  const souDono = useSouDono();
  const [pedirSenha, janelaSenha] = useComSenha();
  const [aberta, setAberta] = useState(false);
  const [confirmar, setConfirmar] = useState(null);
  const lista = (vendas || []).filter((v) => v.id).sort((a, b) => String(b.finalizadoEm || "").localeCompare(String(a.finalizadoEm || "")));
  if (!souDono || !lista.length) return null;

  async function cancelar(v) {
    setConfirmar(null);
    try {
      await deleteDoc(doc(db, ...L(), "vendasDia", v.id));
    } catch {
      // A venda continua lá: não registrar um cancelamento que não aconteceu.
      avisarErro("Não foi possível cancelar a venda. Confira a internet e tente de novo.");
      return;
    }
    registrar({
      area: "pedidos",
      acao: "Cancelou venda",
      texto: `${v.titulo || "Venda"}${v.cliente ? ` (${v.cliente})` : ""} · R$ ${fmt(v.total)}`,
      valor: -Number(v.total || 0),
      motivo: "Lançamento errado, cancelado pelo dono antes do fechamento",
      detalhes: (v.itens || []).map((i) => `${i.qtd || 1}x ${i.nome || ""}`),
    });
  }

  return (
    <div className="relatorio-documento no-print">
      <h2>Vendas de hoje</h2>
      <p className="fin-explica">Lançou errado? Cancele a venda aqui e o caixa se refaz sozinho.</p>
      {!aberta ? (
        <button type="button" className="ins-btn" onClick={() => setAberta(true)}>Ver as {lista.length} vendas</button>
      ) : (
        <>
          <ul className="fin-despesas">
            {lista.map((v) => (
              <li key={v.id}>
                <div>
                  <strong>{v.titulo || "Venda"}{v.cliente ? ` · ${v.cliente}` : ""}</strong>
                  <small>
                    {hora(v.finalizadoEm)}
                    {v.totalItens ? ` · ${v.totalItens} ${v.totalItens === 1 ? "item" : "itens"}` : ""}
                    {v.formaPagamento ? ` · ${v.formaPagamento}` : ""}
                  </small>
                  {/* "Quem atendeu a mesa 7?" é pergunta de balcão, com o cliente esperando: tem
                      que estar na linha da venda, não só no relatório por funcionário. */}
                  {textoQuemAtendeu(v, quemCurto) && <small>👤 {textoQuemAtendeu(v, quemCurto)}</small>}
                </div>
                <span className="fin-valor">{R(Number(v.total || 0))}</span>
                {confirmar === v.id ? (
                  <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
                    <button type="button" className="ins-btn" style={{ color: "var(--red, #dc2626)", fontWeight: 700 }} onClick={() => cancelar(v)}>Cancelar venda</button>
                    <button type="button" className="ins-btn" onClick={() => setConfirmar(null)}>Não</button>
                  </span>
                ) : (
                  <button type="button" className="ins-btn" onClick={() => pedirSenha(() => setConfirmar(v.id))}>🗑 Cancelar</button>
                )}
              </li>
            ))}
          </ul>
          <button type="button" className="ins-btn" onClick={() => setAberta(false)}>Esconder</button>
        </>
      )}
      {janelaSenha}
    </div>
  );
}

export function Movimento({ caixa, tipo, fechar, r = null }) {
  const [valor, setValor] = useState("");
  const [origem, setOrigem] = useState("Dinheiro");
  const tem = r ? disponivelParaTirar(r) : null;
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState("");
  async function salvar(e) {
    e.preventDefault();
    const v = lerValor(valor);
    if (!v) return setErro("Informe o valor.");
    if (!motivo.trim()) return setErro("Escreva o motivo.");
    if (tipo === "sangria" && tem && v > tem[origem]) return setErro(`Não dá para tirar R$ ${fmt(v)}: ${origem === "Dinheiro" ? "na gaveta" : origem === "Pix" ? "no Pix" : "na maquininha"} tem R$ ${fmt(tem[origem])}.`);
    try {
      await addDoc(collection(db, ...L(), "caixaMov"), { caixaId: caixa.id, tipo, valor: v, ...(tipo === "sangria" ? { origem } : {}), motivo: motivo.trim().slice(0, 100), em: new Date().toISOString(), por: quem(), criadoEm: serverTimestamp() });
      registrar({ area: "dinheiro", acao: tipo === "sangria" ? "Sangria" : "Suprimento", texto: tipo === "sangria" ? `Tirou R$ ${v.toFixed(2).replace(".", ",")} ${origem === "Dinheiro" ? "da gaveta" : origem === "Pix" ? "do Pix" : "da maquininha"}` : `Pôs R$ ${v.toFixed(2).replace(".", ",")} na gaveta`, valor: tipo === "sangria" ? -v : v, motivo: motivo.trim() });
      fechar();
    } catch {
      setErro("Não foi possível salvar. Confira a internet.");
    }
  }
  return (
    <div className="ins-modal" role="dialog" aria-modal="true" aria-label={tipo === "sangria" ? "Sangria" : "Suprimento"} onClick={fechar}>
      <form className="ins-modal-caixa" onClick={(e) => e.stopPropagation()} onSubmit={salvar}>
        <h2>{tipo === "sangria" ? "Sangria: tirar dinheiro da gaveta" : "Reforço: pôr dinheiro na gaveta"}</h2>
        {tipo === "sangria" && (
          <div className="cx-origem" role="radiogroup" aria-label="De onde saiu">
            {[["Dinheiro", "Gaveta"], ["Pix", "Pix"], ["Maquininha", "Maquininha"]].map(([id, nome]) => (
              <button type="button" key={id} role="radio" aria-checked={origem === id} className={origem === id ? "on" : ""} onClick={() => { setOrigem(id); setErro(""); }}>
                <b>{nome}</b>
                {tem && <small>tem R$ {fmt(tem[id])}</small>}
              </button>
            ))}
          </div>
        )}
        <div className="fin-campos">
          <label>
            Valor (R$)
            <input autoFocus inputMode="decimal" placeholder="0,00" value={valor} onChange={(e) => setValor(e.target.value)} />
          </label>
          <label>
            Motivo
            <input required placeholder={tipo === "sangria" ? "Ex.: guardar no cofre, pagar o gás" : "Ex.: troco do banco"} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
          </label>
        </div>
        {erro && <p className="fin-erro">{erro}</p>}
        <div className="ins-modal-botoes">
          <button type="button" className="ins-btn" onClick={fechar}>Cancelar</button>
          <button className="btn-verde">Salvar</button>
        </div>
      </form>
    </div>
  );
}

function Fechar({ caixa, r, vendas, cancelar }) {
  const configImpressora = useConfigImpressora();
  const [comRelatorio, setComRelatorio] = useState(true);
  const [conf, setConf] = useState({}); // { Dinheiro: "75,00", Pix: "...", ... }
  const [fica, setFica] = useState("");
  const [obs, setObs] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  // Quem fecha pode não ser quem abriu (troca de turno, a dona fecha pela moça). O nome fica no
  // caixa, não no aparelho: dois turnos no mesmo notebook continuam separados.
  const turnos = useRecurso("turnos-caixa");
  // Começa VAZIO de propósito. Vinha preenchido com quem abriu, e aí ninguém digitava nada: o
  // fechamento saía no nome da pessoa anterior sempre que a troca de turno passava batida. Quem
  // abriu fica a um toque, para o caso comum de ser a mesma pessoa.
  const [fechaNome, setFechaNome] = useState("");
  // Checklist de fim de turno: a dona cadastra os itens em Configurações. Uma leitura por
  // fechamento, que acontece uma ou duas vezes por dia.
  const checklistLigado = useRecurso("checklist-caixa");
  const [checklist, setChecklist] = useState([]);
  const [marcados, setMarcados] = useState({});
  const [motivo, setMotivo] = useState("");
  useEffect(() => {
    if (!checklistLigado) return;
    getDoc(docChecklist())
      .then((d) => setChecklist(Array.isArray(d.data()?.itens) ? d.data().itens.map(String).filter(Boolean) : []))
      .catch(() => setChecklist([]));
  }, [checklistLigado]);
  const pendentes = checklist.filter((t) => !marcados[t]);
  const linhas = r.formas.filter((f) => f.nome === "Dinheiro" || f.vendido > 0);
  const valorDe = (f) => (conf[f.nome] === undefined || conf[f.nome] === "" ? null : lerValor(conf[f.nome]));
  const difDe = (f) => (valorDe(f) === null ? null : Math.round((valorDe(f) - f.temQueTer) * 100) / 100);
  const dinheiro = linhas.find((f) => f.nome === "Dinheiro");
  const c = valorDe(dinheiro);
  async function confirmar(e) {
    e.preventDefault();
    if (c === null) return setErro("Conte o dinheiro da gaveta e informe o valor.");
    if (turnos && fechaNome.trim().length < 2) return setErro("Escreva o nome de quem está fechando o caixa.");
    // Pode fechar com item pendente, desde que diga por quê: fica registrado para a dona ver depois.
    if (pendentes.length > 0 && motivo.trim().length < 3)
      return setErro(`Faltou marcar ${pendentes.length === 1 ? "um item" : `${pendentes.length} itens`} do checklist. Escreva o motivo para poder fechar.`);
    setSalvando(true);
    try {
      const deixar = fica === "" ? c : Math.min(c, lerValor(fica));
      const conferencia = {};
      linhas.forEach((f) => {
        conferencia[f.nome] = { temQueTer: f.temQueTer, conferido: valorDe(f), diferenca: difDe(f) };
      });
      // O relatório sai já no toque (antes de gravar), para o aparelho não bloquear a impressão.
      if (comRelatorio && configImpressora.habilitada) {
        imprimirRelatorioCaixa(caixa, r, vendas, configImpressora, { fica: deixar, conferencia, fechadoEm: new Date().toISOString(), fechadoPor: quem(), obs: obs.trim() }).catch(() => {});
      }
      const resumoDia = calcularResumoDia(vendas || []);
      await updateDoc(doc(db, ...L(), "caixas", caixa.id), {
        status: "fechado",
        fechadoEm: new Date().toISOString(),
        fechadoPor: quem(),
        fechadoNome: fechaNome.trim().slice(0, 40),
        contado: c,
        esperado: r.esperado,
        diferenca: difDe(dinheiro),
        conferencia,
        retiradoNoFechamento: Math.round((c - deixar) * 100) / 100,
        obs: obs.trim().slice(0, 200),
        checklist: checklist.map((t) => ({ item: t, feito: !!marcados[t] })),
        checklistPendentes: pendentes,
        checklistMotivo: pendentes.length ? motivo.trim().slice(0, 200) : "",
        resumo: { total: r.total, pedidos: r.pedidos, formas: r.formas, inicial: r.inicial, dinheiro: r.dinheiro, suprimentos: r.suprimentos, sangrias: r.sangrias, caiNaConta: r.caiNaConta, semForma: r.semForma },
        resumoDia,
      });
      const dif = difDe(dinheiro);
      registrar({
        area: "dinheiro",
        acao: "Fechou o caixa",
        texto: `Vendeu R$ ${Number(r.total || 0).toFixed(2).replace(".", ",")} em ${r.pedidos} pedidos · gaveta: tinha que ter R$ ${Number(r.esperado || 0).toFixed(2).replace(".", ",")}, contou R$ ${c.toFixed(2).replace(".", ",")}${dif ? ` (${dif > 0 ? "sobrou" : "faltou"} R$ ${Math.abs(dif).toFixed(2).replace(".", ",")})` : " (bateu)"}`,
        valor: r.total,
        motivo: obs.trim() || (dif ? "diferença sem explicação" : ""),
        detalhes: linhas.map((f) => `${f.nome}: tinha que ter R$ ${Number(f.temQueTer || 0).toFixed(2).replace(".", ",")}${valorDe(f) !== null ? ` · conferido R$ ${Number(valorDe(f)).toFixed(2).replace(".", ",")}` : ""}`),
      });
    } catch {
      setErro("Não foi possível fechar. Confira a internet.");
      setSalvando(false);
    }
  }
  return (
    <div className="ins-modal" role="dialog" aria-modal="true" aria-label="Fechar caixa" onClick={cancelar}>
      <form className="ins-modal-caixa" onClick={(e) => e.stopPropagation()} onSubmit={confirmar}>
        <h2>Fechar o caixa</h2>
        <p className="fin-explica">Conte o dinheiro da gaveta e confira o Pix no banco e o cartão no relatório da maquininha.</p>
        <div className="cx-conf">
          {linhas.map((f) => {
            const d = difDe(f);
            return (
              <div key={f.nome} className="cx-conf-linha">
                <label>
                  <span>
                    {f.nome === "Dinheiro" ? "Dinheiro contado na gaveta" : `${f.nome} ${f.onde ? `(${f.onde})` : ""}`}
                    <small>Tem que ter {R(f.temQueTer)}</small>
                  </span>
                  <input
                    autoFocus={f.nome === "Dinheiro"}
                    inputMode="decimal"
                    placeholder={f.nome === "Dinheiro" ? "0,00" : "opcional"}
                    aria-label={f.nome === "Dinheiro" ? "Dinheiro contado (R$)" : `${f.nome} conferido (R$)`}
                    value={conf[f.nome] ?? ""}
                    onChange={(e) => setConf({ ...conf, [f.nome]: e.target.value })}
                  />
                </label>
                {d !== null && <span className={`cx-dif-mini ${d === 0 ? "ok" : d > 0 ? "sobra" : "falta"}`}>{d === 0 ? "✓ Bateu" : d > 0 ? `Sobrando ${R(d)}` : `Faltando ${R(-d)}`}</span>}
              </div>
            );
          })}
        </div>
        <div className="fin-campos">
          <label>
            Fica na gaveta para amanhã (R$)
            <input inputMode="decimal" placeholder="Tudo" value={fica} onChange={(e) => setFica(e.target.value)} />
          </label>
          {turnos && (
            <label>
              Quem está fechando o caixa
              <input placeholder="Nome de quem confere e fecha" value={fechaNome} onChange={(e) => setFechaNome(e.target.value)} />
              {caixa.responsavel && fechaNome.trim() !== String(caixa.responsavel).trim() && (
                <button type="button" className="cx-mesmo-nome" onClick={() => setFechaNome(String(caixa.responsavel))}>
                  Sou {caixa.responsavel}, que abriu
                </button>
              )}
            </label>
          )}
          <label>
            Observação (opcional)
            <input placeholder="Ex.: troco errado na mesa 4" value={obs} onChange={(e) => setObs(e.target.value)} />
          </label>
        </div>
        {checklist.length > 0 && (
          <div className="ck-fechar">
            <h3>Antes de fechar o turno</h3>
            <ul>
              {checklist.map((t) => (
                <li key={t}>
                  <label>
                    <input type="checkbox" checked={!!marcados[t]} onChange={(e) => setMarcados({ ...marcados, [t]: e.target.checked })} />
                    <span>{t}</span>
                  </label>
                </li>
              ))}
            </ul>
            {pendentes.length > 0 && (
              <label className="ck-motivo">
                Faltou marcar {pendentes.length === 1 ? "1 item" : `${pendentes.length} itens`}. Por quê?
                <input placeholder="Ex.: a maquininha fica com o turno da noite" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
              </label>
            )}
          </div>
        )}
        {configImpressora.habilitada && (
          <label className="cx-imprimir">
            <input type="checkbox" checked={comRelatorio} onChange={(e) => setComRelatorio(e.target.checked)} />
            Imprimir o relatório do caixa
          </label>
        )}
        {erro && <p className="fin-erro">{erro}</p>}
        <div className="ins-modal-botoes">
          <button type="button" className="ins-btn" onClick={cancelar}>Cancelar</button>
          <button className="btn-verde" disabled={salvando}>{salvando ? <><span className="girando" aria-hidden="true" />Fechando…</> : "Confirmar fechamento"}</button>
        </div>
      </form>
    </div>
  );
}

/** Cada forma de pagamento num cartão: vendido, quanto tem que ter (e onde), quanto cai na conta e a conferência. */
function TabelaFormas({ r, conferencia }) {
  return (
    <ul className="cx-qualforma">
      {r.formas.map((f) => {
        const c = conferencia?.[f.nome];
        const d = c?.diferenca;
        const conferido = c && c.conferido !== null && c.conferido !== undefined;
        return (
          <li key={f.nome} className="cx-forma">
            <div className="cx-forma-topo">
              <strong>{f.nome}</strong>
              <span>Tem que ter {f.onde ? `${f.onde} ` : ""}<b>{R(f.temQueTer ?? f.valor)}</b></span>
            </div>
            <small>
              Vendido {R(f.vendido ?? f.valor)}
              {f.taxa > 0 ? ` · taxa da maquininha − ${R(f.taxa)} · cai na conta ${R(f.caiNaConta)}` : ""}
              {f.nome === "Dinheiro" && (f.temQueTer ?? 0) !== (f.vendido ?? 0) ? " · com troco, suprimentos e sangrias" : ""}
            </small>
            {conferencia && (
              <p className={`cx-forma-conf ${!conferido ? "" : d === 0 ? "ok" : d > 0 ? "sobra" : "falta"}`}>
                {!conferido ? "Não conferido" : `Conferido ${R(c.conferido)} · ${d === 0 ? "✓ Bateu" : d > 0 ? `Sobrou ${R(d)}` : `Faltou ${R(-d)}`}`}
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Fechamento({ caixa, r, vendas, nomeLoja, voltar }) {
  const res = caixa.resumo || r;
  const configImpressora = useConfigImpressora();
  const [editando, setEditando] = useState(false);
  const [formasEdit, setFormasEdit] = useState([]);
  // A dona digitou na forma que recebia a diferença: o valor dela passa a ser o que ela escreveu.
  const [ajusteManual, setAjusteManual] = useState(false);
  const [produtosEdit, setProdutosEdit] = useState([]);
  const [formaAjuste, setFormaAjuste] = useState("");
  const [regHistorico, setRegHistorico] = useState(null);
  // Sangria que foi feita no dia e ninguém lançou na hora. Entra como um movimento novo daquele
  // caixa, com motivo: não apaga nem reescreve nada do que já estava lançado.
  const [sangriaValor, setSangriaValor] = useState("");
  const [sangriaMotivo, setSangriaMotivo] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");

  const paraEditar = (lista) =>
    (lista || []).filter((p) => p.qtd > 0).sort((a, b) => b.total - a.total).map((p) => ({
      nome: p.nome,
      qtdEdit: String(p.qtd),
      unitEdit: String(Math.round((p.total / p.qtd) * 100) / 100),
      totalEdit: String(p.total),
    }));

  function abrirEdicao() {
    setErro("");
    const formas = (res.formas || []).map((f) => ({ ...f, vendidoEdit: String(f.vendido ?? f.valor ?? 0) }));
    setFormasEdit(formas);
    // A diferença cai sozinha na forma que mais vendeu, que é onde o lançamento errado entrou.
    setFormaAjuste(formas.reduce((a, b) => (num(b.vendidoEdit) > num(a?.vendidoEdit ?? "-1") ? b : a), null)?.nome || "");
    setProdutosEdit(paraEditar(caixa.resumoDia?.produtos));
    getDocs(query(collection(db, ...L(), "historicoDias"), orderBy("criadoEm", "desc"), limit(1)))
      .then((snap) => {
        if (snap.empty) return;
        const d = snap.docs[0];
        const data = d.data();
        setRegHistorico({ id: d.id, ...data });
        setProdutosEdit((atual) => (atual.length ? atual : paraEditar(data.produtos)));
      })
      .catch(() => {});
    setSangriaValor("");
    setSangriaMotivo("");
    setEditando(true);
  }

  // Mexeu na quantidade ou no preço: o total da linha se refaz. Mexeu no total: o preço se refaz.
  function mudarProduto(i, campo, valor) {
    setProdutosEdit((prev) => prev.map((p, j) => {
      if (j !== i) return p;
      const n = { ...p, [campo]: valor };
      const q = parseInt(n.qtdEdit, 10) || 0;
      if (campo === "totalEdit") n.unitEdit = q ? String(Math.round((num(n.totalEdit) / q) * 100) / 100) : n.unitEdit;
      else n.totalEdit = String(Math.round(q * num(n.unitEdit) * 100) / 100);
      return n;
    }));
  }

  const totalProdutos = produtosEdit.reduce((s, p) => s + num(p.totalEdit), 0);
  const itensTotal = produtosEdit.reduce((s, p) => s + (parseInt(p.qtdEdit, 10) || 0), 0);
  const outrasFormas = formasEdit.filter((f) => f.nome !== formaAjuste).reduce((s, f) => s + num(f.vendidoEdit), 0);
  const valorAjuste = Math.round((totalProdutos - outrasFormas) * 100) / 100;
  const valorDaForma = (f) =>
    f.nome === formaAjuste && !ajusteManual ? valorAjuste : Math.round(num(f.vendidoEdit) * 100) / 100;
  // Depois que a dona digita na forma que recebia a diferença, ninguém mais absorve a sobra:
  // a tela passa a dizer quanto falta ou quanto passou, em vez de esconder o erro.
  const sobraFormas = ajusteManual ? diferencaDasFormas(totalProdutos, formasEdit.map(valorDaForma)) : 0;
  const avisoFormas = textoDiferenca(sobraFormas, formaAjuste);

  async function salvarCorrecao() {
    setSalvando(true);
    setErro("");
    try {
      const produtosCorrigidos = produtosEdit
        .map((p) => ({ nome: p.nome, qtd: parseInt(p.qtdEdit, 10) || 0, total: Math.round(num(p.totalEdit) * 100) / 100 }))
        .filter((p) => p.qtd > 0)
        .sort((a, b) => b.total - a.total);
      const total = Math.round(totalProdutos * 100) / 100;
      const formasCorrigidas = formasEdit.map((f) => {
        const { vendidoEdit, ...limpo } = f;
        const v = valorDaForma(f);
        return { ...limpo, vendido: v, valor: v, temQueTer: v, caiNaConta: v };
      });
      const pedidos = Number(res.pedidos || caixa.resumoDia?.pedidos || 0);
      // O relatório impresso lê de resumoDia (vendasDia já foi apagada no encerramento do dia),
      // então a correção precisa chegar lá também, senão reimprime o valor errado.
      await updateDoc(doc(db, ...L(), "caixas", caixa.id), {
        "resumo.formas": formasCorrigidas,
        "resumo.total": total,
        ...(caixa.resumoDia ? {
          "resumoDia.total": total,
          "resumoDia.itens": itensTotal,
          "resumoDia.ticket": pedidos ? Math.round((total / pedidos) * 100) / 100 : 0,
          "resumoDia.formas": formasCorrigidas.map((f) => ({ forma: f.nome, valor: f.vendido })),
          ...(produtosCorrigidos.length ? { "resumoDia.produtos": produtosCorrigidos } : {}),
        } : {}),
        corrigidoEm: new Date().toISOString(),
      });
      if (regHistorico && produtosCorrigidos.length) {
        await updateDoc(doc(db, ...L(), "historicoDias", regHistorico.id), {
          produtos: produtosCorrigidos,
          totalVendido: total,
          totalItens: itensTotal,
          corrigidoEm: new Date().toISOString(),
        });
      }
      registrar({ area: "dinheiro", acao: "Corrigiu caixa fechado", texto: `Total ajustado para R$ ${fmt(total)}` });
      // A sangria esquecida vira um movimento do mesmo caixa, igual ao que o botão de sangria
      // grava no dia. O horário é o do fechamento daquele caixa, não o de agora, senão ela cairia
      // no dia errado na conferência.
      const vSangria = Math.round(num(sangriaValor) * 100) / 100;
      if (vSangria > 0) {
        const quando = caixa.fechadoEm || caixa.abertoEm || new Date().toISOString();
        await addDoc(collection(db, ...L(), "caixaMov"), {
          caixaId: caixa.id,
          tipo: "sangria",
          valor: vSangria,
          origem: "Dinheiro",
          motivo: sangriaMotivo.trim().slice(0, 100),
          em: quando,
          lancadaDepois: true,
          por: quem(),
          criadoEm: serverTimestamp(),
        });
        registrar({
          area: "dinheiro",
          acao: "Sangria lançada depois",
          texto: `Tirou R$ ${vSangria.toFixed(2).replace(".", ",")} da gaveta, lançado na correção do caixa`,
          valor: -vSangria,
          motivo: sangriaMotivo.trim(),
        });
      }
      setEditando(false);
    } catch (e) {
      setErro("Erro ao salvar: " + e.message);
    } finally {
      setSalvando(false);
    }
  }

  if (editando) {
    return (
      <div className="relatorio-documento">
        <div className="relatorio-cabecalho">
          <div><span>Corrigir fechamento</span><h1>{nomeLoja || "Caixa"}</h1></div>
        </div>
        {produtosEdit.length > 0 && (
          <div className="relatorio-secao">
            <h2>Produtos</h2>
            <p style={{ fontSize: 13, color: "var(--muted)", marginBottom: 12 }}>Mude a quantidade ou o preço de cada um: o valor se refaz sozinho.</p>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ color: "var(--muted)", borderBottom: "1px solid var(--border)" }}>
                  <th style={{ textAlign: "left", paddingBottom: 6 }}>Produto</th>
                  <th style={{ textAlign: "center", paddingBottom: 6, width: 52 }}>Qtd</th>
                  <th style={{ textAlign: "right", paddingBottom: 6, width: 74 }}>Preço</th>
                  <th style={{ textAlign: "right", paddingBottom: 6, width: 86 }}>Valor</th>
                </tr>
              </thead>
              <tbody>
                {produtosEdit.map((p, i) => (
                  <tr key={p.nome} style={{ borderBottom: "1px solid var(--border)" }}>
                    <td style={{ padding: "7px 8px 7px 0" }}>{p.nome}</td>
                    <td style={{ padding: "7px 0", textAlign: "center" }}>
                      <input type="text" inputMode="numeric" aria-label={`Quantidade de ${p.nome}`} value={p.qtdEdit}
                        onChange={(e) => mudarProduto(i, "qtdEdit", e.target.value)}
                        style={{ width: 48, textAlign: "center", background: "var(--card2)", border: "1px solid var(--border)", color: "var(--text)", borderRadius: 6, padding: "4px 4px", fontSize: 13 }} />
                    </td>
                    <td style={{ padding: "7px 0", textAlign: "right" }}>
                      <input type="text" inputMode="decimal" aria-label={`Preço de ${p.nome}`} value={p.unitEdit}
                        onChange={(e) => mudarProduto(i, "unitEdit", e.target.value)}
                        style={{ width: 68, textAlign: "right", background: "var(--card2)", border: "1px solid var(--border)", color: "var(--text)", borderRadius: 6, padding: "4px 6px", fontSize: 13 }} />
                    </td>
                    <td style={{ padding: "7px 0", textAlign: "right" }}>
                      <input type="text" inputMode="decimal" aria-label={`Valor de ${p.nome}`} value={p.totalEdit}
                        onChange={(e) => mudarProduto(i, "totalEdit", e.target.value)}
                        style={{ width: 80, textAlign: "right", background: "var(--card2)", border: "1px solid var(--border)", color: "var(--text)", borderRadius: 6, padding: "4px 6px", fontSize: 13 }} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div style={{ display: "flex", justifyContent: "space-between", padding: "12px 0", fontWeight: 700, fontSize: 16, borderTop: "2px solid var(--border)" }}>
              <span>Total vendido</span>
              <span style={{ color: "var(--green)" }}>R$ {fmt(totalProdutos)}</span>
            </div>
            <p style={{ fontSize: 13, color: "var(--muted)", margin: 0 }}>{itensTotal} itens vendidos</p>
          </div>
        )}
        <div className="relatorio-secao">
          <h2>Formas de pagamento</h2>
          <p style={{ fontSize: 13, color: "var(--muted)", marginBottom: 12 }}>
            Pode corrigir qualquer uma. A diferença desce sozinha em <strong>{formaAjuste || "—"}</strong> até você digitar nela; toque em outra forma para a diferença cair lá.
          </p>
          <ul className="cx-qualforma">
            {formasEdit.map((f, i) => {
              const ajuste = f.nome === formaAjuste;
              return (
                <li key={f.nome} className="cx-forma">
                  <div className="cx-forma-topo">
                    <button type="button" onClick={() => {
                      // A forma que deixa de receber a diferença fica com o valor que estava nela.
                      setFormasEdit((prev) => trocarAjuste(prev, formaAjuste, f.nome, valorAjuste));
                      setFormaAjuste(f.nome);
                      setAjusteManual(false);
                    }}
                      style={{ background: "none", border: "none", padding: 0, font: "inherit", fontWeight: 700, color: ajuste ? "var(--green)" : "var(--text)", cursor: "pointer" }}>
                      {ajuste ? "● " : "○ "}{f.nome}
                    </button>
                    <input type="text" inputMode="decimal" aria-label={`Valor em ${f.nome}`}
                      value={ajuste && !ajusteManual ? fmt(valorAjuste) : f.vendidoEdit}
                      onChange={(e) => {
                        if (ajuste) setAjusteManual(true);
                        setFormasEdit((prev) => prev.map((x, j) => (j === i ? { ...x, vendidoEdit: e.target.value } : x)));
                      }}
                      style={{ width: 110, textAlign: "right", background: "var(--card2)", border: `1px solid ${ajuste && !ajusteManual ? "var(--green)" : "var(--border)"}`, color: ajuste && !ajusteManual ? "var(--green)" : "var(--text)", borderRadius: 6, padding: "4px 8px", fontSize: 14, fontWeight: ajuste && !ajusteManual ? 700 : 400 }} />
                  </div>
                </li>
              );
            })}
          </ul>
          {!ajusteManual && valorAjuste < 0 && (
            <p style={{ color: "var(--red)", fontSize: 13 }}>
              As outras formas já passam do total. Baixe alguma delas ou escolha outra forma para receber a diferença.
            </p>
          )}
          {avisoFormas && (
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
              <p style={{ color: "var(--red)", fontSize: 13, margin: 0 }}>{avisoFormas}</p>
              <button type="button" onClick={() => setAjusteManual(false)}
                style={{ background: "var(--card2)", border: "1px solid var(--border)", color: "var(--text)", borderRadius: 6, padding: "4px 10px", fontSize: 13, cursor: "pointer" }}>
                Voltar ao automático
              </button>
            </div>
          )}
        </div>
        <div className="relatorio-secao">
          <h2>Dinheiro que saiu da gaveta</h2>
          <p style={{ fontSize: 13, color: "var(--muted)", marginBottom: 12 }}>
            Sangria que foi feita no dia e ninguém lançou na hora. Entra como retirada daquele caixa,
            com motivo, e some do que tinha que ter na gaveta. Deixe em branco se não teve.
          </p>
          <div className="fin-campos">
            <label className="fin-largo">
              Valor retirado (R$)
              <input inputMode="decimal" placeholder="0,00" value={sangriaValor} onChange={(e) => setSangriaValor(e.target.value)} />
            </label>
            <label className="fin-largo">
              Por quê
              <input placeholder="Ex.: guardado no cofre, pagou o gás" value={sangriaMotivo} onChange={(e) => setSangriaMotivo(e.target.value)} />
            </label>
          </div>
        </div>
        {erro && <p style={{ color: "var(--red)", padding: "0 0 12px", fontSize: 14 }}>{erro}</p>}
        <div className="ins-modal-botoes no-print">
          <button type="button" className="ins-btn" onClick={() => setEditando(false)}>Cancelar</button>
          <button type="button" className="btn-verde" onClick={salvarCorrecao} disabled={salvando}>
            {salvando ? "Salvando…" : "✓ Salvar correção"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="relatorio-documento">
      <div className="relatorio-cabecalho">
        <div>
          <span>Fechamento de caixa{caixa.corrigidoEm ? " · corrigido" : ""}</span>
          <h1>{nomeLoja || "Caixa"}</h1>
          <p>{hora(caixa.abertoEm)} até {hora(caixa.fechadoEm)}</p>
        </div>
        <div className="relatorio-emissao">
          <strong>Fechado por</strong>
          <span>{caixa.fechadoPor || "–"}</span>
        </div>
      </div>
      <div className="fin-conta">
        <Linha nome="Troco inicial" valor={res.inicial} />
        <Linha nome="Vendas em dinheiro" valor={res.dinheiro} />
        <Linha nome="Suprimentos" valor={res.suprimentos} />
        <Linha nome="Sangrias" valor={-res.sangrias} />
        <Linha nome="Tem que ter na gaveta" valor={caixa.esperado} total />
        <Linha nome="Contado na gaveta" valor={caixa.contado} />
        {Number(caixa.diferenca) === 0 ? <div className="fin-linha fin-total"><div><span>Gaveta</span></div><strong className="fin-pos">✓ Bateu</strong></div> : <Linha nome={Number(caixa.diferenca) < 0 ? "Faltou na gaveta" : "Sobrou na gaveta"} valor={caixa.diferenca} total />}
        {Number(caixa.retiradoNoFechamento) > 0 && <Linha nome="Retirado no fechamento" valor={caixa.retiradoNoFechamento} />}
      </div>
      <div className="relatorio-secao">
        <h2>Vendas · {R(res.total)} ({res.pedidos} pedidos)</h2>
        <TabelaFormas r={res} conferencia={caixa.conferencia} />
        <LinhasTaxas servico={res.servico} cover={res.cover} />
        {caixa.obs && <p className="relatorio-nota">Obs.: {caixa.obs}</p>}
      </div>
      <div className="ins-modal-botoes no-print">
        <button type="button" className="ins-btn" onClick={voltar}>← Voltar</button>
        <button type="button" className="ins-btn" onClick={abrirEdicao}>✏️ Corrigir valores</button>
        {configImpressora.habilitada && (
          <button type="button" className="btn-verde" onClick={() => imprimirRelatorioCaixa(caixa, r, vendas, configImpressora, { fica: Math.max(0, Number(caixa.contado || 0) - Number(caixa.retiradoNoFechamento || 0)) }).catch(() => {})}>
            🖨️ Imprimir na impressora
          </button>
        )}
        <button type="button" className="ins-btn" onClick={() => window.print()}>Imprimir / PDF</button>
      </div>
    </div>
  );
}

function Linha({ nome, valor, total }) {
  return (
    <div className={`fin-linha${total ? " fin-total" : ""}`}>
      <div><span>{nome}</span></div>
      <strong className={Number(valor) < 0 ? "fin-neg" : ""}>{R(Number(valor || 0))}</strong>
    </div>
  );
}

export default Caixa;
