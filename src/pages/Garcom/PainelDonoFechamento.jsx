// Painel do Dono: fechamento do dia para imprimir — de uma loja ou de todas juntas. Fica só aqui
// (no celular do dono, com o login dele); a loja com "Equipe não vê valores" não mostra o resumo ao encerrar o dia.
import { useEffect, useMemo, useState } from "react";
import { aconteceuNoDia } from "../../utils/aconteceu";
import { dbDono } from "../../donoAuth";
import ResumoDia, { calcularResumoDia } from "../../components/ResumoDia";
import { doc, onSnapshot } from "../../firestore";
import { gerarResumoDiaHTML, imprimir, mandarParaPcDaLoja } from "../../utils/print";
import { CONFIG_IMPRESSORA_PADRAO, useConfigImpressora } from "../../hooks/useConfigImpressora";
import { getLoja } from "../../loja";

const moeda = (v) => Number(v || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const hojeBR = () => new Date().toLocaleDateString("pt-BR");
const chaveData = (s) => { const [d, m, a] = String(s).split("/"); return `${a}${m}${d}`; };
const SEMANA = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const rotuloDia = (s) => {
  if (s === hojeBR()) return `Hoje · ${s.slice(0, 5)}`;
  const [d, m, a] = s.split("/").map(Number);
  const w = SEMANA[new Date(a, m - 1, d).getDay()];
  return `${w[0].toUpperCase()}${w.slice(1)} · ${s.slice(0, 5)}`;
};

/**
 * { "dd/mm/aaaa": { lojaId: [vendas] } } — os dias fechados e o dia aberto (hoje), cada venda do dia
 * aberto no seu dia de verdade (pela hora que terminou). Loja que atrasa ou esquece de encerrar o dia
 * acumula ali vendas de dias diferentes; sem isto todas contavam como "hoje" e juntavam os dias.
 */
function vendasPorDia(lojas) {
  const dias = {};
  const por = (data, id) => ((dias[data] = dias[data] || {})[id] = dias[data][id] || []);
  lojas.forEach((l) => {
    (l.dias || []).forEach((f) => f.data && por(f.data, l.id).push(...(f.vendasDia || [])));
    (l.hoje || []).forEach((v) => {
      const f = v.finalizadoEm ? new Date(v.finalizadoEm) : null;
      por(f && !Number.isNaN(f.getTime()) ? f.toLocaleDateString("pt-BR") : hojeBR(), l.id).push(v);
    });
  });
  return dias;
}

/** Os fechamentos gravados no dia (o que o encerramento guardou além das vendas: mesas fechadas, gaveta…). */
function fechamentosDoDia(loja, data) {
  return (loja.dias || []).filter((f) => f.data === data);
}

export default function PainelDonoFechamento({ lojas }) {
  const config = useConfigImpressora();
  const porDia = useMemo(() => vendasPorDia(lojas), [lojas]);
  const datas = useMemo(() => Object.keys(porDia).sort((a, b) => chaveData(b).localeCompare(chaveData(a))).slice(0, 30), [porDia]);
  const [data, setData] = useState("");
  const [qual, setQual] = useState("todas");
  const [relatorio, setRelatorio] = useState(false);
  // O que aconteceu em cada loja no dia escolhido (o registro), para o relatório: { "lojaId|dd/mm/aaaa": [...] }.
  const [eventos, setEventos] = useState({});
  const dia = data && porDia[data] ? data : datas[0] || hojeBR();
  const escolhidas = qual === "todas" ? lojas : lojas.filter((l) => l.id === qual);

  const chaveEscolha = `${qual}|${dia}`;
  useEffect(() => {
    const [d, m, a] = dia.split("/");
    const iso = `${a}-${m}-${d}`;
    const juntas = escolhidas.length > 1;
    escolhidas.forEach((l) => {
      const k = `${l.id}|${dia}`;
      if (eventos[k]) return;
      aconteceuNoDia(dbDono, ["mesasLojas", l.id], iso, juntas ? l.nome : "").then((lista) => setEventos((x) => ({ ...x, [k]: lista })));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chaveEscolha]);

  const r = useMemo(() => {
    const juntas = escolhidas.length > 1;
    const vendas = escolhidas.flatMap((l) => ((porDia[dia] || {})[l.id] || []).map((v) => (juntas ? { ...v, _loja: l.nome } : v)));
    const base = calcularResumoDia(vendas);
    const lojasR = escolhidas.length > 1
      ? escolhidas.map((l) => {
          const v = (porDia[dia] || {})[l.id] || [];
          return { nome: l.nome, total: v.reduce((s, x) => s + Number(x.total || 0), 0), pedidos: v.length };
        })
      : null;
    const fechs = escolhidas.flatMap((l) => fechamentosDoDia(l, dia));
    const fechadasNoEncerramento = fechs.reduce((t, f) => t + Number(f.fechadasNoEncerramento || 0), 0);
    // Uma loja só, com o fechamento completo (Dinheiro completo): a gaveta, a saída de alimento, o que acabou
    // e o que mexeram nas comandas, igual ao cupom do fechamento feito na loja.
    const ultimo = escolhidas.length === 1 ? fechs.filter((f) => f.gaveta || f.mexido || (f.saidas || []).length || (f.acabou || []).length).pop() : null;
    const completo = ultimo
      ? { gaveta: ultimo.gaveta || null, donaTirou: ultimo.donaTirou || 0, ficaNoCaixa: ultimo.ficaNoCaixa ?? null, paraCaixaLoja: ultimo.paraCaixaLoja || 0, saidas: ultimo.saidas || [], saidasTotal: ultimo.saidasTotal || 0, acabou: ultimo.acabou || [], mexido: ultimo.mexido || null }
      : {};
    const aconteceu = escolhidas.flatMap((l) => eventos[`${l.id}|${dia}`] || []).sort((a, b) => String(a.em).localeCompare(String(b.em)));
    return { ...base, ...completo, fechadasNoEncerramento, aconteceu, data: rotuloDia(dia), titulo: "FECHAMENTO DO DIA", lojas: lojasR };
  }, [escolhidas, porDia, dia, eventos]);

  const nome = escolhidas.length > 1 ? escolhidas.map((l) => l.nome).join(" + ") : escolhidas[0]?.nome || "";

  // Impressora de cada loja (lida com o login do dono): se imprime pelo computador e o último sinal dele.
  // O fechamento da loja 2 sai no computador da loja 2, mesmo com este celular aberto na loja 1.
  const [imp, setImp] = useState({});
  const idsLojas = lojas.map((l) => l.id).join(",");
  useEffect(() => {
    const parar = [];
    lojas.forEach((l) => {
      const marca = (patch) => setImp((x) => ({ ...x, [l.id]: { ...(x[l.id] || {}), ...patch } }));
      parar.push(onSnapshot(doc(dbDono, "mesasLojas", l.id, "configuracoes", "impressora"), (s) => marca({ config: { ...CONFIG_IMPRESSORA_PADRAO, ...(s.exists() ? s.data() : {}) } }), () => {}));
      parar.push(onSnapshot(doc(dbDono, "mesasLojas", l.id, "estacaoImpressao", "pc"), (s) => marca({ vistoMs: s.exists() ? Number(s.data().vistoMs || 0) : 0 }), () => {}));
    });
    return () => parar.forEach((p) => p());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsLojas]);
  const comPc = lojas.filter((l) => imp[l.id]?.config && imp[l.id].config.habilitada !== false && imp[l.id].config.imprimirNoPc);
  // Onde sai: a loja escolhida, se ela imprime pelo computador; juntas, a loja deste celular (ou a primeira com computador).
  // Sai na impressora da loja em que o celular está aberto (seja o fechamento de qual loja for).
  const destinoPadrao = comPc.some((l) => l.id === getLoja()) ? getLoja() : "aqui";
  const [destinoEscolhido, setDestino] = useState("");
  const destino = destinoEscolhido && (destinoEscolhido === "aqui" || comPc.some((l) => l.id === destinoEscolhido)) ? destinoEscolhido : destinoPadrao;
  useEffect(() => setDestino(""), [qual]);

  function imprimirFechamento() {
    const lojaDestino = lojas.find((l) => l.id === destino);
    const cfgDestino = (lojaDestino && imp[destino]?.config) || config;
    const largura = cfgDestino?.larguraPapel || "58mm";
    const html = gerarResumoDiaHTML(r, { ...cfgDestino, nomeEstabelecimento: nome, endereco: "", telefone: "" });
    if (lojaDestino) return mandarParaPcDaLoja(dbDono, lojaDestino.id, lojaDestino.nome, html, largura, imp[destino]?.vistoMs);
    // Fechamento é papel de balcão, como o resumo do dia e o relatório do caixa: nunca da cozinha.
    return imprimir(html, largura, { soAqui: true, destino: "salao" });
  }

  return (
    <section className="pd-bloco pd-fech no-print" aria-label="Fechamento para imprimir">
      <h2>Fechamento do dia <small>só aparece aqui, no Painel do Dono</small></h2>
      <div className="pd-fech-linha">
        <label>
          Dia
          <select value={dia} onChange={(e) => setData(e.target.value)}>
            {(datas.length ? datas : [hojeBR()]).map((s) => <option key={s} value={s}>{rotuloDia(s)}{s === hojeBR() && (porDia[s] || null) ? " (dia aberto)" : ""}</option>)}
          </select>
        </label>
      </div>
      <div className="pd-fech-lojas" role="tablist" aria-label="Loja">
        {lojas.map((l) => (
          <button key={l.id} type="button" role="tab" aria-selected={qual === l.id} className={qual === l.id ? "on" : ""} onClick={() => setQual(l.id)}>{l.nome}</button>
        ))}
        <button type="button" role="tab" aria-selected={qual === "todas"} className={qual === "todas" ? "on" : ""} onClick={() => setQual("todas")}>{lojas.length === 2 ? "As duas juntas" : "Todas juntas"}</button>
      </div>
      <div className="pd-fech-resumo">
        <div className="pd-fech-total"><span>Total vendido</span><b>R$ {moeda(r.total)}</b><small>{r.pedidos} {r.pedidos === 1 ? "pedido" : "pedidos"} · {r.itens} {r.itens === 1 ? "item" : "itens"} · ticket R$ {moeda(r.ticket)}</small></div>
        {r.lojas && r.lojas.map((l) => <div key={l.nome} className="pd-linha"><span>{l.nome} · {l.pedidos} {l.pedidos === 1 ? "pedido" : "pedidos"}</span><b>R$ {moeda(l.total)}</b></div>)}
        {r.formas.length > 0 && <h3>Como pagaram</h3>}
        {r.formas.map((f) => <div key={f.forma} className="pd-linha"><span>{f.forma}</span><b>R$ {moeda(f.valor)}</b></div>)}
      </div>
      {comPc.length > 0 && (
        <div className="pd-fech-linha">
          <label>
            Imprimir em
            <select value={destino} onChange={(e) => setDestino(e.target.value)}>
              {comPc.map((l) => <option key={l.id} value={l.id}>Impressora da {l.nome}{Date.now() - Number(imp[l.id]?.vistoMs || 0) < 3 * 60 * 1000 ? "" : " (computador desligado)"}</option>)}
              <option value="aqui">Neste celular</option>
            </select>
          </label>
        </div>
      )}
      <button type="button" className="pd-fech-ver" onClick={() => setRelatorio(true)} disabled={!r.pedidos}>
        Ver relatório do dia
      </button>
      <button type="button" className="pd-fech-imprimir" onClick={imprimirFechamento} disabled={!r.pedidos}>
        {r.pedidos ? `Imprimir fechamento · ${qual === "todas" ? (lojas.length === 2 ? "as duas lojas" : "todas as lojas") : nome}` : "Sem vendas neste dia"}
      </button>
      {relatorio && (
        <ResumoDia
          resumo={r}
          loja={nome}
          nomeImpressao={nome}
          onImprimir={imprimirFechamento}
          rotulo={dia === hojeBR() && lojas.some((l) => (l.hoje || []).length) ? "Dia em andamento" : "Fechamento"}
          onFechar={() => setRelatorio(false)}
        />
      )}
    </section>
  );
}
