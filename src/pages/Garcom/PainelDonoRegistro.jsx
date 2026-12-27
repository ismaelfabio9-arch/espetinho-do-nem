// Painel do Dono: "O que aconteceu nas lojas". Lê o registro de cada loja (o mesmo de "O que foi mexido")
// no período escolhido, ao vivo: dinheiro tirado e reforço, perdas de comida (queimou, estragou…), o que
// acabou, o caixa que não bateu, o que mexeram na comanda, preços mudados e despesas lançadas.
import { useEffect, useMemo, useState } from "react";
import { collection, onSnapshot, query, where } from "../../firestore";
import { dbDono } from "../../donoAuth";
import { carregarNomeDe, quemFezLinha } from "../../utils/quem";

const moeda = (v) => Math.abs(Number(v || 0)).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const isoDia = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const diaBonito = (s) => {
  const [y, m, d] = String(s).split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit" });
};
const hora = (iso) => (iso ? new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "");
const semNome = (p) => String(p || "").split("@")[0];

// O dia a dia normal da loja (cada venda, cada pedido): fica escondido, a não ser que o dono peça.
const ROTINA = /^(Venda baixou o estoque|Encerrou a mesa|Finalizou pedido|Pedido pelo QR da mesa|Pedido pelo card[aá]pio digital|Cliente acrescentou|Acrescentou na comanda|Chamou o gar[cç]om|Pediu a conta|Recebeu parte da conta|Baixa do estoque)$/i;

/** Em que grupo do resumo a linha entra. */
function grupoDe(r) {
  const a = String(r.acao || "");
  if (/^Sangria$|^Retirada no fechamento$/i.test(a)) return "tirou";
  if (/^Suprimento$/i.test(a)) return "reforco";
  if (/^Perda de alimento$/i.test(a)) return "perda";
  if (/^Sa[ií]da sem venda$/i.test(a)) return "saida";
  if (/^Acabou$|^Zerou o estoque do dia$/i.test(a)) return "acabou";
  if (/caixa/i.test(a)) return "caixa";
  if (/^Mudou o pre[cç]o/i.test(a)) return "preco";
  if (/^Lan[cç]ou em Finan[cç]as$|^Compra$/i.test(a) && Number(r.valor) < 0) return "despesa";
  if (/^Compra$/i.test(a)) return "despesa";
  if (r.area === "pedidos" && /tirou|diminuiu|alterou|saiu diferente|desfez|cancel/i.test(a)) return "comanda";
  if (/apagou|liberou|tirou o acesso/i.test(a)) return "atencao";
  return "";
}
const ATENCAO = new Set(["tirou", "perda", "saida", "acabou", "preco", "comanda", "atencao"]);
const caixaNaoBateu = (r) => /Fechou o caixa/i.test(r.acao) && /(faltou|sobrou) R\$/i.test(r.texto || "");

const RESUMO = [
  { id: "tirou", nome: "Dinheiro tirado", dica: "sangria e retirada" },
  { id: "reforco", nome: "Reforço no caixa", dica: "dinheiro posto na gaveta" },
  { id: "perda", nome: "Perdas de comida", dica: "queimou, estragou, caiu…" },
  { id: "saida", nome: "Saiu sem venda", dica: "equipe, doação, cortesia, dono" },
  { id: "acabou", nome: "Acabou", dica: "produtos que acabaram" },
  { id: "caixa", nome: "Caixa", dica: "aberturas e fechamentos" },
  { id: "comanda", nome: "Mexeram na comanda", dica: "tirou, mudou, desfez" },
  { id: "preco", nome: "Preços mudados", dica: "cardápio e ingredientes" },
  { id: "despesa", nome: "Despesas e compras", dica: "lançadas no sistema" },
];

export default function PainelDonoRegistro({ lojas, ini, fim }) {
  const [porLoja, setPorLoja] = useState({});
  const [filtro, setFiltro] = useState("atencao");
  const [lojaSel, setLojaSel] = useState("");
  const [aberta, setAberta] = useState(null);
  const [limite, setLimite] = useState(60);
  const de = isoDia(ini);
  const ate = isoDia(new Date(fim.getTime() - 1));
  const ids = lojas.map((l) => l.id).join(",");
  // Nome do celular de quem fez (o que o dono deu, o do link de entrada ou o da conta Google), por loja.
  const [nomes, setNomes] = useState({});
  useEffect(() => {
    let vivo = true;
    lojas.forEach((l) => carregarNomeDe(dbDono, ["mesasLojas", l.id]).then((fn) => vivo && setNomes((x) => ({ ...x, [l.id]: fn }))));
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids]);
  // O nome que a pessoa digitou vence o do aparelho: com todo mundo entrando pelo mesmo link, o
  // painel mostrava "aparelho 3" para todos.
  const quem = (r) => quemFezLinha(r, (por) => (nomes[r._loja] ? nomes[r._loja](por) : semNome(por)));

  useEffect(() => {
    setPorLoja({});
    setLimite(60);
    const parar = lojas.map((l) =>
      onSnapshot(
        query(collection(dbDono, "mesasLojas", l.id, "registro"), where("dia", ">=", de), where("dia", "<=", ate)),
        (s) => setPorLoja((x) => ({ ...x, [l.id]: s.docs.map((d) => ({ id: d.id, ...d.data(), _loja: l.id })) })),
        () => setPorLoja((x) => ({ ...x, [l.id]: [] }))
      )
    );
    return () => parar.forEach((p) => p());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids, de, ate]);

  const lojaDe = useMemo(() => Object.fromEntries(lojas.map((l) => [l.id, l])), [lojas]);
  const carregando = lojas.some((l) => !porLoja[l.id]);
  const todas = useMemo(
    () => Object.values(porLoja).flat().filter((r) => !lojaSel || r._loja === lojaSel).map((r) => ({ ...r, _g: grupoDe(r) })).sort((a, b) => String(b.em).localeCompare(String(a.em))),
    [porLoja, lojaSel]
  );

  const resumo = useMemo(() => {
    const out = Object.fromEntries(RESUMO.map((x) => [x.id, { n: 0, valor: 0, partes: {} }]));
    todas.forEach((r) => {
      const g = out[r._g];
      if (!g) return;
      g.n += 1;
      g.valor += Math.abs(Number(r.valor || 0));
      const parte = r._g === "perda" || r._g === "saida" ? String(r.motivo || "Outro").split(" · ")[0] : r._g === "acabou" ? r.texto : r._g === "caixa" && caixaNaoBateu(r) ? (/faltou/i.test(r.texto) ? "faltou" : "sobrou") : "";
      if (parte) g.partes[parte] = (g.partes[parte] || 0) + 1;
    });
    out.caixa.naoBateu = todas.filter(caixaNaoBateu).length;
    return out;
  }, [todas]);

  // O que cada pessoa da equipe fez no período (sem contar as vendas do dia a dia).
  const pessoas = useMemo(() => {
    const m = {};
    todas.filter((r) => !ROTINA.test(r.acao || "")).forEach((r) => {
      const k = quem(r) || "sem nome";
      m[k] = m[k] || { n: 0, atencao: 0 };
      m[k].n += 1;
      if (ATENCAO.has(r._g) || caixaNaoBateu(r)) m[k].atencao += 1;
    });
    return Object.entries(m).sort((a, b) => b[1].n - a[1].n);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todas, nomes]);

  const lista = useMemo(() => {
    if (filtro === "tudo") return todas;
    if (filtro === "atencao") return todas.filter((r) => ATENCAO.has(r._g) || caixaNaoBateu(r));
    if (filtro === "sem-rotina") return todas.filter((r) => !ROTINA.test(r.acao || ""));
    return todas.filter((r) => r._g === filtro);
  }, [todas, filtro]);

  const dias = useMemo(() => {
    const m = new Map();
    lista.slice(0, limite).forEach((r) => {
      if (!m.has(r.dia)) m.set(r.dia, []);
      m.get(r.dia).push(r);
    });
    return [...m.entries()];
  }, [lista, limite]);

  const valorDoResumo = (id, g) => {
    if (id === "acabou") return `${g.n} ${g.n === 1 ? "vez" : "vezes"}`;
    if (id === "caixa") return g.naoBateu ? `${g.naoBateu} não ${g.naoBateu === 1 ? "bateu" : "bateram"}` : g.n ? "tudo bateu" : "—";
    if (id === "comanda" || id === "preco") return String(g.n);
    return g.n ? `R$ ${moeda(g.valor)}` : "—";
  };

  return (
    <section className="pd-bloco pd-reg">
      <h2>
        O que aconteceu {lojas.length > 1 ? "nas lojas" : "na loja"}
        <small>{carregando ? "carregando…" : `${todas.filter((r) => !ROTINA.test(r.acao || "")).length} registros · ao vivo`}</small>
      </h2>

      {lojas.length > 1 && (
        <div className="pd-reg-lojas no-print">
          <button type="button" className={!lojaSel ? "on" : ""} onClick={() => setLojaSel("")}>Todas</button>
          {lojas.map((l) => (
            <button type="button" key={l.id} className={lojaSel === l.id ? "on" : ""} onClick={() => setLojaSel(l.id)}>
              <i style={{ background: l.cor }} />{l.nome}
            </button>
          ))}
        </div>
      )}

      <div className="pd-reg-resumo">
        {RESUMO.map((x) => {
          const g = resumo[x.id];
          const alerta = (x.id === "caixa" && g.naoBateu > 0) || ((x.id === "perda" || x.id === "tirou") && g.n > 0);
          const partes = Object.entries(g.partes).sort((a, b) => b[1] - a[1]);
          return (
            <button type="button" key={x.id} className={`pd-reg-card ${filtro === x.id ? "on" : ""} ${alerta ? "alerta" : ""} ${g.n ? "" : "vazio"}`} onClick={() => setFiltro(filtro === x.id ? "atencao" : x.id)}>
              <span>{x.nome}</span>
              <b>{valorDoResumo(x.id, g)}</b>
              <small>{partes.length ? partes.slice(0, 3).map(([k, n]) => (n > 1 ? `${k} (${n})` : k)).join(", ") : g.n && !["acabou", "comanda", "preco", "caixa"].includes(x.id) ? `${g.n} ${g.n === 1 ? "vez" : "vezes"}` : x.dica}</small>
            </button>
          );
        })}
      </div>

      {pessoas.length > 0 && (
        <div className="pd-reg-pessoas">
          <span>Quem fez:</span>
          {pessoas.map(([nome, x]) => (
            <em key={nome}>{nome} <b>{x.n}</b>{x.atencao ? <small> · {x.atencao} de atenção</small> : null}</em>
          ))}
        </div>
      )}

      <div className="pd-reg-filtros no-print" role="tablist">
        {[
          ["atencao", "Precisa de atenção"],
          ["sem-rotina", "Tudo, menos as vendas"],
          ["tudo", "Tudo"],
        ].map(([id, nome]) => (
          <button type="button" key={id} role="tab" aria-selected={filtro === id} className={filtro === id ? "on" : ""} onClick={() => setFiltro(id)}>{nome}</button>
        ))}
        {RESUMO.some((x) => x.id === filtro) && <span className="pd-reg-sel">Mostrando: {RESUMO.find((x) => x.id === filtro).nome}</span>}
      </div>

      {!carregando && !lista.length && <p className="pd-vazio">Nada para mostrar neste período.</p>}

      {dias.map(([dia, linhas]) => (
        <div key={dia} className="pd-reg-dia">
          <h3>{diaBonito(dia)}</h3>
          {linhas.map((r) => {
            const l = lojaDe[r._loja];
            const neg = Number(r.valor) < 0 || r._g === "tirou" || r._g === "perda" || r._g === "saida";
            const temMais = (r.detalhes || []).length > 0;
            return (
              <button type="button" key={`${r._loja}-${r.id}`} className={`pd-reg-linha ${ATENCAO.has(r._g) || caixaNaoBateu(r) ? "atencao" : ""}`} onClick={() => temMais && setAberta(aberta === r.id ? null : r.id)}>
                <span className="pd-reg-hora">{hora(r.em)}</span>
                <span className="pd-reg-corpo">
                  <span className="pd-reg-topo">
                    <b>{r.acao}</b>
                    {lojas.length > 1 && l && <em style={{ color: l.cor }}>{l.nome}</em>}
                  </span>
                  {r.texto && <span className="pd-reg-texto">{r.texto}</span>}
                  {r.motivo && <span className="pd-reg-motivo">Motivo: {r.motivo}</span>}
                  {aberta === r.id && temMais && (
                    <span className="pd-reg-detalhes">{r.detalhes.map((d) => <span key={d}>{d}</span>)}</span>
                  )}
                  <span className="pd-reg-quem">{quem(r)}{temMais ? (aberta === r.id ? " · fechar" : " · ver detalhes") : ""}</span>
                </span>
                {r.valor !== undefined && r.valor !== null && Number(r.valor) !== 0 && (
                  <span className={`pd-reg-valor ${neg ? "menos" : ""}`}>{neg ? "−" : ""}R$ {moeda(r.valor)}</span>
                )}
              </button>
            );
          })}
        </div>
      ))}

      {lista.length > limite && (
        <button type="button" className="pd-reg-mais no-print" onClick={() => setLimite((n) => n + 100)}>Ver mais ({lista.length - limite})</button>
      )}
    </section>
  );
}
