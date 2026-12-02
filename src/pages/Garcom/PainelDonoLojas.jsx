// Painel do Dono: Raio-X de cada loja. Dinheiro do período (vendas, custo, maquininha, despesas, perdas,
// retiradas e o lucro estimado), cardápio (quantos produtos, ativos, acabados, sem custo, sem foto),
// estoque (ingredientes acabando e o dinheiro parado), caixa de agora, equipe e mesas.
import { useEffect, useMemo, useState } from "react";
import { collection, doc, getDoc, getDocs, query, where } from "../../firestore";
import { dbDono } from "../../donoAuth";
import { calcularFinancas, juntarVendas } from "../../utils/financas";
import { lerTaxas } from "../../utils/taxas";
import { resumoSaidas } from "../../utils/perdas";
import { custoDaFicha, mostrarQtd } from "../../utils/insumos";

const moeda = (v) => Number(v || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const isoDia = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const hora = (iso) => (iso ? new Date(iso).toLocaleString("pt-BR", { weekday: "short", hour: "2-digit", minute: "2-digit" }) : "");
const lista = (nomes, n = 4) => (nomes.length > n ? `${nomes.slice(0, n).join(", ")} e mais ${nomes.length - n}` : nomes.join(", "));

async function col(lojaId, nome, ...filtros) {
  try {
    const ref = collection(dbDono, "mesasLojas", lojaId, nome);
    const s = await getDocs(filtros.length ? query(ref, ...filtros) : ref);
    return s.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch {
    return [];
  }
}

async function carregarLoja(lojaId) {
  const [produtos, categorias, estoque, insumos, custos, fichas, despesas, caixas, mesas, perdas, fotos, cfg] = await Promise.all([
    col(lojaId, "produtos"),
    col(lojaId, "categorias"),
    col(lojaId, "estoque"),
    col(lojaId, "insumos"),
    col(lojaId, "custos"),
    col(lojaId, "fichas"),
    col(lojaId, "despesas"),
    col(lojaId, "caixas", where("status", "==", "aberto")),
    col(lojaId, "mesas"),
    col(lojaId, "insumosMov", where("tipo", "==", "perda")),
    col(lojaId, "fotos"),
    getDoc(doc(dbDono, "mesasLojas", lojaId, "configuracoes", "loja")).then((s) => s.data() || {}).catch(() => ({})),
  ]);
  return { produtos, categorias, estoque, insumos, custos, fichas, despesas, caixas, mesas, perdas, fotos, cfg };
}

function raioX(loja, extra, de, ate) {
  const { produtos, categorias, estoque, insumos, custos: custosDocs, fichas, despesas, caixas, mesas, perdas, fotos, cfg } = extra;
  const insPorId = Object.fromEntries(insumos.map((i) => [i.id, i]));
  const custos = {};
  custosDocs.forEach((c) => typeof c.custo === "number" && (custos[c.id] = c.custo));
  fichas.forEach((fi) => {
    const c = custoDaFicha(fi, insPorId);
    if (c !== null) custos[fi.id] = c;
  });
  const saidas = resumoSaidas(perdas, de, ate);
  const f = calcularFinancas({ vendas: juntarVendas(loja.dias, loja.hoje), produtos, custos, lancamentos: despesas, taxas: lerTaxas(cfg), de, ate, perdas: saidas.perdas });

  const ativos = produtos.filter((p) => p.ativo !== false);
  const foraHoje = ativos.filter((p) => p.foraHoje || p.acabouEm);
  const semCusto = ativos.filter((p) => typeof custos[p.id] !== "number");
  const fotoIds = new Set(fotos.map((x) => x.id));
  const semFoto = ativos.filter((p) => !fotoIds.has(p.id));
  const nomeProd = Object.fromEntries(produtos.map((p) => [p.id, p.nome]));
  const estoqueZerado = estoque.filter((e) => e.minimo !== undefined && Number(e.quantidade || 0) <= 0 && nomeProd[e.id]);
  const insAtivos = insumos.filter((i) => i.ativo !== false);
  const insBaixo = insAtivos.filter((i) => Number(i.minimo || 0) > 0 && Number(i.quantidade || 0) <= Number(i.minimo || 0));
  const insZerado = insAtivos.filter((i) => Number(i.quantidade || 0) <= 0);
  const valorEstoque = insAtivos.reduce((s, i) => s + Math.max(0, Number(i.quantidade || 0)) * (typeof i.custo === "number" ? i.custo : 0), 0);
  const caixa = caixas[0] || null;
  const mesasAbertas = (loja.abertos || []).filter((x) => x.tipo === "mesa" && x.status === "aberto");
  const antigas = mesasAbertas.filter((x) => {
    const t = Date.parse(x.salvoEm || x.criadoEm?.toDate?.() || "");
    return t && Date.now() - t > 3 * 3600000;
  });

  const alertas = [];
  if (caixa && Date.now() - Date.parse(caixa.abertoEm) > 18 * 3600000) alertas.push(`Caixa aberto desde ${hora(caixa.abertoEm)}: esqueceram de fechar?`);
  if (insBaixo.length) alertas.push(`Comprar: ${lista(insBaixo.map((i) => `${i.nome} (${mostrarQtd(i.quantidade, i.unidade)})`))}`);
  if (estoqueZerado.length) alertas.push(`Sem estoque: ${lista(estoqueZerado.map((e) => nomeProd[e.id]))}`);
  if (antigas.length) alertas.push(`${antigas.length} ${antigas.length === 1 ? "mesa aberta" : "mesas abertas"} há mais de 3 horas`);
  if (f.vendidoSemCusto > 0) alertas.push(`R$ ${moeda(f.vendidoSemCusto)} vendidos em produtos sem custo: o lucro real é menor que o mostrado`);
  if (f.lucro < 0 && f.vendas > 0) alertas.push(`A loja está no prejuízo neste período (R$ ${moeda(Math.abs(f.lucro))})`);

  return { f, saidas, ativos, produtos, categorias, foraHoje, semCusto, semFoto, estoqueZerado, insAtivos, insBaixo, insZerado, valorEstoque, caixa, mesas, mesasAbertas, alertas };
}

function Linha({ rotulo, valor, sub, tom }) {
  return (
    <div className={`pdl-linha ${tom || ""}`}>
      <span>{rotulo}{sub && <small>{sub}</small>}</span>
      <b>{valor}</b>
    </div>
  );
}

/** Loja sem nenhum custo cadastrado (plano Básico, sem Ingredientes): o "lucro" seria igual à venda. Não mostra. */
const semCustos = (f) => Number(f.vendas) > 0 && !Number(f.custoProdutos) && Number(f.vendidoSemCusto) > 0;

export default function PainelDonoLojas({ lojas, ini, fim, versao }) {
  const [extras, setExtras] = useState({});
  const [aberta, setAberta] = useState(lojas.length === 1 ? lojas[0]?.id : null);
  const de = isoDia(ini);
  const ate = isoDia(new Date(fim.getTime() - 1));
  const ids = lojas.map((l) => l.id).join(",");

  useEffect(() => {
    let vivo = true;
    lojas.forEach((l) => carregarLoja(l.id).then((x) => vivo && setExtras((e) => ({ ...e, [l.id]: x }))));
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids, versao]);

  const dados = useMemo(() => lojas.map((l) => ({ l, r: extras[l.id] ? raioX(l, extras[l.id], de, ate) : null })), [lojas, extras, de, ate]);
  const prontas = dados.filter((d) => d.r);
  const soma = (fn) => prontas.reduce((s, d) => s + fn(d.r), 0);

  return (
    <section className="pd-bloco pdl">
      <h2>Raio-X {lojas.length > 1 ? "das lojas" : "da loja"} <small>{prontas.length < lojas.length ? "carregando…" : "dinheiro, cardápio, estoque e equipe"}</small></h2>

      {lojas.length > 1 && prontas.length === lojas.length && (
        <div className="pdl-tabela" role="table">
          <div className="pdl-tr pdl-th" role="row">
            <span>Loja</span><span>Vendeu</span><span>Lucro est.</span><span>Margem</span><span>Perdas</span><span>Produtos</span><span>Comprar</span>
          </div>
          {prontas.map(({ l, r }) => (
            <button type="button" key={l.id} className="pdl-tr" role="row" onClick={() => setAberta(l.id)}>
              <span><i style={{ background: l.cor }} />{l.nome}</span>
              <span>R$ {moeda(r.f.vendas)}</span>
              {semCustos(r.f) ? <span className="pdl-sem">sem custos</span> : <span className={r.f.lucro < 0 ? "menos" : "mais"}>R$ {moeda(r.f.lucro)}</span>}
              <span>{semCustos(r.f) || r.f.margem === null || r.f.margem === undefined ? "—" : `${Math.round(r.f.margem)}%`}</span>
              <span>R$ {moeda(r.saidas.perdas)}</span>
              <span>{r.ativos.length}</span>
              <span className={r.insBaixo.length ? "alerta" : ""}>{r.insBaixo.length || "—"}</span>
            </button>
          ))}
          <div className="pdl-tr pdl-total" role="row">
            <span>Total</span>
            <span>R$ {moeda(soma((r) => r.f.vendas))}</span>
            {prontas.every(({ r }) => semCustos(r.f)) ? <span className="pdl-sem">sem custos</span> : <span className={soma((r) => r.f.lucro) < 0 ? "menos" : "mais"}>R$ {moeda(soma((r) => r.f.lucro))}</span>}
            <span>{!prontas.every(({ r }) => semCustos(r.f)) && soma((r) => r.f.vendas) > 0 ? `${Math.round((soma((r) => r.f.lucro) / soma((r) => r.f.vendas)) * 100)}%` : "—"}</span>
            <span>R$ {moeda(soma((r) => r.saidas.perdas))}</span>
            <span>{soma((r) => r.ativos.length)}</span>
            <span>{soma((r) => r.insBaixo.length) || "—"}</span>
          </div>
        </div>
      )}

      <div className="pdl-lojas">
        {dados.map(({ l, r }) => {
          const aberto = aberta === l.id || lojas.length === 1;
          return (
            <article key={l.id} className={`pdl-loja ${aberto ? "aberta" : ""}`}>
              <button type="button" className="pdl-loja-topo" onClick={() => setAberta(aberto && lojas.length > 1 ? null : l.id)}>
                <span className="pdl-cor" style={{ background: l.cor }} />
                <span className="pdl-nome">
                  <b>{l.nome}</b>
                  <small>
                    {!r ? "carregando…" : r.caixa ? `Caixa aberto · ${hora(r.caixa.abertoEm)}${r.caixa.abertoPor ? ` · ${String(r.caixa.abertoPor).split("@")[0]}` : ""}` : "Caixa fechado"}
                  </small>
                </span>
                {r && <span className={`pdl-pill ${r.alertas.length ? "alerta" : "ok"}`}>{r.alertas.length ? `${r.alertas.length} ${r.alertas.length === 1 ? "aviso" : "avisos"}` : "tudo certo"}</span>}
                {lojas.length > 1 && <span className="pdl-seta" aria-hidden="true">{aberto ? "▴" : "▾"}</span>}
              </button>

              {r && aberto && (
                <div className="pdl-corpo">
                  {r.alertas.length > 0 && (
                    <ul className="pdl-alertas">
                      {r.alertas.map((a) => <li key={a}>{a}</li>)}
                    </ul>
                  )}
                  <div className="pdl-grupos">
                    <div className="pdl-grupo">
                      <h3>Dinheiro no período</h3>
                      <Linha rotulo="Vendeu" valor={`R$ ${moeda(r.f.vendas)}`} sub={`${r.f.pedidos} pedidos · ticket R$ ${moeda(r.f.ticket)}`} />
                      <Linha rotulo="Custo dos produtos" valor={`− R$ ${moeda(r.f.custoProdutos)}`} />
                      <Linha rotulo="Taxa da maquininha" valor={`− R$ ${moeda(r.f.maquininha)}`} />
                      <Linha rotulo="Despesas fixas" valor={`− R$ ${moeda(r.f.fixas)}`} sub="aluguel, funcionários, contas" />
                      <Linha rotulo="Outras despesas" valor={`− R$ ${moeda(r.f.variaveis)}`} />
                      <Linha rotulo="Perdas de comida" valor={`− R$ ${moeda(r.saidas.perdas)}`} sub={r.saidas.porMotivo.filter((m) => m.grupo !== "saida").slice(0, 3).map((m) => `${m.nome} ${m.vezes}x`).join(", ") || ""} />
                      <Linha rotulo="Lucro estimado" valor={semCustos(r.f) ? "sem custos" : `R$ ${moeda(r.f.lucro)}`} sub={[r.f.margem === null || r.f.margem === undefined ? "" : `margem de ${Math.round(r.f.margem)}%`, r.f.vendidoSemCusto > 0 ? `parcial: ${r.f.semCusto} produtos vendidos sem custo` : ""].filter(Boolean).join(" · ")} tom={r.f.lucro < 0 ? "menos forte" : "mais forte"} />
                      <Linha rotulo="Compras de mercadoria" valor={`R$ ${moeda(r.f.compras)}`} />
                      <Linha rotulo="Retiradas do dono" valor={`R$ ${moeda(r.f.retiradas)}`} />
                      <Linha rotulo="Saiu sem venda" valor={`R$ ${moeda(r.saidas.saidas)}`} sub="equipe, doação, cortesia, dono" />
                      {r.f.equilibrio ? <Linha rotulo="Precisa vender para pagar as fixas" valor={`R$ ${moeda(r.f.equilibrio)}`} /> : null}
                    </div>

                    <div className="pdl-grupo">
                      <h3>Cardápio</h3>
                      <Linha rotulo="Produtos" valor={r.ativos.length} sub={r.produtos.length > r.ativos.length ? `${r.produtos.length - r.ativos.length} desativados` : ""} />
                      <Linha rotulo="Categorias" valor={r.categorias.length} />
                      <Linha rotulo="Fora hoje / acabou" valor={r.foraHoje.length} sub={lista(r.foraHoje.map((p) => p.nome), 3)} tom={r.foraHoje.length ? "atencao" : ""} />
                      <Linha rotulo="Sem custo cadastrado" valor={r.semCusto.length} sub={r.semCusto.length ? "o lucro deles não aparece" : "todos com custo"} tom={r.semCusto.length ? "atencao" : ""} />
                      <Linha rotulo="Sem foto" valor={r.semFoto.length} />
                      <Linha rotulo="Mais vendido" valor={r.f.produtos[0] ? `${r.f.produtos[0].qtd}x` : "—"} sub={r.f.produtos[0]?.nome || ""} />
                      <Linha rotulo="Menor margem" valor={(() => { const m = r.f.produtos.filter((p) => p.margem !== null && p.qtd > 0).sort((a, b) => a.margem - b.margem)[0]; return m ? `${Math.round(m.margem)}%` : "—"; })()} sub={r.f.produtos.filter((p) => p.margem !== null && p.qtd > 0).sort((a, b) => a.margem - b.margem)[0]?.nome || ""} />
                    </div>

                    <div className="pdl-grupo">
                      <h3>Estoque</h3>
                      <Linha rotulo="Ingredientes" valor={r.insAtivos.length} />
                      <Linha rotulo="Abaixo do mínimo" valor={r.insBaixo.length} sub={lista(r.insBaixo.map((i) => i.nome), 3)} tom={r.insBaixo.length ? "atencao" : ""} />
                      <Linha rotulo="Zerados" valor={r.insZerado.length} sub={lista(r.insZerado.map((i) => i.nome), 3)} tom={r.insZerado.length ? "atencao" : ""} />
                      <Linha rotulo="Produtos sem estoque" valor={r.estoqueZerado.length} />
                      <Linha rotulo="Dinheiro parado no estoque" valor={`R$ ${moeda(r.valorEstoque)}`} />
                    </div>

                    <div className="pdl-grupo">
                      <h3>Loja agora</h3>
                      <Linha rotulo="Caixa" valor={r.caixa ? "aberto" : "fechado"} sub={r.caixa ? `com R$ ${moeda(r.caixa.valorInicial)} de troco` : ""} />
                      <Linha rotulo="Mesas cadastradas" valor={r.mesas.length} />
                      <Linha rotulo="Mesas abertas" valor={r.mesasAbertas.length} />
                      <Linha rotulo="Pessoas com acesso" valor={l.membros ?? "—"} />
                      <Linha rotulo="Formas de pagamento" valor="" sub={r.f.formas.map((x) => `${x.nome} R$ ${moeda(x.valor)}`).join(" · ") || "nenhuma venda"} />
                    </div>
                  </div>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
