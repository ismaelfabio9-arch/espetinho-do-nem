/**
 * Preparos: o que a cozinha faz antes de montar o prato (arroz carioca, frango temperado, feijão, macarrão…).
 * Entra o ingrediente cru (1 kg de arroz) e o que vai junto (óleo, cenoura, alho, sal); a panela pronta pesa X kg.
 * O custo do pronto = tudo o que entrou ÷ o peso pronto. Nos pratos vale esse custo, não o do cru.
 *
 * Fica gravado no ingrediente principal (insumos/<id>.preparos), no mesmo formato que a ficha e o estoque já usam:
 * { id, nome, rende (kg pronto por kg cru), itens [{ insumoId, qtd por 1 kg cru }], custoItens, base, pronto }.
 */
import { L } from "../../loja";
import { useEffect, useMemo, useState } from "react";
import {
  collection,
  doc,
  onSnapshot,
  getDocs,
  setDoc,
  updateDoc,
} from "../../firestore";
import { db } from "../../firebase";
import {
  custoPronto,
  daFicha,
  pratoDoPreparo,
  paraFicha,
  rendimentoDe,
  unidadeDe,
} from "../../utils/insumos";
import { EscolherIngrediente, NovoInsumo } from "../../components/FichaTecnica";
import { registrar } from "../../utils/registro";
import { avisarErro } from "../../utils/aviso";
import "../../styles/Garcom/Financas.css";
import "../../styles/Garcom/Insumos.css";

const fmt = (v) =>
  Number(v || 0).toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
const R = (v) => `R$ ${fmt(v)}`;
const num = (v) => {
  const t = String(v ?? "").trim();
  const n = Number(
    t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t,
  );
  return Number.isFinite(n) ? n : NaN;
};
const sem = (t) =>
  String(t || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
const kgTxt = (kg) =>
  kg >= 1
    ? `${String(Math.round(kg * 1000) / 1000).replace(".", ",")} kg`
    : `${Math.round(kg * 1000)} g`;
const r3 = (v) => Math.round(v * 1000) / 1000;

export default function Preparos() {
  const [insumos, setInsumos] = useState(null);
  const [editar, setEditar] = useState(null); // { insumo?, preparo? } ou {} para novo
  useEffect(
    () =>
      onSnapshot(
        collection(db, ...L(), "insumos"),
        (s) => setInsumos(s.docs.map((d) => ({ id: d.id, ...d.data() }))),
        () => setInsumos([]),
      ),
    [],
  );
  const ativos = useMemo(
    () =>
      (insumos || [])
        .filter((i) => i.ativo !== false)
        .sort((a, b) => String(a.nome).localeCompare(String(b.nome), "pt-BR")),
    [insumos],
  );
  const porId = useMemo(
    () => Object.fromEntries((insumos || []).map((i) => [i.id, i])),
    [insumos],
  );
  const lista = ativos.flatMap((ins) =>
    (ins.preparos || []).map((p) => ({ ins, p })),
  );

  return (
    <div className="container relatorio-page fin-page">
      <div className="relatorio-documento">
        <div className="ins-topo pr-topo">
          <h2>Preparos</h2>
          <button
            type="button"
            className="btn-verde"
            onClick={() => setEditar({})}
          >
            + Novo preparo
          </button>
        </div>
        <p className="pr-explica">
          O que a cozinha prepara antes de montar o prato: arroz, feijão,
          macarrão, frango temperado… Ponha o que entra cru, o que vai junto e
          quanto pesou pronto. Nos pratos vale o custo do pronto.
        </p>
        {insumos === null ? (
          <p className="fin-carregando">
            <span className="if-carrega" aria-hidden="true">
              <i />
            </span>
            Carregando…
          </p>
        ) : lista.length === 0 ? (
          <p>
            Nenhum preparo ainda. Toque em <b>+ Novo preparo</b> (ex.: Arroz
            carioca: 1 kg de arroz, óleo, cenoura, alho e sal).
          </p>
        ) : (
          <ul className="pr-lista">
            {lista.map(({ ins, p }) => {
              const u = unidadeDe(ins.unidade);
              const kg = custoPronto(ins, p.id, porId);
              const rende = rendimentoDe(ins, p.id);
              const outros = (p.itens || [])
                .map((it) => porId[it.insumoId]?.nome)
                .filter(Boolean);
              return (
                <li key={`${ins.id}-${p.id}`}>
                  <button
                    type="button"
                    className="pr-card"
                    onClick={() => setEditar({ insumo: ins, preparo: p })}
                  >
                    <span className="pr-nome">{p.nome}{(ins.preparos || []).length > 1 && ins.preparos[0].id === p.id ? <em className="pr-padrao">padrão nos pratos</em> : null}</span>
                    <small>
                      1 {u.id} de {ins.nome} cru vira {kgTxt(rende)}
                      {outros.length ? ` · com ${outros.join(", ")}` : ""}
                    </small>
                    <span className="pr-preco">
                      {kg !== null ? (
                        <>
                          {R(kg)} o {u.nomeLongo} pronto · 100 {u.sub} ={" "}
                          {R(kg / 10)}
                        </>
                      ) : (
                        `falta o preço de ${ins.nome}`
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {editar && (
        <EditarPreparo
          insumos={ativos}
          porId={porId}
          inicial={editar}
          fechar={() => setEditar(null)}
        />
      )}
    </div>
  );
}

export function EditarPreparo({ insumos, porId, inicial, fechar }) {
  const ed = inicial.preparo;
  const insIni = inicial.insumo;
  const baseIni = ed ? Number(ed.base) || 1 : 1;
  const [nome, setNome] = useState(ed?.nome || "");
  const [principal, setPrincipal] = useState(insIni?.id || "");
  const [base, setBase] = useState(String(baseIni).replace(".", ","));
  const [pronto, setPronto] = useState(
    ed
      ? String(
          r3(Number(ed.pronto) || baseIni * rendimentoDe(insIni, ed.id)),
        ).replace(".", ",")
      : "",
  );
  const [itens, setItens] = useState(() =>
    (ed?.itens || []).map((it) => ({
      insumoId: it.insumoId,
      qtd: String(
        r3(paraFicha(it.qtd * baseIni, porId[it.insumoId])),
      ).replace(".", ","),
    })),
  );
  const [escolher, setEscolher] = useState(null); // "principal" | "item"
  const [novo, setNovo] = useState(null); // { nome, para }
  const [editarIns, setEditarIns] = useState(null); // ingrediente por unidade: dizer quanto tem cada uma
  // Padrão: o preparo que os pratos usam quando o ingrediente tem mais de um (arroz branco ou carioca).
  // null = automático: o novo só vira padrão se o ingrediente ainda não tem preparo.
  const [padraoEscolhido, setPadrao] = useState(ed ? (insIni?.preparos || [])[0]?.id === ed.id : null);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [apagar, setApagar] = useState(false);

  const ins = porId[principal];
  const padrao = padraoEscolhido ?? !(ins?.preparos || []).length;
  const u = unidadeDe(ins?.unidade === "L" ? "L" : "kg");
  const b = num(base);
  const pr = num(pronto);
  const custoBase =
    typeof ins?.custo === "number" && b > 0 ? b * ins.custo : null;
  const linhas = itens.map((it) => {
    const i = porId[it.insumoId];
    const q = daFicha(it.qtd, i);
    return {
      ...it,
      i,
      q,
      valor: typeof i?.custo === "number" && q > 0 ? q * i.custo : null,
    };
  });
  const custoItens = linhas.reduce((t, l) => t + (l.valor || 0), 0);
  const semPreco = [
    ...(ins && typeof ins.custo !== "number" ? [ins.nome] : []),
    ...linhas
      .filter((l) => l.i && l.valor === null && l.q > 0)
      .map((l) => l.i.nome),
  ];
  const total = custoBase !== null ? custoBase + custoItens : null;
  const porKg = total !== null && pr > 0 ? total / pr : null;

  const escolhido = (id) => {
    if (escolher === "principal") {
      setPrincipal(id);
      if (!nome.trim()) setNome(porId[id]?.nome || "");
    } else if (
      id &&
      id !== principal &&
      !itens.some((x) => x.insumoId === id)
    ) {
      setItens([...itens, { insumoId: id, qtd: "" }]);
    }
    setEscolher(null);
  };

  async function salvar() {
    setErro("");
    const n = nome.trim();
    if (n.length < 2)
      return setErro("Dê um nome ao preparo (ex.: Arroz carioca).");
    if (!ins) return setErro("Escolha o que entra cru (ex.: Arroz).");
    if (ins.unidade === "un")
      return setErro(
        `${ins.nome} é contado em unidades: o principal precisa ser em kg ou litro.`,
      );
    if (!(b > 0)) return setErro(`Quanto ${ins.nome} cru entrou? (em ${u.id})`);
    if (!(pr > 0))
      return setErro(
        `Quanto pesou pronto? Pese o ${n} sem a panela (em ${u.id}).`,
      );
    const rende = r3(pr / b);
    if (rende > 5 || rende < 0.15)
      return setErro(
        `De ${kgTxt(b)} cru ficou ${kgTxt(pr)} pronto? Confira os pesos (em ${u.id}).`,
      );
    const semQtd = linhas.filter((l) => l.i && !(l.q > 0));
    if (semQtd.length) return setErro(`Quanto vai de ${semQtd.map((l) => l.i.nome).join(", ")}? Ponha a quantidade ou tire da lista.`);
    const lista = linhas
      .filter((l) => l.i && l.q > 0)
      .map((l) => ({ insumoId: l.insumoId, qtd: Math.round((l.q / b) * 1e6) / 1e6 }));
    const cItens =
      Math.round(
        lista.reduce(
          (t, it) =>
            t +
            (typeof porId[it.insumoId]?.custo === "number"
              ? it.qtd * porId[it.insumoId].custo
              : 0),
          0,
        ) * 100,
      ) / 100;
    const id =
      ed?.id && insIni?.id === ins.id
        ? ed.id
        : sem(n)
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-|-$/g, "") || `p${Date.now().toString(36)}`;
    const dados = {
      id,
      nome: n.slice(0, 30),
      rende,
      base: r3(b),
      pronto: r3(pr),
      ...(lista.length ? { itens: lista, custoItens: cItens } : {}),
    };
    const atuais = (ins.preparos || []).filter(
      (p) => p.id !== id && !(ed && insIni?.id === ins.id && p.id === ed.id),
    );
    if (atuais.some((p) => sem(p.nome) === sem(n)))
      return setErro(`${ins.nome} já tem um preparo com esse nome.`);
    setSalvando(true);
    try {
      const agora = new Date().toISOString();
      // Editando: fica no mesmo lugar, a não ser que vire o padrão (o primeiro da lista).
      const pos = ed && insIni?.id === ins.id ? (ins.preparos || []).findIndex((p) => p.id === ed.id) : -1;
      const novaLista = padrao || !atuais.length ? [dados, ...atuais] : pos > 0 ? [...atuais.slice(0, pos), dados, ...atuais.slice(pos)] : [...atuais, dados];
      await updateDoc(doc(db, ...L(), "insumos", ins.id), {
        preparos: novaLista,
        atualizadoEm: agora,
      });
      // Mudou o principal ao editar: tira do antigo.
      if (ed && insIni && insIni.id !== ins.id)
        await updateDoc(doc(db, ...L(), "insumos", insIni.id), {
          preparos: (insIni.preparos || []).filter((p) => p.id !== ed.id),
          atualizadoEm: agora,
        });
      // Prato com o nome do preparo (Estrogonofe de frango ↔ preparo Estrogonofe) passa a usar este preparo.
      const pratos = novaLista[0].id === id ? [] : await pratosPeloNome(ins.id, id, n);
      registrar({
        area: "cardapio",
        acao: ed ? "Mudou preparo" : "Criou preparo",
        texto: `${n}: ${kgTxt(b)} de ${ins.nome} cru → ${kgTxt(pr)} pronto${porKg !== null ? ` · ${R(porKg)}/${u.id}` : ""}${novaLista[0].id === id ? " · padrão nos pratos" : ""}${pratos.length ? ` · usado em: ${pratos.join(", ")}` : ""}`,
      });
      fechar();
    } catch {
      setErro("Não deu para salvar. Tente de novo.");
      setSalvando(false);
    }
  }

  async function tirar() {
    setSalvando(true);
    try {
      await updateDoc(doc(db, ...L(), "insumos", insIni.id), {
        preparos: (insIni.preparos || []).filter((p) => p.id !== ed.id),
        atualizadoEm: new Date().toISOString(),
      });
    } catch {
      // Falhou: não fecha e não registra, senão o Registro diria que tirou algo que continua lá.
      setSalvando(false);
      avisarErro("Não foi possível tirar o preparo. Confira a internet e tente de novo.");
      return;
    }
    registrar({
      area: "cardapio",
      acao: "Tirou preparo",
      texto: `${ed.nome} (${insIni.nome})`,
    });
    fechar();
  }

  if (editarIns)
    return (
      <NovoInsumo
        insumos={insumos}
        editar={editarIns}
        fechar={() => {
          // A medida mudou (un → ml/g): a quantidade digitada antes não vale mais.
          setItens((l) => l.map((x) => (x.insumoId === editarIns.id ? { ...x, qtd: "" } : x)));
          setEditarIns(null);
        }}
      />
    );
  if (novo)
    return (
      <NovoInsumo
        insumos={insumos}
        nomeInicial={novo.nome}
        fechar={() => setNovo(null)}
        aoCriar={(criado) => {
          setNovo(null);
          if (novo.para === "principal") {
            setPrincipal(criado.id);
            if (!nome.trim()) setNome(criado.nome);
          } else setItens((l) => [...l, { insumoId: criado.id, qtd: "" }]);
        }}
      />
    );

  const naoPrincipais = insumos.filter((i) => i.unidade !== "un");
  return (
    <>
      <div
        className="ins-modal"
        role="dialog"
        aria-modal="true"
        aria-label={ed ? "Editar preparo" : "Novo preparo"}
        onClick={fechar}
      >
        <div
          className="ins-modal-caixa pr-ed"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="ei-topo">
            <h2>{ed ? "Editar preparo" : "Novo preparo"}</h2>
            <button
              type="button"
              className="eo-x"
              aria-label="Fechar"
              onClick={fechar}
            >
              ✕
            </button>
          </div>

          <label className="pr-campo">
            <span>Nome do preparo</span>
            <input
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder="Arroz carioca"
              maxLength={30}
            />
          </label>

          <div className="pr-bloco">
            <span className="pr-sub">1. O que entra cru</span>
            <div className="pr-linha">
              <button
                type="button"
                className="pr-escolher"
                onClick={() => setEscolher("principal")}
              >
                {ins ? ins.nome : "Escolher (ex.: Arroz)"}
              </button>
              <input
                aria-label="Quanto entra cru"
                inputMode="decimal"
                value={base}
                onChange={(e) => setBase(e.target.value)}
              />
              <span>{u.id}</span>
              <small>
                {custoBase !== null ? R(custoBase) : ins ? "sem preço" : ""}
              </small>
            </div>
          </div>

          <div className="pr-bloco">
            <span className="pr-sub">
              2. O que vai junto{" "}
              {b > 0 && ins ? `(para ${kgTxt(b)} de ${ins.nome})` : ""}
            </span>
            {linhas.map((l, k) => {
              const ui = unidadeDe(l.i);
              return (
                <div key={l.insumoId} className="pr-linha">
                  <span className="pr-item-nome">
                    {l.i?.nome || "Ingrediente"}
                    {l.i?.unidade === "un" && !ui.porUnidade && (
                      <button type="button" className="pr-medida" onClick={() => setEditarIns(l.i)}>
                        usa só um pouco? diga quanto tem cada unidade
                      </button>
                    )}
                  </span>
                  <input
                    aria-label={`Quanto de ${l.i?.nome || "ingrediente"} em ${ui.sub}`}
                    inputMode="decimal"
                    placeholder="0"
                    value={l.qtd}
                    onChange={(e) =>
                      setItens(
                        itens.map((x, j) =>
                          j === k ? { ...x, qtd: e.target.value } : x,
                        ),
                      )
                    }
                  />
                  <span>{ui.sub}</span>
                  <small>
                    {l.valor !== null
                      ? R(l.valor)
                      : l.i && typeof l.i.custo !== "number"
                        ? "sem preço"
                        : ""}
                  </small>
                  <button
                    type="button"
                    className="eo-x"
                    aria-label={`Tirar ${l.i?.nome || "ingrediente"}`}
                    onClick={() => setItens(itens.filter((_, j) => j !== k))}
                  >
                    ✕
                  </button>
                </div>
              );
            })}
            <button
              type="button"
              className="ni-preparo-add"
              onClick={() => setEscolher("item")}
            >
              + Pôr ingrediente (óleo, tempero, alho, sal…)
            </button>
            <small className="pr-dica">Água não precisa: não tem custo.</small>
          </div>

          <div className="pr-bloco">
            <span className="pr-sub">3. Quanto pesou pronto</span>
            <div className="pr-linha">
              <span>Pronto, sem a panela:</span>
              <input
                aria-label="Quanto pesou pronto"
                inputMode="decimal"
                placeholder="0"
                value={pronto}
                onChange={(e) => setPronto(e.target.value)}
              />
              <span>{u.id}</span>
            </div>
          </div>

          {total !== null && (
            <div className="ni-preparo-conta">
              <span>
                {ins.nome} cru: {kgTxt(b)} × {R(ins.custo)} = {R(custoBase)}
              </span>
              {linhas.map((l) => {
                const ui = unidadeDe(l.i);
                const nomeL = l.i?.nome || "Ingrediente";
                if (!(l.q > 0)) return <span key={l.insumoId} className="pr-falta">{nomeL}: falta a quantidade (ainda não entrou)</span>;
                if (l.valor === null) return <span key={l.insumoId} className="pr-falta">{nomeL}: sem preço em Ingredientes (ainda não entrou)</span>;
                return (
                  <span key={l.insumoId}>
                    {nomeL}: {String(num(l.qtd)).replace(".", ",")} {ui.sub} = {R(l.valor)}
                  </span>
                );
              })}
              <span>Tudo o que entrou: {R(total)}</span>
              {porKg !== null ? (
                <>
                  <span>
                    Pesou pronto: {kgTxt(pr)} (
                    {pr > b
                      ? `rendeu ${String(Math.round((pr / b) * 10) / 10).replace(".", ",")} vezes o cru`
                      : `perdeu ${Math.round((1 - pr / b) * 100)}%`}
                    )
                  </span>
                  <b>
                    {nome.trim() || "Pronto"}: {R(porKg)} o {u.nomeLongo} pronto
                    · o {u.sub === "g" ? "grama" : "ml"} sai R${" "}
                    {(porKg / 1000).toFixed(3).replace(".", ",")} · 100 {u.sub}{" "}
                    = {R(porKg / 10)}
                  </b>
                </>
              ) : (
                <span>
                  Ponha quanto pesou pronto para ver o custo do quilo.
                </span>
              )}
              <span>
                Gás, energia e aluguel já entram pelas despesas do mês.
              </span>
            </div>
          )}
          {semPreco.length > 0 && (
            <p className="fin-aviso">
              Sem preço: {semPreco.join(", ")}. Ponha em Ingredientes que entra
              na conta.
            </p>
          )}

          {ins && (ins.preparos || []).some((p) => !(ed && p.id === ed.id)) ? (
            <label className="pr-check">
              <input type="checkbox" checked={padrao} onChange={(e) => setPadrao(e.target.checked)} />
              <span>
                Este é o {ins.nome.toLowerCase()} padrão dos pratos ({ins.nome} tem outros preparos:{" "}
                {(ins.preparos || []).filter((p) => !(ed && p.id === ed.id)).map((p) => p.nome).join(", ")}). No prato dá para trocar.{!padrao && nome.trim() ? ` Os pratos com "${nome.trim()}" no nome já usam este.` : ""}
              </span>
            </label>
          ) : ins ? (
            <p className="pr-dica">Todos os pratos que usam {ins.nome} passam a usar o custo deste preparo. No prato dá para marcar "Cru" se for usado cru.</p>
          ) : null}

          {erro && <p className="fin-erro">{erro}</p>}
          <div className="pr-botoes">
            {ed &&
              (apagar ? (
                <button
                  type="button"
                  className="fin-btn-perigo"
                  disabled={salvando}
                  onClick={tirar}
                >
                  Tirar mesmo
                </button>
              ) : (
                <button
                  type="button"
                  className="pr-tirar"
                  onClick={() => setApagar(true)}
                >
                  Tirar preparo
                </button>
              ))}
            <button
              type="button"
              className="btn-verde"
              disabled={salvando}
              onClick={salvar}
            >
              {salvando ? "Salvando…" : "Salvar preparo"}
            </button>
          </div>
        </div>
      </div>
      {escolher && (
        <EscolherIngrediente
          titulo={
            escolher === "principal" ? "O que entra cru" : "O que vai junto"
          }
          lista={
            escolher === "principal"
              ? naoPrincipais
              : insumos.filter(
                  (i) =>
                    i.id !== principal &&
                    !itens.some((x) => x.insumoId === i.id),
                )
          }
          escolher={escolhido}
          novo={(t) => {
            setNovo({ nome: t, para: escolher });
            setEscolher(null);
          }}
          fechar={() => setEscolher(null)}
        />
      )}
    </>
  );
}

/** Liga ao preparo as linhas deste ingrediente nos pratos com o nome dele (só as que ainda estão no padrão). Devolve os nomes. */
async function pratosPeloNome(insumoId, preparoId, nomePreparo) {
  const [fs, ps] = await Promise.all([getDocs(collection(db, ...L(), "fichas")).catch(() => null), getDocs(collection(db, ...L(), "produtos")).catch(() => null)]);
  if (!fs) return [];
  const nomeProd = Object.fromEntries((ps?.docs || []).map((d) => [d.id, d.data().nome]));
  const mudou = [];
  await Promise.all(
    fs.docs.map((d) => {
      const f = d.data();
      const prato = nomeProd[d.id] || f.nome || "";
      if (!pratoDoPreparo(prato, nomePreparo)) return null;
      const poe = (l) => (l?.insumoId === insumoId && !l.preparo ? { ...l, preparo: preparoId } : l);
      const itens = (f.itens || []).map(poe);
      const vItens = (f.variaPor?.itens || []).map(poe);
      if (JSON.stringify(itens) === JSON.stringify(f.itens || []) && JSON.stringify(vItens) === JSON.stringify(f.variaPor?.itens || [])) return null;
      mudou.push(prato);
      return setDoc(doc(db, ...L(), "fichas", d.id), { ...f, itens, ...(f.variaPor ? { variaPor: { ...f.variaPor, itens: vItens } } : {}), atualizadoEm: new Date().toISOString() }).catch(() => {});
    })
  );
  return mudou;
}
