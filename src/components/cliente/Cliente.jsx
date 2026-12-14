// Telas do cliente (QR Code da mesa e cardápio online): cabeçalho da loja, cardápio inteiro por seções
// (categorias presas no topo, que acompanham a rolagem), barra da sacola e a sacola.
// A lógica do pedido continua em cada página; aqui é só a aparência e a navegação.
import { useEffect, useMemo, useRef, useState } from "react";
import { abreEscolha, detalhesMontagem, precosDoCardapio, tipoDe } from "../../utils/montagem";
import { collection, getDocs } from "../../firestore";
import { db } from "../../firebase";
import { L, MULTI, getLoja } from "../../loja";
import { mesasApi } from "../../tenant";
import { useRecurso } from "../../recursos";
import "./Cliente.css";

const MAIS_VENDIDOS = "Mais vendidos";
const semAcentoNome = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

/** Loja de um aparelho só (e a demonstração): conta direto nos dias fechados e no dia de hoje. */
async function contarNaLoja() {
  const desde = Date.now() - 30 * 86400000;
  const [dias, hoje] = await Promise.all([getDocs(collection(db, ...L(), "relatorioGerencial")), getDocs(collection(db, ...L(), "vendasDia"))]);
  const soma = new Map();
  const conta = (it, qtd) => {
    const nome = String(it.nomeBase || String(it.nome || "").split(" — ")[0]).trim();
    if (!nome || !(qtd > 0)) return;
    const k = nome.toLowerCase();
    soma.set(k, { nome, qtd: (soma.get(k)?.qtd || 0) + qtd });
  };
  dias.docs.forEach((d) => {
    const v = d.data();
    if ((v.criadoEm?.toMillis?.() ?? Date.now()) < desde) return;
    (v.produtos || []).forEach((p) => conta(p, Number(p.qtd || 0)));
  });
  hoje.docs.forEach((d) => (d.data().itens || []).forEach((it) => conta(it, Number(it.qtd || it.quantidade || 0))));
  return [...soma.values()].sort((a, b) => b.qtd - a.qtd).slice(0, 15);
}

/** Os mais vendidos da loja (todas as vendas dos últimos 30 dias, contadas pelo servidor). */
function useMaisVendidos() {
  const ligado = useRecurso("mais-vendidos");
  const [nomes, setNomes] = useState([]);
  useEffect(() => {
    if (!ligado) return setNomes([]);
    let vivo = true;
    const busca = MULTI
      ? getLoja()
        ? mesasApi("mais-vendidos", { loja: getLoja() }, false).then((r) => (Array.isArray(r.nomes) ? r.nomes : []))
        : Promise.resolve([])
      : contarNaLoja();
    busca.then((n) => vivo && setNomes(n)).catch(() => {});
    return () => {
      vivo = false;
    };
  }, [ligado]);
  return nomes;
}

export const moeda = (v) => Number(v || 0).toFixed(2).replace(".", ",");

/** Telas do cliente são sempre claras: o tema escuro salvo no aparelho (do sistema da equipe) não vale aqui. */
export function useTemaClaro() {
  useEffect(() => {
    document.body.classList.remove("dark");
    return () => {
      // Saiu da tela do cliente para a da equipe: volta o tema escolhido neste aparelho.
      let tema = "";
      try {
        tema = localStorage.getItem("tema") || "";
      } catch {
        /* sem armazenamento */
      }
      if (tema === "dark") document.body.classList.add("dark");
    };
  }, []);
}
const semAcento = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const idDaSecao = (nome) => `cl-sec-${semAcento(nome).replace(/[^a-z0-9]+/g, "-")}`;

/** Cabeçalho da loja: inicial do nome, nome, selos (Aberto, Mesa 4, Entrega) e os atalhos. */
export function ClienteTopo({ nome, selos = [], linha, acoes = [], aviso, children }) {
  const inicial = String(nome || "?").trim().charAt(0).toUpperCase() || "?";
  return (
    <header className="cl-topo">
      <div className="cl-capa" aria-hidden="true" />
      <div className="cl-topo-corpo">
        <div className="cl-loja">
          <span className="cl-logo" aria-hidden="true">{inicial}</span>
          <div className="cl-loja-txt">
            <h1>{nome || "Cardápio"}</h1>
            {linha && <p>{linha}</p>}
          </div>
        </div>
        {selos.length > 0 && (
          <div className="cl-selos">
            {selos.filter(Boolean).map((s, i) => (
              <span key={i} className={`cl-selo ${s.tom || ""}`}>{s.texto}</span>
            ))}
          </div>
        )}
        {aviso && <p className="cl-aviso">{aviso}</p>}
        {acoes.filter(Boolean).length > 0 && (
          <div className="cl-acoes">
            {acoes.filter(Boolean).map((a) =>
              a.href ? (
                <a key={a.texto} className="cl-acao" href={a.href} target="_blank" rel="noopener noreferrer">
                  <span aria-hidden="true">{a.icone}</span>
                  <b>{a.texto}</b>
                  {a.sub && <small>{a.sub}</small>}
                </a>
              ) : (
                <button key={a.texto} type="button" className={`cl-acao ${a.destaque ? "destaque" : ""}`} onClick={a.onClick} disabled={a.disabled}>
                  <span aria-hidden="true">{a.icone}</span>
                  <b>{a.texto}</b>
                  {a.sub && <small>{a.sub}</small>}
                </button>
              )
            )}
          </div>
        )}
        {children}
      </div>
    </header>
  );
}

/** Um produto da lista: nome, o que vem, preço (ou preços por tamanho), foto à direita e o +. */
function Produto({ item, n, off: esgotado, foto, emoji, montar, onTocar, posicao }) {
  // Self-service (por quilo): o cliente vê o preço do quilo; quem pesa e lança é a equipe, no balcão.
  const balcao = item.porKg === true;
  // Preço a consultar: o cliente vê, mas pede ao atendente (o preço é combinado na hora).
  const consultar = item.aConsultar === true;
  const off = esgotado || balcao || consultar;
  const precos = balcao || consultar ? null : precosDoCardapio(item);
  const escolhe = abreEscolha(item, montar);
  return (
    <button type="button" className={`cl-prod ${n ? "sel" : ""} ${off ? "off" : ""}`} onClick={() => onTocar(item)} disabled={off}>
      <span className="cl-prod-txt">
        {posicao && <span className="cl-prod-top">{posicao}º mais vendido</span>}
        <strong>{item.nome}</strong>
        {Array.isArray(item.combo) && item.combo.length > 0 ? (
          <span className="cl-prod-vem">{item.combo.map((c) => `${c.qtd > 1 ? `${c.qtd}x ` : ""}${c.nome}`).join(" + ")}</span>
        ) : (
          (item.montagem?.vem || []).length > 0 && <span className="cl-prod-vem">{item.montagem.vem.join(", ")}</span>
        )}
        {precos ? (
          <span className="cl-prod-precos">
            {precos.map((x) => (
              <span key={x.nome}>
                <small>{x.nome}</small> R$ {moeda(x.preco)}
              </span>
            ))}
          </span>
        ) : (
          <span className="cl-prod-preco">{consultar ? "Preço a consultar" : `R$ ${moeda(item.preco)}${balcao ? " o kg" : ""}`}</span>
        )}
        {item.peso > 0 && <span className="cl-prod-peso">Prato com {item.peso >= 1 ? `${String(Math.round(item.peso * 100) / 100).replace(".", ",")} kg` : `${Math.round(item.peso * 1000)} g`}</span>}
        {esgotado ? <span className="cl-prod-esgotado">Esgotado</span> : consultar ? <span className="cl-prod-balcao">Peça ao atendente</span> : balcao ? <span className="cl-prod-balcao">Self-service: monte e pese no balcão</span> : escolhe && <span className="cl-prod-montar">{{ prato: "Montar o prato", lanche: "Montar o lanche", sabor: "Escolher o sabor", recheio: "Escolher" }[tipoDe(item)] || "Escolher"} ›</span>}
      </span>
      <span className="cl-prod-foto">
        {foto ? <img src={foto} alt="" loading="lazy" /> : <span className="cl-prod-emoji" aria-hidden="true">{emoji}</span>}
        {!off && <span className={`cl-prod-mais ${n ? "com" : ""}`} aria-hidden="true">{n ? n : "+"}</span>}
      </span>
    </button>
  );
}

/**
 * Cardápio inteiro, uma seção por categoria. A faixa de categorias fica presa no topo e marca a seção que
 * está na tela; tocar numa categoria rola até ela. A busca procura em tudo.
 */
export function CardapioCliente({ categorias: lista, contagem, onTocar, emoji, indisponivel, montar = true, fotos = null }) {
  const vendidos = useMaisVendidos();
  // Os 3 mais vendidos que estão no cardápio agora (e não esgotados) aparecem primeiro.
  const categorias = useMemo(() => {
    if (!vendidos.length) return lista;
    const porNome = new Map();
    lista.forEach((c) => (c.itens || []).forEach((i) => { if (!porNome.has(semAcentoNome(i.nome))) porNome.set(semAcentoNome(i.nome), { ...i, _cat: c.categoria }); }));
    const top = [];
    for (const v of vendidos) {
      const i = porNome.get(semAcentoNome(v.nome));
      if (i && !i.aConsultar && !(indisponivel && indisponivel(i)) && !top.some((t) => t.id === i.id)) top.push(i);
      if (top.length === 3) break;
    }
    return top.length ? [{ categoria: MAIS_VENDIDOS, itens: top, destaque: true }, ...lista] : lista;
  }, [lista, vendidos, indisponivel]);
  const [busca, setBusca] = useState("");
  const [ativa, setAtiva] = useState(categorias[0]?.categoria || "");
  const faixa = useRef(null);

  // Marca na faixa a categoria que está aparecendo (a última seção cujo título já passou do topo).
  useEffect(() => {
    if (busca.trim()) return undefined;
    const aoRolar = () => {
      let atual = categorias[0]?.categoria || "";
      for (const c of categorias) {
        const el = document.getElementById(idDaSecao(c.categoria));
        if (el && el.getBoundingClientRect().top <= 140) atual = c.categoria;
      }
      setAtiva((a) => (a === atual ? a : atual));
    };
    aoRolar();
    window.addEventListener("scroll", aoRolar, { passive: true });
    return () => window.removeEventListener("scroll", aoRolar);
  }, [categorias, busca]);

  // A categoria marcada fica visível na faixa (rola a faixa para o lado).
  useEffect(() => {
    const b = faixa.current?.querySelector(`[data-cat="${CSS.escape(ativa)}"]`);
    if (b && faixa.current) faixa.current.scrollTo({ left: b.offsetLeft - 16, behavior: "smooth" });
  }, [ativa]);

  const achados = useMemo(() => {
    const q = semAcento(busca.trim());
    if (!q) return null;
    return lista.flatMap((c) => (c.itens || []).map((i) => ({ ...i, _cat: c.categoria }))).filter((i) => semAcento(i.nome).includes(q) || semAcento((i.montagem?.vem || []).join(" ")).includes(q));
  }, [busca, lista]);

  const ir = (cat) => {
    setAtiva(cat);
    const el = document.getElementById(idDaSecao(cat));
    if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 118, behavior: "smooth" });
  };

  const produto = (item, cat, posicao) => (
    <Produto key={item.id} item={item} n={contagem(item)} off={indisponivel ? indisponivel(item) : false} foto={fotos?.[item.id]} emoji={emoji ? emoji(item._cat || cat) : "🍽️"} montar={montar} onTocar={onTocar} posicao={posicao} />
  );
  const rotulo = (c) => (c.destaque ? "★ " : emoji ? `${emoji(c.categoria)} ` : "");

  return (
    <div className="cl-cardapio">
      <div className="cl-fixo">
        <input className="cl-busca" type="search" placeholder="Buscar no cardápio" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar no cardápio" />
        {!achados && (
          <nav className="cl-cats" ref={faixa} aria-label="Categorias">
            {categorias.map((c) => (
              <button type="button" key={c.categoria} data-cat={c.categoria} className={c.categoria === ativa ? "ativa" : ""} onClick={() => ir(c.categoria)}>
                {rotulo(c)}
                {c.categoria}
              </button>
            ))}
          </nav>
        )}
      </div>

      {achados ? (
        <section className="cl-secao">
          <h2>{achados.length ? `${achados.length} ${achados.length === 1 ? "resultado" : "resultados"}` : "Nada encontrado"}</h2>
          <div className="cl-lista">{achados.map((i) => produto(i, i._cat))}</div>
        </section>
      ) : (
        categorias.map((c) => (
          <section key={c.categoria} id={idDaSecao(c.categoria)} className={`cl-secao ${c.destaque ? "cl-secao-top" : ""}`}>
            <h2>
              {rotulo(c)}
              {c.categoria}
              {c.destaque ? <small>da casa</small> : <small>{(c.itens || []).length}</small>}
            </h2>
            {c.destaque ? (
              <div className="cl-top-lista">
                {(c.itens || []).map((i, k) => {
                  const n = contagem(i);
                  const precos = precosDoCardapio(i);
                  const preco = precos ? Math.min(...precos.map((x) => Number(x.preco || 0))) : i.preco;
                  return (
                    <button type="button" key={i.id} className={`cl-top ${n ? "sel" : ""}`} onClick={() => onTocar(i)}>
                      <span className="cl-top-foto">
                        {fotos?.[i.id] ? <img src={fotos[i.id]} alt="" loading="lazy" /> : <span aria-hidden="true">{emoji ? emoji(i._cat) : "🍽️"}</span>}
                        <span className="cl-top-pos">{k + 1}º</span>
                        <span className={`cl-prod-mais ${n ? "com" : ""}`} aria-hidden="true">{n ? n : "+"}</span>
                      </span>
                      <strong>{i.nome}</strong>
                      <span className="cl-top-preco">{precos ? "a partir de " : ""}R$ {moeda(preco)}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="cl-lista">{(c.itens || []).map((i) => produto(i, c.categoria))}</div>
            )}
          </section>
        ))
      )}
    </div>
  );
}

/** Barra presa embaixo: a sacola (ou outra ação, como a conta da mesa). */
export function BarraSacola({ qtd, total, texto = "Ver sacola", onClick, secundario }) {
  return (
    <div className="cl-barra">
      {secundario}
      {qtd > 0 && (
        <button type="button" className="cl-barra-btn" onClick={onClick}>
          <span className="cl-barra-qtd">
            <b>{qtd}</b>
          </span>
          <span>{texto}</span>
          <strong>R$ {moeda(total)}</strong>
        </button>
      )}
    </div>
  );
}

/** Janela que sobe de baixo (sacola, conta da mesa). */
export function Folha({ titulo, onFechar, children, rodape }) {
  useEffect(() => {
    const antes = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = antes;
    };
  }, []);
  return (
    <div className="cl-folha-fundo" onClick={onFechar}>
      <div className="cl-folha" role="dialog" aria-label={titulo} onClick={(e) => e.stopPropagation()}>
        <div className="cl-folha-topo">
          <h2>{titulo}</h2>
          <button type="button" className="cl-x" onClick={onFechar} aria-label="Fechar">✕</button>
        </div>
        <div className="cl-folha-corpo">{children}</div>
        {rodape && <div className="cl-folha-rodape">{rodape}</div>}
      </div>
    </div>
  );
}

export { detalhesMontagem };

/** Itens da sacola: foto, nome, as escolhas em lista, − quantidade +, editar e o valor de cada linha. */
export function ItensSacola({ linhas, onMais, onMenos, onEditar, podeEditar = () => false, fotos = null, nomeBase = null }) {
  if (!linhas.length) return <p className="cl-vazio">A sacola está vazia. Toque nos produtos para pedir.</p>;
  return (
    <ul className="cl-itens">
      {linhas.map((l) => {
        const det = detalhesMontagem(l.montagem);
        const foto = fotos?.[l.produtoId];
        return (
          <li key={l.chave} className={foto ? "com-foto" : ""}>
            {foto && <img className="cl-item-foto" src={foto} alt="" loading="lazy" />}
            <div className="cl-item-txt">
              <strong>{(l.montagem && nomeBase?.(l)) || l.nome}</strong>
              {det.length > 0 ? (
                <ul className="cl-item-det">
                  {det.map((d, k) => (
                    <li key={k}>{d}</li>
                  ))}
                </ul>
              ) : (
                <small>R$ {moeda(l.preco)} cada</small>
              )}
              {l.montagem && podeEditar(l) && (
                <button type="button" className="cl-link" onClick={() => onEditar(l)}>
                  Editar
                </button>
              )}
            </div>
            <div className="cl-qtd">
              <button type="button" onClick={() => onMenos(l.chave)} aria-label={`Tirar 1 ${l.nome}`}>{l.quantidade === 1 ? "🗑️" : "−"}</button>
              <b>{l.quantidade}</b>
              <button type="button" onClick={() => onMais(l.chave)} aria-label={`Mais 1 ${l.nome}`}>+</button>
            </div>
            <strong className="cl-item-valor">R$ {moeda(l.preco * l.quantidade)}</strong>
          </li>
        );
      })}
    </ul>
  );
}
