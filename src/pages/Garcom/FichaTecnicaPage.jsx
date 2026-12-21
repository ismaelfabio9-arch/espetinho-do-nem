// Ficha técnica: tudo sobre o custo de UM produto numa tela só (identificação, ingredientes, preparo e
// rendimento, e o preço de venda), sem precisar ir em Produtos, Preparos e Preço certo separados.
// Não recalcula nada sozinha: reaproveita a mesma ficha de ingredientes do cadastro do produto
// (FichaDoProduto, com o resumo de preço/lucro já embutido) e o mesmo cadastro de preparo (EditarPreparo).
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { collection, doc, onSnapshot } from "../../firestore";
import { db } from "../../firebase";
import { L } from "../../loja";
import { FichaDoProduto } from "../../components/FichaTecnica";
import { opcoesParaEditar } from "../../components/EditorOpcoes";
import { gruposDaFicha } from "./Produtos";
import { EditarPreparo } from "./Preparos";
import { custoPronto, itensJuntos, rendimentoDe, textoRende, unidadeDe } from "../../utils/insumos";
import { tipoDe } from "../../utils/montagem";
import "../../styles/Garcom/Produtos.css";
import "../../styles/Garcom/Financas.css";
import "../../styles/Garcom/Insumos.css";

const fmt = (v) => Number(v || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const R = (v) => `R$ ${fmt(v)}`;
const sem = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

function useColecao(nome) {
  const [lista, setLista] = useState(null);
  useEffect(() => onSnapshot(collection(db, ...L(), nome), (s) => setLista(s.docs.map((d) => ({ id: d.id, ...d.data() }))), () => setLista([])), [nome]);
  return lista;
}

export default function FichaTecnicaPage() {
  const produtos = useColecao("produtos");
  const insumos = useColecao("insumos");
  const [params, setParams] = useSearchParams();
  const [busca, setBusca] = useState("");
  const [criarPreparo, setCriarPreparo] = useState(null); // true (novo) ou { insumo, preparo } (editar)
  const selecionadoId = params.get("produto") || "";

  const ativos = useMemo(
    () => (produtos || []).filter((p) => p.nome && p.ativo !== false).sort((a, b) => String(a.nome).localeCompare(String(b.nome), "pt-BR")),
    [produtos]
  );
  const insumosAtivos = useMemo(() => (insumos || []).filter((i) => i.ativo !== false).sort((a, b) => String(a.nome).localeCompare(String(b.nome), "pt-BR")), [insumos]);
  const porIdInsumo = useMemo(() => Object.fromEntries((insumos || []).map((i) => [i.id, i])), [insumos]);
  const produto = ativos.find((p) => p.id === selecionadoId) || null;

  const [ficha, setFicha] = useState(undefined); // fichas/{produto.id}, para achar os preparos usados
  useEffect(() => {
    if (!produto) return undefined;
    setFicha(undefined);
    return onSnapshot(doc(db, ...L(), "fichas", produto.id), (s) => setFicha(s.exists() ? s.data() : null), () => setFicha(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [produto?.id]);

  function escolher(p) {
    const np = new URLSearchParams(params);
    np.set("produto", p.id);
    setParams(np, { replace: true });
  }
  function trocar() {
    const np = new URLSearchParams(params);
    np.delete("produto");
    setParams(np, { replace: true });
    setBusca("");
  }

  if (produtos === null || insumos === null) {
    return (
      <div className="container relatorio-page fin-page">
        <p className="fin-carregando"><span className="if-carrega" aria-hidden="true"><i /></span>Carregando…</p>
      </div>
    );
  }

  // Ingredientes desta ficha que já têm preparo (arroz cozido, frango grelhado…), para mostrar e editar aqui mesmo.
  const idsDaFicha = [...new Set([...(ficha ? itensJuntos(ficha) : []), ...(ficha?.variaPor?.itens || [])].map((it) => it.insumoId).filter(Boolean))];
  const comPreparo = idsDaFicha.map((id) => porIdInsumo[id]).filter((i) => i && (i.preparos || []).length);

  return (
    <div className="container relatorio-page fin-page">
      <Link to="/config" className="voltar">← Voltar</Link>
      <h1>Ficha técnica</h1>
      <p>O custo completo de um produto numa tela só: ingredientes, preparo e rendimento, e o preço de venda.</p>

      {!produto ? (
        <div className="relatorio-documento">
          <input className="cu-busca" type="search" placeholder="🔎 Procurar produto pelo nome" aria-label="Procurar produto pelo nome" value={busca} onChange={(e) => setBusca(e.target.value)} autoFocus />
          {ativos.length === 0 ? (
            <p className="fin-explica">Nenhum produto ainda. Cadastre em Cardápio e estoque → Produtos.</p>
          ) : (
            <div className="prod-lista">
              {ativos.filter((p) => !busca.trim() || sem(p.nome).includes(sem(busca))).map((p) => (
                <button type="button" key={p.id} className="prod-item" onClick={() => escolher(p)}>
                  <span className="prod-item-nome">{p.nome}<small>{p.categoria || "Sem categoria"}</small></span>
                  <strong className="prod-item-preco">{p.aConsultar === true && !(Number(p.preco) > 0) ? "a consultar" : `${R(Number(p.preco || 0))}${p.porKg ? " o kg" : ""}`}</strong>
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <>
          <button type="button" className="ni-link" onClick={trocar}>← Trocar de produto</button>

          <div className="relatorio-documento">
            <h2>Identificação do produto</h2>
            <div className="ficha-ident">
              <span><b>Nome</b>{produto.nome}</span>
              <span><b>Categoria</b>{produto.categoria || "Sem categoria"}</span>
              <span><b>Vendido</b>{produto.porKg ? "Por quilo (self-service)" : "Por unidade"}</span>
              <span><b>No cardápio</b>{produto.ativo === false ? "Desativado" : "Ativo"}</span>
            </div>
            <Link to={`/cardapio?aba=produtos&editar=${encodeURIComponent(produto.id)}`} className="ni-link">Editar nome, categoria, preço ou tipo →</Link>
          </div>

          <div className="relatorio-documento">
            <h2>Ingredientes e preço de venda</h2>
            <p className="fin-explica">O que vai em 1 {produto.porKg ? "kg de " : ""}{produto.nome}, o custo de cada ingrediente e, no final, o preço, a margem e o lucro deste produto.</p>
            <FichaDoProduto
              key={produto.id}
              produto={produto}
              precoAtual={produto.preco}
              onNomes={() => {}}
              grupos={gruposDaFicha({ tipo: tipoDe(produto), ed: opcoesParaEditar(produto), preco: produto.preco })}
            />
          </div>

          <div className="relatorio-documento">
            <h2>Preparo e rendimento</h2>
            <p className="fin-explica">
              O que a cozinha deixa pronto antes de montar este prato (arroz, feijão, frango temperado…): o que entra cru, o que vai junto (água, óleo, sal, tempero) e quanto pesou pronto. Nos ingredientes acima vale o custo do pronto.
            </p>
            {comPreparo.length === 0 ? (
              <p>Nenhum ingrediente desta ficha tem preparo cadastrado ainda.</p>
            ) : (
              <ul className="pr-lista">
                {comPreparo.flatMap((ins) =>
                  ins.preparos.map((p) => {
                    const u = unidadeDe(ins.unidade);
                    const kg = custoPronto(ins, p.id, porIdInsumo);
                    return (
                      <li key={`${ins.id}-${p.id}`}>
                        <button type="button" className="pr-card" onClick={() => setCriarPreparo({ insumo: ins, preparo: p })}>
                          <span className="pr-nome">{p.nome} <span className="ficha-de">de {ins.nome}</span></span>
                          <small>{textoRende(rendimentoDe(ins, p.id))} no preparo</small>
                          <span className="pr-preco">{kg !== null ? `${R(kg)} o ${u.nomeLongo} pronto` : `falta o preço de ${ins.nome}`}</span>
                        </button>
                      </li>
                    );
                  })
                )}
              </ul>
            )}
            <button type="button" className="btn-verde" onClick={() => setCriarPreparo(true)}>+ Novo preparo</button>
          </div>
        </>
      )}

      {criarPreparo && (
        <EditarPreparo insumos={insumosAtivos} porId={porIdInsumo} inicial={criarPreparo === true ? {} : criarPreparo} fechar={() => setCriarPreparo(null)} />
      )}
    </div>
  );
}
