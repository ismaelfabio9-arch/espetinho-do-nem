// Janela "Montar o prato": o que vem no prato (toque para tirar), as escolhas, o que vai a mais
// e a bebida em um toque. Usada pelo garçom (MesaDetalhe) e pelo cliente no QR Code da mesa.
import { useState } from "react";
import { cobraEscolhas, ehEscolhaDeTamanho, escolhaPadrao, escolhidas, grupoCortado, limparEscolha, maxDoGrupo, maxNaEscolha, nomeMontado, precoMontado, precoOpcao, sortear, tipoDe, tipoInfo, vemParaOCliente } from "../utils/montagem";
import "./MontarPrato.css";
import { lerPeso, lerValor, textoKg } from "./PesarItem";
import { MAX_OPCOES, lembrarOpcao, limparOpcaoNova, opcaoIgual } from "../utils/lembrarOpcao";

const moeda = (v) => Number(v || 0).toFixed(2).replace(".", ",");

// inicial: a escolha de um prato que já está no pedido (para editar); textoBotao troca o "Adicionar".
/**
 * Toque numa opção. Grupo de 1: troca. Grupo de "até N": marca/desmarca (fica pelo menos 1; cheio, troca a
 * mais antiga). Guarda texto com 1 escolhida e lista com mais.
 */
function tocarOpcao(g, atual, op, maxAgora) {
  const max = maxAgora ?? maxDoGrupo(g);
  // Recheios pelo tamanho: toque tira; com o limite cheio, o novo troca o último que entrou.
  if (g.maxDe || g.livre) {
    const l = escolhidas(atual);
    if (l.includes(op)) return l.filter((x) => x !== op);
    return l.length < max ? [...l, op] : [...l.slice(0, max - 1), op];
  }
  if (max === 1) return op;
  let lista = escolhidas(atual);
  if (lista.includes(op)) lista = lista.length > 1 ? lista.filter((x) => x !== op) : lista;
  else lista = [...lista, op].slice(-max);
  return lista.length === 1 ? lista[0] : lista;
}

export default function MontarPrato({ produto, bebidas: sugeridas = [], onAdicionar, onFechar, permitirOutros = false, inicial = null, textoBotao = "Adicionar", foto = null, fotos = null, claro = false, semSabor = null, podeTrocarValor = false }) {
  // semSabor(grupo, opcao): a loja conta esse sabor e ele zerou hoje. Sem a função, nada muda.
  const fora = (g, op) => !!semSabor && semSabor(g?.nome, op);
  // Quantidade (só ao pôr um novo; editando, fica a quantidade que já estava).
  const [qtd, setQtd] = useState(1);
  const comQtd = !inicial;
  const [escolha, setEscolha] = useState(() => {
    const base = escolhaPadrao(produto);
    // Não começar com um sabor que acabou: troca pelo primeiro que ainda tem.
    if (semSabor)
      (produto?.montagem?.escolhas || []).forEach((g) => {
        const v = base.escolhas?.[g.nome];
        if (typeof v !== "string" || !v || !semSabor(g.nome, v)) return;
        const livre = (g.opcoes || []).find((o) => !semSabor(g.nome, o));
        base.escolhas[g.nome] = livre || v;
      });
    return inicial ? { ...base, ...inicial, escolhas: { ...base.escolhas, ...(inicial.escolhas || {}) }, tirar: inicial.tirar || [], extras: inicial.extras || [], outros: inicial.outros || [] } : base;
  });
  const [bebidasEscolhidas, setBebidasEscolhidas] = useState([]);
  // "+ Outro" (só o garçom): algo fora da lista, com preço.
  const [outroAberto, setOutroAberto] = useState(false);
  const [outroNome, setOutroNome] = useState("");
  const [outroPreco, setOutroPreco] = useState("");

  function porOutro() {
    const nome = outroNome.trim().slice(0, 40);
    if (!nome) return;
    const preco = Math.max(0, Number(String(outroPreco).replace(",", ".")) || 0);
    setEscolha((e) => ({ ...e, outros: [...(e.outros || []), { nome, preco }] }));
    setOutroNome("");
    setOutroPreco("");
    setOutroAberto(false);
  }
  const m = produto.montagem || {};
  const tipo = tipoDe(produto);
  // Bebida em um toque só depois do prato (no picolé ou na tapioca não faz sentido).
  const bebidas = tipo === "prato" ? sugeridas : [];

  const alternar = (lista, valor) => (lista.includes(valor) ? lista.filter((x) => x !== valor) : [...lista, valor]);
  // Self-service dentro do tamanho ("No quilo"): o preço é o do quilo × o peso da balança (+ os adicionais).
  // O cliente (cardápio do QR ou de casa) não vê essa opção: quem pesa é a equipe.
  // Sabor novo digitado pelo garçom (bolo de pote de maracujá): entra na lista e fica guardado no produto.
  const [novas, setNovas] = useState({});
  const [novoGrupo, setNovoGrupo] = useState(null);
  const [novoTxt, setNovoTxt] = useState("");
  const todasOpcoes = (g) => [...(g.opcoes || []), ...(novas[g.nome] || []).filter((o) => !(g.opcoes || []).includes(o))];
  const opcoesVisiveis = (g) => (claro ? (g.opcoes || []).filter((op) => !(g.kg || []).includes(op)) : todasOpcoes(g));
  // Só em grupo de sabor/recheio (não no "Ponto da carne" nem no tamanho).
  const aprende = (g) =>
    permitirOutros && !claro && !g.meio && !g.maxDe && !ehEscolhaDeTamanho(g) && !(g.kg || []).length && !!produto.id &&
    (["sabor", "recheio"].includes(tipoDe(produto)) || /sabor|recheio|fruta|cobertura/i.test(g.nome || ""));
  function porNova(g) {
    const nome = limparOpcaoNova(novoTxt);
    setNovoTxt("");
    setNovoGrupo(null);
    if (!nome) return;
    const ja = opcaoIgual(todasOpcoes(g), nome);
    if (!ja) {
      if (todasOpcoes(g).length >= MAX_OPCOES) return;
      setNovas((n) => ({ ...n, [g.nome]: [...(n[g.nome] || []), nome] }));
      void lembrarOpcao(produto.id, g.nome, nome);
    }
    const op = ja || nome;
    if (!escolhidas(escolha.escolhas[g.nome]).includes(op)) escolher(g, op);
  }
  const [pesoTxt, setPesoTxt] = useState(() => (inicial?.pesoKg ? String(inicial.pesoKg).replace(".", ",") : ""));
  const grupoKg = (m.escolhas || []).find((g) => (g.kg || []).length && escolhidas(escolha.escolhas[g.nome]).some((op) => g.kg.includes(op)));
  const opKg = grupoKg ? escolhidas(escolha.escolhas[grupoKg.nome]).find((op) => grupoKg.kg.includes(op)) : null;
  const kg = opKg ? lerPeso(pesoTxt) : 0;
  const precoKg = opKg ? Number(produto.preco || 0) + precoOpcao(grupoKg, opKg) : 0;
  const precoSemKg = precoMontado(produto, escolha);
  const precoPrato = opKg ? Math.round((precoKg * kg + (precoSemKg - precoKg)) * 100) / 100 : precoSemKg;
  const faltaPeso = !!opKg && !(kg > 0 && kg <= 50);
  // Valor trocado na hora (vazio = cobra o preço normal deste prato).
  const [precoTxt, setPrecoTxt] = useState("");
  const digitado = lerValor(precoTxt);
  const precoTrocado = digitado > 0 && digitado <= 100000 ? digitado : 0;
  const total = (precoTrocado || precoPrato) * (comQtd ? qtd : 1) + bebidas.filter((b) => bebidasEscolhidas.includes(b.id)).reduce((s, b) => s + Number(b.preco || 0), 0);

  // Tirar/voltar um item do prato: a escolha com o mesmo nome some junto (e volta com a 1ª opção).
  function alternarVem(v) {
    const tirar = alternar(escolha.tirar, v);
    const escolhas = { ...escolha.escolhas };
    (m.escolhas || []).forEach((g) => {
      if (grupoCortado(g, tirar)) delete escolhas[g.nome];
      else if (!escolhas[g.nome] && (g.opcoes || []).length) escolhas[g.nome] = g.opcoes[0];
    });
    setEscolha({ ...escolha, tirar, escolhas });
  }

  // Trocou o tamanho (10 → 6 sabores): os recheios a mais saem (fica os primeiros).
  function escolher(g, op) {
    const escolhas = { ...escolha.escolhas, [g.nome]: tocarOpcao(g, escolha.escolhas[g.nome], op, maxNaEscolha(g, escolha.escolhas)) };
    (m.escolhas || []).forEach((x) => {
      if (x.maxDe === g.nome) escolhas[x.nome] = escolhidas(escolhas[x.nome]).slice(0, maxNaEscolha(x, escolhas));
    });
    setEscolha({ ...escolha, escolhas });
  }
  // A escolha que define o preço (tamanho, Normal/Artesanal): mostra o preço final de cada opção (6 sabores R$ 13).
  const vemVisivel = vemParaOCliente(m);
  const grupoPreco = (m.escolhas || []).find((g) => !g.meio && !(Number(g.max) > 1) && !g.maxDe && (g.opcoes || []).some((o) => precoOpcao(g, o) > 0)) || null;
  const faltaRecheio = (m.escolhas || []).find((g) => g.maxDe && !grupoCortado(g, escolha.tirar) && !escolhidas(escolha.escolhas[g.nome]).length);

  function adicionar() {
    if (faltaRecheio || faltaPeso) return;
    // Valor trocado na hora: o combo vem com algo que o cliente dispensou, então quem atende diz
    // quanto vai ficar. Vale só neste item; o preço do cardápio continua o mesmo.
    const precoFinal = precoTrocado || precoPrato;
    const final = limparEscolha(produto, escolha);
    onAdicionar({
      prato: {
        produtoId: produto.id,
        nome: `${nomeMontado(produto, final)}${opKg ? ` · ${textoKg(kg)}` : ""}`,
        nomeBase: produto.nome,
        preco: precoFinal,
        montagem: final,
        ...(precoFinal !== precoPrato ? { valorTrocado: true } : {}),
        ...(opKg ? { pesoKg: kg, precoKg } : {}),
      },
      bebidas: bebidas.filter((b) => bebidasEscolhidas.includes(b.id)),
      qtd: comQtd ? qtd : 1,
    });
  }

  const visiveis = (m.escolhas || []).filter((g) => !grupoCortado(g, escolha.tirar));
  const doTopo = visiveis.filter(ehEscolhaDeTamanho);
  const resto = visiveis.filter((g) => !ehEscolhaDeTamanho(g));
  // Situação do passo: ✓ escolhido, "falta N" (recheios pelo tamanho) ou opcional.
  function situacao(g) {
    const n = escolhidas(escolha.escolhas[g.nome]).length;
    if (g.meio) return n ? { ok: true, txt: `${n + 1} sabores` } : { ok: null, txt: "inteira" };
    if (g.livre) return n ? { ok: true, txt: `✓ ${n}` } : { ok: null, txt: "opcional" };
    if (g.maxDe) {
      const max = maxNaEscolha(g, escolha.escolhas);
      return n >= max ? { ok: true, txt: "✓" } : { ok: false, txt: `falta ${max - n}` };
    }
    return n ? { ok: true, txt: "✓" } : { ok: false, txt: "escolha" };
  }
  // Resumo do que está escolhido (no topo e, no computador, na coluna da foto).
  const resumo = [
    ...visiveis.flatMap((g) => escolhidas(escolha.escolhas[g.nome]).map((op) => ({ nome: op, preco: g.meio ? 0 : cobraEscolhas(produto) && g !== grupoPreco ? precoOpcao(g, op) : g === grupoPreco ? Number(produto.preco || 0) + precoOpcao(g, op) : 0 }))),
    ...escolha.tirar.map((v) => ({ nome: `sem ${v}`, preco: 0 })),
    ...(m.extras || []).filter((e) => escolha.extras.includes(e.nome)).map((e) => ({ nome: `+ ${e.nome}`, preco: Number(e.preco || 0) })),
    ...(escolha.outros || []).map((o) => ({ nome: `+ ${o.nome}`, preco: Number(o.preco || 0) })),
  ];
  let passo = 0;
  const titulo = (texto, extra, st) => (
    <h3 className="montar-passo-titulo">
      <span className="montar-num">{++passo}</span>
      <span className="montar-passo-nome">
        {texto}
        {extra && <small> · {extra}</small>}
      </span>
      {st && <span className={`montar-status ${st.ok === true ? "ok" : st.ok === false ? "falta" : ""}`}>{st.txt}</span>}
    </h3>
  );
  // Escolha de 1 que não define o preço (o refri do combo, por exemplo): o cliente pode dispensar.
  // Fica escrito "sem refri" na comanda, para a cozinha não mandar o que ele não quis. O preço do
  // combo não muda sozinho — quem atende troca o valor na linha do pedido, se for o caso.
  const textoSem = (g) => `sem ${String(g.nome || "").toLowerCase()}`;
  // Só fica de fora a escolha que REALMENTE define quanto custa (tamanho, Normal/Artesanal). No
  // combo de preço fixo o refri parecia ser essa escolha, porque o cadastro guarda preço nas opções
  // mesmo sem cobrar por elas — e aí o "Não quero" não aparecia justamente onde ele era preciso.
  const defineOPreco = (g) => g === grupoPreco && cobraEscolhas(produto);
  const podeRecusar = (g) => !g.meio && !g.livre && !g.maxDe && maxDoGrupo(g) === 1 && !defineOPreco(g);
  const naoQuer = (g) => escolhidas(escolha.escolhas[g.nome]).includes(textoSem(g));
  const recusar = (g) =>
    setEscolha({ ...escolha, escolhas: { ...escolha.escolhas, [g.nome]: naoQuer(g) ? "" : textoSem(g) } });

  const grupoNaTela = (g) => {
    const tiles = ehEscolhaDeTamanho(g) && (g.opcoes || []).length <= 4;
    return (
      <section className="montar-passo" key={g.nome}>
        {titulo(g.nome, g.meio ? "até 3 sabores, cobra a mais cara" : g.livre ? "quantos quiser" : g.maxDe ? `${escolhidas(escolha.escolhas[g.nome]).length} de ${maxNaEscolha(g, escolha.escolhas)}` : maxDoGrupo(g) > 1 ? `até ${maxDoGrupo(g)}` : "", situacao(g))}
        {g.maxDe && (
          <div className="montar-misto">
            <button type="button" className="montar-op montar-misto-btn" onClick={() => setEscolha({ ...escolha, escolhas: { ...escolha.escolhas, [g.nome]: sortear(g.opcoes, maxNaEscolha(g, escolha.escolhas)) } })}>
              Misto
            </button>
          </div>
        )}
        <div className={tiles ? "montar-tams" : "montar-opcoes"} style={tiles ? { gridTemplateColumns: `repeat(${opcoesVisiveis(g).length}, 1fr)` } : undefined}>
          {opcoesVisiveis(g).map((op) => {
            const on = escolhidas(escolha.escolhas[g.nome]).includes(op);
            // Meio a meio: só o sabor (o preço final aparece no botão Adicionar).
            const preco = g.meio ? "" : cobraEscolhas(produto) && g === grupoPreco ? `R$ ${moeda(Number(produto.preco || 0) + precoOpcao(g, op))}${(g.kg || []).includes(op) ? " o kg" : ""}` : cobraEscolhas(produto) && precoOpcao(g, op) ? `+ R$ ${moeda(precoOpcao(g, op))}` : "";
            const acabou = fora(g, op);
            return tiles ? (
              <button type="button" key={op} className={`${on ? "montar-tam on" : "montar-tam"}${acabou ? " fora" : ""}`} aria-pressed={on} disabled={acabou} onClick={() => escolher(g, op)}>
                {op}
                {acabou ? <b>acabou</b> : preco && <b>{preco}</b>}
              </button>
            ) : (
              <button type="button" key={op} className={`${on ? "montar-op escolhida" : "montar-op"}${acabou ? " fora" : ""}`} aria-pressed={on} disabled={acabou} onClick={() => escolher(g, op)}>
                {on ? "✓ " : ""}
                {op}
                {acabou ? " · acabou" : preco ? ` · ${preco}` : ""}
              </button>
            );
          })}
          {podeRecusar(g) && (
            <button type="button" className={naoQuer(g) ? "montar-op escolhida" : "montar-op"} aria-pressed={naoQuer(g)} onClick={() => recusar(g)}>
              {naoQuer(g) ? "✓ " : ""}Não quero
            </button>
          )}
          {aprende(g) && novoGrupo !== g.nome && (
            <button type="button" className="montar-op montar-outro" onClick={() => { setNovoGrupo(g.nome); setNovoTxt(""); }}>
              + Outro {String(g.nome).toLowerCase()}
            </button>
          )}
        </div>
        {aprende(g) && novoGrupo === g.nome && (
          <form className="montar-outro-linha" onSubmit={(e) => { e.preventDefault(); porNova(g); }}>
            <input autoFocus placeholder="Ex.: Maracujá" value={novoTxt} onChange={(e) => setNovoTxt(e.target.value)} maxLength={40} aria-label={`Novo ${String(g.nome).toLowerCase()}`} />
            <button type="submit" className="montar-op escolhida" disabled={!novoTxt.trim()}>Pôr</button>
            <button type="button" className="montar-op" onClick={() => setNovoGrupo(null)}>Cancelar</button>
          </form>
        )}
        {aprende(g) && novoGrupo === g.nome && <small className="montar-dica">Fica salvo: da próxima vez já aparece na lista.</small>}
      </section>
    );
  };

  return (
    <div className={`montar-fundo${claro ? " montar-claro" : ""}`} onClick={onFechar}>
      <div className={`montar-folha${foto ? " com-foto" : ""}`} onClick={(e) => e.stopPropagation()} role="dialog" aria-label={`${tipoInfo(tipo).titulo || "Escolher"}: ${produto.nome}`}>
        <button type="button" className="montar-fechar" onClick={onFechar} aria-label="Fechar">✕</button>
        <div className="montar-rolagem">
          <div className="montar-esq">
            {foto && (
              <div className="montar-capa">
                <img className="montar-foto" src={foto} alt={produto.nome} />
              </div>
            )}
            <div className="montar-cab">
              <h2>{produto.nome}</h2>
              <p className="montar-resumo">{resumo.length ? resumo.map((r) => r.nome).join(" · ") : `R$ ${moeda(precoPrato)}`}</p>
            </div>
            {resumo.length > 0 && (
              <ul className="montar-resumo-lista" aria-label="Resumo">
                {resumo.map((r, i) => (
                  <li key={i}>
                    <span>{r.nome}</span>
                    <span>{r.preco ? `R$ ${moeda(r.preco)}` : "—"}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="montar-corpo">
            {/* Tamanho (peixe pequeno, médio, grande; açaí 300 ml, 500 ml) vem primeiro: é o que define o produto e o preço. */}
            {doTopo.map(grupoNaTela)}
            {opKg && (
              <section className="montar-passo montar-peso">
                <h3 className="montar-passo-titulo">
                  <span className="montar-num">⚖</span>
                  <span className="montar-passo-nome">Quanto pesou na balança?</span>
                  <span className={`montar-status ${faltaPeso ? "falta" : "ok"}`}>{faltaPeso ? "falta" : "✓"}</span>
                </h3>
                <div className="montar-peso-linha">
                  <input autoFocus inputMode="decimal" placeholder="0,000" value={pesoTxt} onChange={(e) => setPesoTxt(e.target.value)} aria-label="Peso em quilos" />
                  <b>kg</b>
                </div>
                <small>{kg > 0 ? `${textoKg(kg)} × R$ ${moeda(precoKg)} o kg = R$ ${moeda(precoKg * kg)}` : "Ex.: 1,14 para 1 quilo e 140 gramas, ou 450 em gramas."}</small>
              </section>
            )}

            {vemVisivel.length > 0 && (
              <section className="montar-passo">
                {titulo(tipo === "prato" ? "Vem no prato" : tipo === "lanche" ? "Vem no lanche" : "Vem")}
                <div className="montar-opcoes">
                  {vemVisivel.map((v) => {
                    const tirou = escolha.tirar.includes(v);
                    return (
                      <button type="button" key={v} className={tirou ? "montar-op tirou" : "montar-op tem"} onClick={() => alternarVem(v)}>
                        {tirou ? v : `✓ ${v}`}
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {resto.map(grupoNaTela)}

            {((m.extras || []).length > 0 || permitirOutros) && (
              <section className="montar-passo">
                {titulo("A mais", "", escolha.extras.length + (escolha.outros || []).length ? { ok: true, txt: `✓ ${escolha.extras.length + (escolha.outros || []).length}` } : { ok: null, txt: "opcional" })}
                <div className="montar-extras">
                  {(m.extras || []).map((e) => {
                    const on = escolha.extras.includes(e.nome);
                    return (
                      <button type="button" key={e.nome} className={on ? "montar-extra on" : "montar-extra"} aria-pressed={on} onClick={() => setEscolha({ ...escolha, extras: alternar(escolha.extras, e.nome) })}>
                        <span>{e.nome}</span>
                        <small>{Number(e.preco) > 0 ? `+ R$ ${moeda(e.preco)}` : "grátis"}</small>
                        <i aria-hidden="true">{on ? "✓" : "+"}</i>
                      </button>
                    );
                  })}
                  {(escolha.outros || []).map((o, i) => (
                    <button type="button" key={`o${i}`} className="montar-extra on" title="Toque para tirar" onClick={() => setEscolha({ ...escolha, outros: escolha.outros.filter((_, j) => j !== i) })}>
                      <span>{o.nome}</span>
                      <small>{o.preco ? `+ R$ ${moeda(o.preco)}` : "grátis"}</small>
                      <i aria-hidden="true">✕</i>
                    </button>
                  ))}
                </div>
                {permitirOutros && !outroAberto && (
                  <button type="button" className="montar-op montar-outro" onClick={() => setOutroAberto(true)}>
                    + Outro
                  </button>
                )}
                {permitirOutros && outroAberto && (
                  <div className="montar-outro-linha">
                    <input autoFocus placeholder="O quê? Ex.: macarrão" value={outroNome} onChange={(e) => setOutroNome(e.target.value)} maxLength={40} />
                    <input inputMode="decimal" placeholder="R$ 0,00" value={outroPreco} onChange={(e) => setOutroPreco(e.target.value)} />
                    <button type="button" onClick={porOutro}>Pôr</button>
                  </div>
                )}
              </section>
            )}

            {bebidas.length > 0 && (
              <section className="montar-passo">
                 {titulo("Bebida", "", bebidasEscolhidas.length ? { ok: true, txt: `✓ ${bebidasEscolhidas.length}` } : { ok: null, txt: "opcional" })}
                {[...new Set(bebidas.map((b) => b.grupo || ""))].map((g) => (
                  <div key={g || "bebidas"} className="montar-bebidas-grupo">
                    {g && <div className="montar-bebidas-cat">{g}</div>}
                    <div className="montar-bebidas">
                      {bebidas.filter((b) => (b.grupo || "") === g).map((b) => (
                        <button type="button" key={b.id} className={`${bebidasEscolhidas.includes(b.id) ? "escolhida" : ""}${fotos?.[b.id] ? " com-foto" : ""}`} onClick={() => setBebidasEscolhidas(alternar(bebidasEscolhidas, b.id))}>
                          {fotos?.[b.id] && <img src={fotos[b.id]} alt="" loading="lazy" />}
                          <span className="montar-beb-nome">{b.nome}</span>
                          <span>R$ {moeda(b.preco)}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </section>
            )}

            {/* Trocar o valor é ferramenta de quem atende: o cliente não põe preço no que pede. */}
            {podeTrocarValor && (
            <section className="montar-passo">
              <h3 className="montar-passo-titulo">
                <span className="montar-passo-nome">Valor deste item</span>
                <span className="montar-status">{precoTrocado ? `✓ R$ ${moeda(precoTrocado)}` : `R$ ${moeda(precoPrato)}`}</span>
              </h3>
              <input
                className="montar-obs"
                inputMode="decimal"
                placeholder={`Deixe vazio para cobrar R$ ${moeda(precoPrato)}`}
                value={precoTxt}
                maxLength={12}
                onChange={(e) => setPrecoTxt(e.target.value)}
                aria-label="Valor deste item em reais"
              />
              <p className="montar-ajuda">
                Tirou algo que vinha incluso? Escreva aqui quanto vai ficar. Vale só neste pedido — o preço do
                cardápio não muda.
              </p>
            </section>
            )}

            <section className="montar-passo">
              <h3 className="montar-passo-titulo">
                <span className="montar-passo-nome">Observação</span>
              </h3>
              <input className="montar-obs" placeholder="Observação para a cozinha" value={escolha.obs || ""} maxLength={60} onChange={(e) => setEscolha({ ...escolha, obs: e.target.value })} />
            </section>
          </div>
        </div>

        <div className="montar-pe">
          {comQtd && (
            <div className="montar-qtd" aria-label="Quantidade">
              <button type="button" onClick={() => setQtd((n) => Math.max(1, n - 1))} aria-label="Menos 1">−</button>
              <b>{qtd}</b>
              <button type="button" onClick={() => setQtd((n) => Math.min(50, n + 1))} aria-label="Mais 1">+</button>
            </div>
          )}
          <button type="button" className="montar-adicionar" onClick={adicionar} disabled={!!faltaRecheio || faltaPeso}>
            {faltaRecheio ? (
              `Escolha: ${String(faltaRecheio.nome).toLowerCase()}`
            ) : faltaPeso ? (
              "Digite o peso"
            ) : (
              <>
                <span>{textoBotao}</span>
                <span>R$ {moeda(total)}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
