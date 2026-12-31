// Ficha técnica (o que vai em cada produto), cadastro de ingrediente e o preço certo do produto.
// Usado dentro do cadastro do produto (Cardápio e estoque → Produtos → editar) e na Matéria-prima.
import { useCallback, useEffect, useRef, useState } from "react";
import { addDoc, collection, doc, onSnapshot, serverTimestamp, setDoc } from "../firestore";
import { auth, db } from "../firebase";
import { L } from "../loja";
import { registrar } from "../utils/registro";
import { avisarErro } from "../utils/aviso";
import { custoDaFicha, custoPronto, custosPorOpcao, daFicha, daParaQuantos, itensDaOpcao, itensJuntos, itensMontados, mostrarQtd, nomeComPreparo, paraFicha, rendimentoDe, textoRende, unidadeDe, PREPARO_CRU, preparoPeloPrato, preparoDe, ehDescartavel, jaNoPreparo } from "../utils/insumos";
import { tipoDe } from "../utils/montagem";
import { lerValor } from "../utils/financas";
import { contaDoProduto, pctDasContas, pesoIngredientes, precoBonito } from "../utils/precificacao";
import "../styles/Garcom/Financas.css";
import "../styles/Garcom/Insumos.css";

const fmt = (v) => Number(v || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const R = (v) => (v < 0 ? `− R$ ${fmt(-v)}` : `R$ ${fmt(v)}`);
/**
 * Quanto sobra pronto de 1 kg cru, em gramas. "2,994" é em quilos (arroz que cresce: 2994 g); "70" ou "70%" é
 * porcentagem (700 g). Até 5 kg: arroz, feijão e macarrão ganham peso cozinhando.
 */
const MAX_SOBRA = 5000;
const gramasSobra = (txt) => {
  const t = String(txt ?? "");
  const b = num(t.replace("%", ""));
  if (!(b > 0)) return 0;
  if (/%/.test(t)) return b * 10;
  if (b < 10) return Math.round(b * 1000);
  if (b < 150) return b * 10;
  return b;
};
const textoPerda = (g) => (g > 1000 ? `Rende ${String(Math.round(g / 100) / 10).replace(".", ",")} vezes` : `Perde ${Math.round(100 - g / 10)}%`);
const num = (v) => {
  const t = String(v ?? "").trim();
  const n = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
  return Number.isFinite(n) ? n : NaN;
};
const quem = () => auth.currentUser?.email || "";
/** Nome sem acento e minúsculo, para achar "Feijão" em "Feijão carioca". */
const sem = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
/** O que vem no prato pelo cadastro dele (vem no prato + os grupos de escolha, ex.: Feijão). */
function doCadastro(produto) {
  const m = produto?.montagem;
  if (!m) return [];
  // Os grupos de escolha (Feijão, Salada) são comida só no prato de almoço; no pastel "Recheio" não é ingrediente.
  const grupos = tipoDe(produto) === "prato" ? (m.escolhas || []).map((e) => e.nome) : [];
  const nomes = [...(m.vem || []), ...grupos].map((n) => String(n || "").trim()).filter(Boolean);
  return nomes.filter((n, i) => nomes.findIndex((x) => sem(x) === sem(n)) === i);
}
/** O ingrediente que corresponde a um item do prato ("Arroz" → "Arroz branco"). */
const acharInsumo = (lista, nome) => lista.find((i) => sem(i.nome) === sem(nome)) || lista.find((i) => sem(i.nome).startsWith(sem(nome)) || sem(nome).startsWith(sem(i.nome)));

const SUGESTOES = [
  { nome: "Carne moída", unidade: "kg", icone: "🥩" },
  { nome: "Frango", unidade: "kg", icone: "🍗" },
  { nome: "Arroz", unidade: "kg", icone: "🍚" },
  { nome: "Feijão", unidade: "kg", icone: "🫘" },
  { nome: "Batata", unidade: "kg", icone: "🥔" },
  { nome: "Pão de hambúrguer", unidade: "un", icone: "🍞" },
  { nome: "Queijo (fatia)", unidade: "un", icone: "🧀" },
  { nome: "Ovo", unidade: "un", icone: "🥚" },
  { nome: "Refrigerante lata", unidade: "un", icone: "🥤" },
  { nome: "Embalagem", unidade: "un", icone: "📦" },
  { nome: "Óleo", unidade: "L", icone: "🛢️" },
  { nome: "Leite", unidade: "L", icone: "🥛" },
];
const COMO = [
  { id: "kg", titulo: "Por peso", sub: "quilo (kg)", icone: "⚖️" },
  { id: "L", titulo: "Por volume", sub: "litro", icone: "🧴" },
  { id: "un", titulo: "Por unidade", sub: "pão, lata, ovo, fatia", icone: "🔢" },
];

/** Cadastro (ou edição) de um ingrediente, em perguntas simples. aoCriar(insumo) recebe o novo. */
export function NovoInsumo({ insumos, editar, fechar, aoCriar, nomeInicial = "" }) {
  const ed = !!editar;
  const [f, setF] = useState(() => ({
    nome: editar?.nome || nomeInicial,
    // Só para separar a lista de ingredientes em grupos. Em branco, cai em "Sem categoria".
    categoria: editar?.categoria || "",
    // Quem fabrica (Milet, Dea Gusta): a lista pode ser separada por isto em vez do tipo.
    fabricante: editar?.fabricante || "",
    unidade: editar?.unidade || SUGESTOES.find((x) => sem(x.nome) === sem(nomeInicial))?.unidade || "kg",
    preco: typeof editar?.custo === "number" ? fmt(editar.custo) : "",
    quantidade: editar && Number(editar.quantidade) > 0 ? String(editar.quantidade).replace(".", ",") : "",
    minimo: editar && Number(editar.minimo) > 0 ? String(editar.minimo).replace(".", ",") : "",
    // Rendimento: de 1 kg (ou 1 litro) comprado, quantos g (ml) sobram prontos ou limpos. Vazio = não perde.
    sobra: editar && rendimentoDe(editar) !== 1 ? String(Math.round(rendimentoDe(editar) * 1000)) : "",
    // Comprado por unidade mas usado em pedaços (óleo: 1 garrafa = 900 ml; caixa: 1 un = 20 und).
    conteudo: Number(editar?.conteudo) > 0 ? String(editar.conteudo).replace(".", ",") : "",
    conteudoSub: ["g", "und"].includes(editar?.conteudoSub) ? editar.conteudoSub : "ml",
  }));
  // As categorias que a loja já usa viram sugestão de um toque: ninguém precisa decorar como
  // escreveu "Queijos e frios" da outra vez, e a lista não se parte em grupos quase iguais.
  const jaUsados = (campo) => [...new Set((insumos || []).map((i) => String(i[campo] || "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const categoriasUsadas = jaUsados("categoria");
  const fabricantesUsados = jaUsados("fabricante");
  const [perdeAberto, setPerdeAberto] = useState(() => !!(editar && rendimentoDe(editar) < 1));
  // Os preparos (arroz branco, estrogonofe…) ficam na tela Preparos; aqui só aparecem os nomes.
  const preparosDoIns = editar?.preparos || [];
  const [pacote, setPacote] = useState(null); // { pagou, qtd } calcular o preço de um pacote
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [tirar, setTirar] = useState(false);
  const u = unidadeDe(f.unidade);
  // Editando: dá para trocar a unidade (cadastrou por kg, mas era por unidade).
  const trocouUnidade = ed && f.unidade !== (editar.unidade || "un");
  const nomeUn = f.unidade === "un" ? "unidade" : u.nomeLongo;
  const sufixo = f.unidade === "un" ? "unidades" : u.id;

  // Compra em fardo/saco/caixa: "veio 20 pacotes de 1 kg por R$ 120" → cada quilo saiu por R$ 6,00.
  const pacoteTotal = pacote ? (num(pacote.n) || 0) * (f.unidade === "un" ? 1 : num(pacote.tam) || 0) : 0;
  const pacotePagou = pacote ? lerValor(pacote.pagou) : 0;
  const pacoteCada = pacoteTotal > 0 && pacotePagou > 0 ? pacotePagou / pacoteTotal : null;
  function calcularPacote() {
    if (pacoteCada === null) return;
    setF({ ...f, preco: fmt(pacoteCada), quantidade: f.quantidade || String(Math.round(pacoteTotal * 1000) / 1000).replace(".", ",") });
    setPacote(null);
  }

  async function salvar(e) {
    e.preventDefault();
    const nome = f.nome.trim();
    if (nome.length < 2) return setErro("Escreva o nome do ingrediente.");
    if (insumos.some((i) => i.id !== editar?.id && String(i.nome).toLowerCase() === nome.toLowerCase())) return setErro("Já tem um ingrediente com esse nome.");
    const preco = lerValor(f.preco);
    const quantidade = Math.max(0, num(f.quantidade) || 0);
    const minimo = Math.max(0, num(f.minimo) || 0);
    // "70" ou "70%" pensando em porcentagem: vale como 700 g de cada 1 kg.
    const sobra = gramasSobra(f.sobra);
    if (f.unidade !== "un" && f.sobra.trim() && !(sobra > 0 && sobra <= MAX_SOBRA)) return setErro(`Quanto sobra de 1 ${u.nomeLongo}: escreva entre 1 e ${MAX_SOBRA} ${u.sub}.`);
    const rendimento = f.unidade !== "un" && sobra > 0 && sobra !== 1000 ? Math.round((sobra / 1000) * 1000) / 1000 : null;
    setSalvando(true);
    setErro("");
    try {
      const agora = new Date().toISOString();
      const limpar = (v) => String(v || "").replace(/\s+/g, " ").trim().slice(0, 30);
      const categoriaLimpa = limpar(f.categoria);
      const fabricanteLimpo = limpar(f.fabricante);
      if (ed) {
        const antes = Number(editar.quantidade || 0);
        await setDoc(
          doc(db, ...L(), "insumos", editar.id),
          { nome: nome.slice(0, 60), categoria: categoriaLimpa, fabricante: fabricanteLimpo, ...(preco > 0 ? { custo: preco } : {}), ...(preco > 0 && preco !== editar.custo ? { custoEm: agora } : {}), minimo, rendimento, conteudo: f.unidade === "un" && num(f.conteudo) > 0 ? num(f.conteudo) : null, conteudoSub: f.conteudoSub, ...(trocouUnidade ? { unidade: f.unidade, quantidade } : {}), atualizadoEm: agora },
          { merge: true }
        );
        if (preco > 0 && preco !== editar.custo)
          registrar({ area: "comida", acao: "Mudou o preço do ingrediente", texto: nome, antes: typeof editar.custo === "number" ? `R$ ${editar.custo.toFixed(2).replace(".", ",")}` : "sem preço", depois: `R$ ${preco.toFixed(2).replace(".", ",")}` });
        if (trocouUnidade && quantidade !== antes)
          await addDoc(collection(db, ...L(), "insumosMov"), { insumoId: editar.id, nome, tipo: "contagem", qtd: quantidade - antes, antes, depois: quantidade, motivo: `Trocou a unidade para ${unidadeDe(f.unidade).nome}`, em: agora, por: quem(), criadoEm: serverTimestamp() });
        fechar();
        return;
      }
      const dados = { nome: nome.slice(0, 60), categoria: categoriaLimpa, fabricante: fabricanteLimpo, unidade: f.unidade, quantidade, minimo, ...(rendimento ? { rendimento } : {}), ...(f.unidade === "un" && num(f.conteudo) > 0 ? { conteudo: num(f.conteudo), conteudoSub: f.conteudoSub } : {}), ...(preco > 0 ? { custo: preco, custoEm: agora } : {}), ativo: true, criadoEm: serverTimestamp(), atualizadoEm: agora };
      const ref = await addDoc(collection(db, ...L(), "insumos"), dados);
      if (quantidade > 0)
        await addDoc(collection(db, ...L(), "insumosMov"), { insumoId: ref.id, nome, tipo: "contagem", qtd: quantidade, antes: 0, depois: quantidade, motivo: "Cadastro", em: agora, por: quem(), criadoEm: serverTimestamp() });
      aoCriar?.({ id: ref.id, ...dados });
      fechar();
    } catch {
      setErro("Não foi possível salvar. Confira a internet.");
      setSalvando(false);
    }
  }

  async function tirarDaLista() {
    try {
      await setDoc(doc(db, ...L(), "insumos", editar.id), { ativo: false, atualizadoEm: new Date().toISOString() }, { merge: true });
      fechar();
    } catch {
      avisarErro("Não foi possível tirar da lista. Confira a internet e tente de novo.");
    }
  }

  return (
    <div className="ins-modal" role="dialog" aria-modal="true" aria-label={ed ? "Editar ingrediente" : "Novo ingrediente"} onClick={fechar}>
      <form className="ins-modal-caixa ni" onClick={(e) => e.stopPropagation()} onSubmit={salvar}>
        <h2>{ed ? `Editar ${editar.nome}` : "Novo ingrediente"}</h2>

        <div className="ni-passo">
          <span className="ni-num">1</span>
          <div>
            <label htmlFor="ni-nome">O que é?</label>
            <input id="ni-nome" autoFocus={!ed} placeholder="Ex.: Carne moída" maxLength={60} value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} />
            {!ed && !f.nome && (
              <div className="ni-sug" aria-label="Sugestões">
                {SUGESTOES.filter((x) => !insumos.some((i) => String(i.nome).toLowerCase() === x.nome.toLowerCase())).map((x) => (
                  <button type="button" key={x.nome} onClick={() => setF({ ...f, nome: x.nome, unidade: x.unidade })}>
                    {x.icone} {x.nome}
                  </button>
                ))}
              </div>
            )}
            <label htmlFor="ni-categoria" className="ni-cat-rotulo">Categoria (opcional)</label>
            <input
              id="ni-categoria"
              list="ni-categorias"
              placeholder="Ex.: Carnes, Pães, Bebidas"
              maxLength={30}
              value={f.categoria}
              onChange={(e) => setF({ ...f, categoria: e.target.value })}
            />
            <datalist id="ni-categorias">{categoriasUsadas.map((c) => <option key={c} value={c} />)}</datalist>
            {!f.categoria.trim() && categoriasUsadas.length > 0 && (
              <div className="ni-sug" aria-label="Categorias já usadas">
                {categoriasUsadas.slice(0, 8).map((c) => (
                  <button type="button" key={c} onClick={() => setF({ ...f, categoria: c })}>{c}</button>
                ))}
              </div>
            )}
            <label htmlFor="ni-fabricante" className="ni-cat-rotulo">Fabricante (opcional)</label>
            <input
              id="ni-fabricante"
              list="ni-fabricantes"
              placeholder="Ex.: Milet, Dea Gusta"
              maxLength={30}
              value={f.fabricante}
              onChange={(e) => setF({ ...f, fabricante: e.target.value })}
            />
            <datalist id="ni-fabricantes">{fabricantesUsados.map((c) => <option key={c} value={c} />)}</datalist>
            {!f.fabricante.trim() && fabricantesUsados.length > 0 && (
              <div className="ni-sug" aria-label="Fabricantes já usados">
                {fabricantesUsados.slice(0, 8).map((c) => (
                  <button type="button" key={c} onClick={() => setF({ ...f, fabricante: c })}>{c}</button>
                ))}
              </div>
            )}
            <small className="ni-cat-ajuda">Os dois servem para separar a lista de ingredientes, e a tela deixa trocar entre tipo e fabricante. Em branco, o ingrediente fica no grupo "Sem".</small>
          </div>
        </div>

        <div className="ni-passo">
          <span className="ni-num">2</span>
          <div>
            <span className="ni-rot">Como você compra e usa?</span>
            {(
              <div className="ni-como" role="radiogroup" aria-label="Como você compra e usa?">
                {COMO.map((c) => (
                  <button type="button" role="radio" aria-checked={f.unidade === c.id} key={c.id} className={f.unidade === c.id ? "ativo" : ""} onClick={() => setF({ ...f, unidade: c.id })}>
                    <span>{c.icone}</span>
                    <b>{c.titulo}</b>
                    <small>{c.sub}</small>
                  </button>
                ))}
              </div>
            )}
            {trocouUnidade && (
              <p className="fin-aviso ni-troca">
                Trocando de {unidadeDe(editar.unidade).nomeLongo} para {nomeUn}: confira o preço e o quanto tem abaixo, e a quantidade de {f.nome || "dele"} nos produtos que usam (Produtos → editar → Ingredientes).
              </p>
            )}
          </div>
        </div>

        <div className="ni-passo">
          <span className="ni-num">3</span>
          <div>
            <label htmlFor="ni-preco">Quanto custa {f.unidade === "un" ? "a" : "o"} {nomeUn}?</label>
            <div className="ni-linha">
              <span>R$</span>
              <input id="ni-preco" inputMode="decimal" placeholder="0,00" value={f.preco} onChange={(e) => setF({ ...f, preco: e.target.value })} />
              <span>por {nomeUn}</span>
            </div>
            {f.unidade !== "un" && lerValor(f.preco) > 0 && (
              <small className="ni-grama">
                1 {f.unidade === "kg" ? "kg" : "litro"} por R$ {lerValor(f.preco).toFixed(2).replace(".", ",")} → o {f.unidade === "kg" ? "grama" : "ml"} sai R$ {(lerValor(f.preco) / 1000).toFixed(3).replace(".", ",")} (100 {f.unidade === "kg" ? "g" : "ml"} = R$ {(lerValor(f.preco) / 10).toFixed(2).replace(".", ",")}). Comprou mais de 1 {f.unidade === "kg" ? "kg" : "litro"}? Use "Comprou em fardo" abaixo.
              </small>
            )}
            {f.unidade === "un" && (
              <div className="ni-conteudo">
                <span>Usa só um pouco de cada {f.nome.trim() ? `(${f.nome.trim()})` : "unidade"}? Cada unidade tem</span>
                <div className="ni-linha">
                  <input aria-label="Quanto tem cada unidade" inputMode="decimal" placeholder="900" value={f.conteudo} onChange={(e) => setF({ ...f, conteudo: e.target.value })} />
                  <div className="ni-conteudo-un" role="radiogroup" aria-label="Medida de cada unidade">
                    {["ml", "g", "und"].map((m) => (
                      <button type="button" key={m} role="radio" aria-checked={f.conteudoSub === m} className={f.conteudoSub === m ? "ativo" : ""} onClick={() => setF({ ...f, conteudoSub: m })}>{m}</button>
                    ))}
                  </div>
                </div>
                {num(f.conteudo) > 0 ? (
                  <small>Nos pratos e preparos você põe em {f.conteudoSub} (ex.: 30 {f.conteudoSub}){lerValor(f.preco) > 0 ? <> → <b>100 {f.conteudoSub} saem {R((lerValor(f.preco) / num(f.conteudo)) * 100)}</b></> : null}. O estoque continua em unidades.</small>
                ) : (
                  <small>Ex.: óleo de 900 ml, ketchup de 1000 g, caixa com 20 und (picolé). Deixe vazio se usa a unidade inteira.</small>
                )}
              </div>
            )}
            {pacote ? (
              <div className="ni-pacote">
                <strong>Comprei em fardo, saco ou caixa:</strong>
                <span className="ni-pac-linha">
                  Veio
                  <input aria-label={f.unidade === "un" ? "Quantas unidades vieram" : "Quantos pacotes vieram"} inputMode="decimal" placeholder="20" value={pacote.n} onChange={(e) => setPacote({ ...pacote, n: e.target.value })} />
                  {f.unidade === "un" ? (
                    "unidades"
                  ) : (
                    <>
                      pacotes de
                      <input aria-label={`Tamanho de cada pacote (${u.id})`} inputMode="decimal" placeholder="1" value={pacote.tam} onChange={(e) => setPacote({ ...pacote, tam: e.target.value })} />
                      {u.id}
                    </>
                  )}
                </span>
                <span className="ni-pac-linha">
                  e paguei R$
                  <input aria-label="Quanto pagou por tudo (R$)" inputMode="decimal" placeholder="0,00" value={pacote.pagou} onChange={(e) => setPacote({ ...pacote, pagou: e.target.value })} />
                  por tudo
                </span>
                {pacoteCada !== null && (
                  <p className="ni-pac-res">
                    {f.unidade === "un" ? `${fmt(pacoteTotal)} unidades` : `${String(Math.round(pacoteTotal * 1000) / 1000).replace(".", ",")} ${u.id} no total`} → <b>cada {nomeUn} saiu por {R(pacoteCada)}</b>
                  </p>
                )}
                <button type="button" className="ins-btn entrada" disabled={pacoteCada === null} onClick={calcularPacote}>Usar esse preço</button>
              </div>
            ) : (
              <button type="button" className="ni-link" onClick={() => setPacote({ pagou: "", n: "", tam: "1" })}>
                Comprou em fardo, saco ou caixa? Toque aqui que o sistema calcula
              </button>
            )}
            {f.unidade !== "un" &&
              preparosDoIns.length === 0 &&
              (perdeAberto ? (
                <div className="ni-pacote ni-perde">
                  <strong>Muda de peso no preparo?</strong>
                  <small>Ex.: frango grelhado perde (sobram 564 g); arroz cozido cresce (1 kg vira 2994 g, ou escreva 2,994). Nos produtos você põe o peso do pronto.</small>
                  <span className="ni-pac-linha">
                    De 1 {u.nomeLongo} comprado, sobram
                    <input aria-label={`Quanto sobra pronto de 1 ${u.nomeLongo}, em ${u.sub}`} inputMode="decimal" placeholder="700" value={f.sobra} onChange={(e) => setF({ ...f, sobra: e.target.value })} />
                    {u.sub} prontos
                  </span>
                  {(() => {
                    const s = gramasSobra(f.sobra);
                    const p = lerValor(f.preco);
                    if (!(s > 0 && s <= MAX_SOBRA && s !== 1000)) return null;
                    return (
                      <p className="ni-pac-res">
                        {textoPerda(s)} no preparo{p > 0 ? <> → <b>o {u.nomeLongo} pronto sai por {R(p / (s / 1000))}</b> (cru: {R(p)})</> : null}
                      </p>
                    );
                  })()}
                </div>
              ) : (
                <button type="button" className="ni-link" onClick={() => setPerdeAberto(true)}>
                  Perde ou ganha peso no preparo (carne grelhada, arroz cozido)? Toque aqui
                </button>
              ))}
            {preparosDoIns.length > 0 && (
              <p className="ni-preparos-nota">
                Preparos: {preparosDoIns.map((p) => p.nome).join(", ")}. Para mudar, vá em Cardápio e estoque → Preparos.
              </p>
            )}
          </div>
        </div>

        {(!ed || trocouUnidade) && (
          <div className="ni-passo">
            <span className="ni-num">4</span>
            <div>
              <label htmlFor="ni-qtd">Quanto tem agora? <small>(pode deixar em branco)</small></label>
              <div className="ni-linha">
                <input id="ni-qtd" inputMode="decimal" placeholder="0" value={f.quantidade} onChange={(e) => setF({ ...f, quantidade: e.target.value })} />
                <span>{sufixo}</span>
              </div>
            </div>
          </div>
        )}

        <div className="ni-passo">
          <span className="ni-num">{ed && !trocouUnidade ? 4 : 5}</span>
          <div>
            <label htmlFor="ni-min">Me avise quando ficar com menos de <small>(opcional)</small></label>
            <div className="ni-linha">
              <input id="ni-min" inputMode="decimal" placeholder="0" value={f.minimo} onChange={(e) => setF({ ...f, minimo: e.target.value })} />
              <span>{sufixo}</span>
            </div>
          </div>
        </div>

        {erro && <p className="fin-erro">{erro}</p>}
        <div className="ins-modal-botoes">
          {ed && !tirar && <button type="button" className="ni-tirar" onClick={() => setTirar(true)}>Tirar da lista</button>}
          {ed && tirar && (
            <span className="fin-confirma">
              Tirar {editar.nome}? <button type="button" className="fin-btn-perigo" onClick={tirarDaLista}>Tirar</button>
              <button type="button" onClick={() => setTirar(false)}>Não</button>
            </span>
          )}
          <button type="button" className="ins-btn" onClick={fechar}>Cancelar</button>
          <button className="btn-verde" disabled={salvando}>{salvando ? <><span className="girando" aria-hidden="true" />Salvando…</> : ed ? "Salvar" : "Cadastrar"}</button>
        </div>
      </form>
    </div>
  );
}

/** Linhas de ingredientes (quanto de cada, quanto custa e para quantos o estoque dá) + os botões para pôr mais. */
function LinhasFicha({ linhas, muda, todos, lista, novo, extra = null, vazio, preco = 0, montagem = null, passaveis = () => [], podeRecusar = null }) {
  const fora = lista.filter((i) => !linhas.some((l) => l.insumoId === i.id));
  const passo = (un) => (un === "un" ? 1 : 10);
  const [todosIng, setTodosIng] = useState(false);
  // O que vai dentro de algum preparo (óleo, sal, cebola…) só aparece no prato através do preparo.
  const dosPreparos = new Set(Object.values(todos).flatMap((i) => (i?.preparos || []).flatMap((p) => (p.itens || []).map((it) => it.insumoId))));
  const comida = linhas.map((l, n) => [l, n]).filter(([l]) => !ehDescartavel(todos[l.insumoId]));
  const descart = linhas.map((l, n) => [l, n]).filter(([l]) => ehDescartavel(todos[l.insumoId]));
  const dup = jaNoPreparo(linhas, todos);
  const custoLinha = (l) => {
    const ins = todos[l.insumoId];
    return ins && typeof ins.custo === "number" && num(l.qtd) > 0 ? daFicha(l.qtd, ins) * custoPronto(ins, l.preparo, todos) : 0;
  };
  const linha = ([l, n]) => {
        const ins = todos[l.insumoId];
        const u = unidadeDe(ins);
        const q = num(l.qtd);
        const linhaCusto = ins && typeof ins.custo === "number" && q > 0 ? daFicha(l.qtd, ins) * custoPronto(ins, l.preparo, todos) : null;
        const ajustar = (delta) => muda(linhas.map((x, k) => (k === n ? { ...x, qtd: String(Math.max(0, Math.round(((num(x.qtd) || 0) + delta) * 1000) / 1000)).replace(".", ",") } : x)));
        return (
          <div key={l.insumoId || n} className="ficha-linha">
            <div className="ficha-nome">
              {(() => {
                const p = preparoDe(ins, l.preparo);
                return p ? (
                  <strong>
                    {p.nome} <span className="ficha-de">de {ins.nome}</span>
                  </strong>
                ) : (
                  <strong>{ins?.nome || "Ingrediente"}</strong>
                );
              })()}
              <small>{linhaCusto !== null ? `= ${R(linhaCusto)}${preco > 0 ? ` · ${pctPreco(linhaCusto, preco)} do preço` : ""}` : ins && typeof ins.custo !== "number" ? "sem preço (edite o ingrediente)" : ""}</small>
              {ins && q > 0 && (
                <small className="ficha-estoque">
                  {Number(ins.quantidade || 0) > 0
                    ? `Estoque ${mostrarQtd(ins.quantidade, ins.unidade)} → dá para ${Math.floor((Number(ins.quantidade) * rendimentoDe(ins, l.preparo)) / daFicha(l.qtd, ins) + 1e-9)}`
                    : "Sem estoque registrado"}
                </small>
              )}
              <EscolherPreparo linha={l} ins={ins} onChange={(nova) => muda(linhas.map((x, k) => (k === n ? nova : x)))} />
              <QuandoSai linha={l} montagem={montagem} todos={todos} passaveis={passaveis(l)} onChange={(nova) => muda(linhas.map((x, k) => (k === n ? nova : x)))} />
            </div>
            <div className="ficha-qtd">
              <button type="button" aria-label={`Menos ${ins?.nome || ""}`} onClick={() => ajustar(-passo(ins?.unidade))}>−</button>
              <input aria-label={`Quantidade de ${ins?.nome || "ingrediente"} em ${u.sub}`} inputMode="decimal" value={l.qtd} onChange={(e) => muda(linhas.map((x, k) => (k === n ? { ...x, qtd: e.target.value } : x)))} />
              <span>{u.sub}</span>
              <button type="button" aria-label={`Mais ${ins?.nome || ""}`} onClick={() => ajustar(passo(ins?.unidade))}>+</button>
            </div>
            <button type="button" className="fin-btn-x" aria-label={`Tirar ${ins?.nome || "ingrediente"} da ficha`} onClick={() => muda(linhas.filter((_, k) => k !== n))}>✕</button>
          </div>
        );
  };
  const totalDescart = descart.reduce((t, [l]) => t + custoLinha(l), 0);
  return (
    <>
      {linhas.length === 0 && vazio && <p className="fin-explica">{vazio}</p>}
      {comida.map(linha)}
      {dup.length > 0 && (
        <div className="ficha-dup ficha-dup-prep">
          <span>
            {dup.map((d) => `${todos[d.insumoId]?.nome || "Ingrediente"} (já vai no ${String(d.preparo).toLowerCase()})`).join(", ")}: está contando duas vezes.
          </span>
          <button type="button" onClick={() => muda(linhas.filter((l) => !dup.some((d) => d.insumoId === l.insumoId)))}>
            Tirar do prato
          </button>
        </div>
      )}
      {descart.length > 0 && (
        <div className="ficha-descart">
          <div className="ficha-descart-topo">
            <b>Embalagem e descartáveis</b>
            <span>{R(totalDescart)}</span>
          </div>
          <small>Não são ingredientes, mas entram no custo do prato.</small>
          {descart.map((x) => {
            const [l, n] = x;
            const nomeIns = todos[l.insumoId]?.nome || "";
            return (
              <div key={l.insumoId || n} className="ficha-descart-item">
                {linha(x)}
                {podeRecusar && !l.se && (
                  <button type="button" className="ficha-recusar" onClick={() => podeRecusar(nomeIns, (nova) => muda(linhas.map((y, k) => (k === n ? { ...y, ...nova } : y))))}>
                    O cliente pode não querer ({nomeIns})? Toque aqui
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
      {extra}
      {(() => {
        // Preparos: o que a cozinha já deixa pronto (arroz branco, estrogonofe…), agrupados pelo ingrediente
        // (Frango: Assado · Bloquinho; Carne: Guisado). Entra no prato com o custo do pronto.
        const grupos = Object.values(todos)
          .filter((i) => i?.ativo !== false && (i?.preparos || []).length && !linhas.some((l) => l.insumoId === i.id))
          .sort((a, b) => String(a.nome).localeCompare(String(b.nome), "pt-BR"));
        if (!grupos.length) return null;
        return (
          <div className="ficha-por">
            <span>Pôr preparo:</span>
            <div className="ficha-prep-grupos">
              {grupos.map((i) => (
                <div key={i.id} className="ficha-prep-grupo">
                  <b>{i.nome}</b>
                  <div className="ni-sug">
                    {i.preparos.map((p, k) => (
                      <button type="button" key={p.id} className="ficha-prep-chip" onClick={() => muda([...linhas, { insumoId: i.id, qtd: "100", ...(k === 0 ? {} : { preparo: p.id }) }])}>
                        + {p.nome}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      })()}
      {fora.some((i) => ehDescartavel(i)) && (
        <div className="ficha-por">
          <span>Pôr embalagem ou descartável:</span>
          <div className="ni-sug">
            {fora.filter((i) => ehDescartavel(i)).map((i) => (
              <button type="button" key={i.id} onClick={() => muda([...linhas, { insumoId: i.id, qtd: i.unidade === "un" ? "1" : "100" }])}>
                + {i.nome}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="ficha-por">
        <span>Pôr ingrediente:</span>
        <div className="ni-sug">
          {fora.filter((i) => !(i.preparos || []).length && !ehDescartavel(i) && (todosIng || !dosPreparos.has(i.id))).map((i) => (
            <button type="button" key={i.id} onClick={() => muda([...linhas, { insumoId: i.id, qtd: i.unidade === "un" ? "1" : "100" }])}>
              + {i.nome}
            </button>
          ))}
          {!todosIng && fora.some((i) => dosPreparos.has(i.id) && !(i.preparos || []).length) && (
            <button type="button" className="ficha-novo" onClick={() => setTodosIng(true)}>Ver também o que vai nos preparos</button>
          )}
          <button type="button" className="ficha-novo" onClick={() => novo()}>+ Novo ingrediente</button>
        </div>
      </div>
    </>
  );
}

/** 0,75 de 13,00 → "6%" (menos de 1% → "menos de 1%"). */
const pctPreco = (v, preco) => {
  const x = (v / preco) * 100;
  return x > 0 && x < 1 ? "menos de 1%" : `${Math.round(x)}%`;
};
const comRegra = (l) => ({ ...(l.se ? { se: l.se } : {}), ...(l.passa ? { passa: l.passa } : {}), ...(l.preparo ? { preparo: l.preparo } : {}), ...(l.soFora ? { soFora: true } : {}) });

/** Qual preparo do ingrediente vai neste prato (assado, cozido…): cada um rende diferente. Sem escolher, vale o padrão. */
function EscolherPreparo({ linha, ins, onChange }) {
  const preparos = ins?.preparos || [];
  if (!preparos.length) return null;
  const atual = linha.preparo === PREPARO_CRU ? PREPARO_CRU : preparos.some((p) => p.id === linha.preparo) ? linha.preparo : preparos[0].id;
  return (
    <div className="ficha-preparos" role="radiogroup" aria-label={`Preparo de ${ins.nome}`}>
      {[...preparos, { id: PREPARO_CRU, nome: "Cru" }].map((p) => (
        <button
          type="button"
          key={p.id}
          role="radio"
          aria-checked={atual === p.id}
          className={atual === p.id ? "on" : ""}
          onClick={() => {
            // eslint-disable-next-line no-unused-vars
            const { preparo, ...resto } = linha;
            onChange(p.id === preparos[0].id ? resto : { ...resto, preparo: p.id });
          }}
        >
          {p.nome}
        </button>
      ))}
    </div>
  );
}
const paraLinhas = (itens, porId) => (itens || []).map((it) => ({ insumoId: it.insumoId, qtd: String(paraFicha(it.qtd, porId[it.insumoId])).replace(".", ","), ...comRegra(it) }));

/**
 * "Quando sai" de um ingrediente da ficha: sempre, só com uma escolha (Feijão preto/mulato), se o cliente não
 * tirar (Picles) ou só se pedir a mais (Ovo). E, quando não sai, para qual ingrediente vão os gramas
 * (sem feijão → mais arroz). Assim o estoque baixa o que saiu de verdade.
 */
function QuandoSai({ linha, montagem, todos, passaveis, onChange }) {
  const [aberto, setAberto] = useState(false);
  const m = montagem || {};
  const grupos = (m.escolhas || []).filter((g) => (g.opcoes || []).length);
  const vem = m.vem || [];
  const extras = (m.extras || []).map((e) => e.nome);
  if (!grupos.length && !vem.length && !extras.length) return null;
  const se = linha.se || null;
  const tipo = !se ? "" : se.grupo ? `g:${se.grupo}` : se.vem ? "vem" : "extra";
  const grupo = se?.grupo ? grupos.find((g) => g.nome === se.grupo) : null;
  const nomeDe = (id) => todos[id]?.nome || "outro ingrediente";
  const texto = !se
    ? "Sai sempre"
    : se.grupo
    ? `Sai se escolher ${se.opcoes.join(" ou ")}`
    : se.vem
    ? `Sai se não tirar ${se.vem}`
    : `Sai só se pedir a mais: ${se.extra}`;
  const mudarTipo = (t) => {
    if (!t) return onChange({ ...linha, se: undefined, passa: undefined });
    if (t === "vem") return onChange({ ...linha, se: { vem: vem[0] } });
    if (t === "extra") return onChange({ ...linha, se: { extra: extras[0] }, passa: undefined });
    const g = grupos.find((x) => `g:${x.nome}` === t);
    // Começa marcando as opções que não são "Sem …".
    const opcoes = g.opcoes.filter((o) => !/^sem\b/i.test(o));
    onChange({ ...linha, se: { grupo: g.nome, opcoes, padrao: opcoes.includes(g.opcoes[0]) } });
  };
  const alternarOpcao = (o) => {
    const l = se.opcoes.includes(o) ? se.opcoes.filter((x) => x !== o) : [...se.opcoes, o];
    if (l.length) onChange({ ...linha, se: { ...se, opcoes: l, padrao: !!grupo && l.includes(grupo.opcoes[0]) } });
  };
  return (
    <div className="qs">
      <button type="button" className={`qs-btn${se ? " on" : ""}`} onClick={() => setAberto((a) => !a)} aria-expanded={aberto}>
        {texto}
        {se && linha.passa ? ` · senão vai para ${nomeDe(linha.passa)}` : ""}
        {linha.soFora ? " · só fora do local" : ""}
      </button>
      {aberto && (
        <div className="qs-painel">
          <label>
            Quando este ingrediente sai?
            <select value={tipo} onChange={(e) => mudarTipo(e.target.value)}>
              <option value="">Sempre</option>
              {grupos.map((g) => (
                <option key={g.nome} value={`g:${g.nome}`}>Depende de: {g.nome}</option>
              ))}
              {vem.length > 0 && <option value="vem">Se o cliente não tirar do prato</option>}
              {extras.length > 0 && <option value="extra">Só quando pedir a mais</option>}
            </select>
          </label>
          <label className="qs-fora">
            <input type="checkbox" checked={!!linha.soFora} onChange={(e) => onChange({ ...linha, soFora: e.target.checked || undefined })} />
            <span>
              Só sai do estoque quando <b>não</b> for para comer no local
              <small>Para copo de plástico, sacola, marmita e talher descartável: conta na viagem e na entrega, não conta na mesa.</small>
            </span>
          </label>
          {grupo && (
            <div className="qs-ops">
              <small>Sai quando escolher:</small>
              {grupo.opcoes.map((o) => (
                <button type="button" key={o} className={se.opcoes.includes(o) ? "on" : ""} aria-pressed={se.opcoes.includes(o)} onClick={() => alternarOpcao(o)}>
                  {se.opcoes.includes(o) ? "✓ " : ""}
                  {o}
                </button>
              ))}
            </div>
          )}
          {se?.vem !== undefined && (
            <label>
              Item do prato
              <select value={se.vem} onChange={(e) => onChange({ ...linha, se: { vem: e.target.value } })}>
                {vem.map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </select>
            </label>
          )}
          {se?.extra !== undefined && (
            <label>
              O "a mais"
              <select value={se.extra} onChange={(e) => onChange({ ...linha, se: { extra: e.target.value } })}>
                {extras.map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </select>
            </label>
          )}
          {se && !se.extra && (
            <label>
              Quando não sai, a quantidade vai para:
              <select value={linha.passa || ""} onChange={(e) => onChange({ ...linha, passa: e.target.value || undefined })}>
                <option value="">Não vai para nenhum (só não sai)</option>
                {passaveis.filter((i) => i.id !== linha.insumoId).map((i) => (
                  <option key={i.id} value={i.id}>{i.nome}</option>
                ))}
              </select>
            </label>
          )}
          <button type="button" className="qs-ok" onClick={() => setAberto(false)}>OK</button>
        </div>
      )}
    </div>
  );
}

function EditarFicha({ produto, ficha, insumos, porId, onCusto, precoAtual, onNomes, grupos = [] }) {
  const [criados, setCriados] = useState({}); // ingredientes criados aqui (até o banco devolver)
  const todos = { ...criados, ...porId };
  const [linhas, setLinhas] = useState(() => paraLinhas(itensJuntos(ficha), porId));
  const [mudou, setMudou] = useState(false);
  const [novo, setNovo] = useState(false); // { nome? }
  const [escolhendo, setEscolhendo] = useState(false);
  const [msg, setMsg] = useState("");
  // Ingrediente novo no prato: se o nome do prato pede um preparo (Estrogonofe de frango → frango "Estrogonofe"), já vem com ele.
  const comPreparoDoNome = (novas, antes) =>
    novas.map((l) => {
      if (!l.insumoId || l.preparo || antes.some((x) => x.insumoId === l.insumoId)) return l;
      const p = preparoPeloPrato(todos[l.insumoId], produto.nome);
      return p ? { ...l, preparo: p.id } : l;
    });
  const muda = (l) => {
    setLinhas(comPreparoDoNome(l, linhas));
    setMudou(true);
    setMsg("");
  };
  const itens = linhas.filter((l) => l.insumoId && num(l.qtd) > 0).map((l) => ({ insumoId: l.insumoId, qtd: daFicha(l.qtd, todos[l.insumoId]), ...comRegra(l) }));
  // Ingrediente que muda com uma escolha (ex.: o peixe pelo tamanho): quantidade em cada opção.
  const [varia, setVaria] = useState(() => ({
    grupo: ficha?.variaPor?.grupo || "",
    linhas: (ficha?.variaPor?.itens || []).map((it) => ({
      insumoId: it.insumoId,
      qtd: Object.fromEntries(Object.entries(it.qtd || {}).map(([op, q]) => [op, String(paraFicha(q, porId[it.insumoId])).replace(".", ",")])),
      ...comRegra(it),
    })),
  }));
  const mudaVaria = (v) => {
    setVaria({ ...v, linhas: comPreparoDoNome(v.linhas || [], varia.linhas) });
    setMudou(true);
    setMsg("");
  };
  // Só escolhas que mudam o preço ou que são de tamanho/porção (no feijão Carioca ou Preto a quantidade é a mesma).
  const pareceTamanho = (g) =>
    /tamanh|por[cç][aã]o|peso|grama|quilo|kg|ml|litro/i.test(g.nome) ||
    g.opcoes.some((o) => /pequen|m[eé]di[oa]|grande|fam[ií]lia|\b[PMG]\b|\d+\s*(ml|l|g|kg|cm)\b/i.test(o));
  const gruposVaria = grupos.filter((g) => g.temPreco || pareceTamanho(g) || g.nome === ficha?.variaPor?.grupo);
  const grupoVaria = gruposVaria.find((g) => g.nome === varia.grupo) || gruposVaria.find((g) => /tamanh/i.test(g.nome)) || gruposVaria[0] || null;
  const variaPor = (() => {
    if (!grupoVaria) return null;
    const vItens = varia.linhas
      .filter((l) => l.insumoId)
      .map((l) => ({ insumoId: l.insumoId, qtd: Object.fromEntries(grupoVaria.opcoes.map((op) => [op, daFicha(l.qtd?.[op] || "0", todos[l.insumoId])])), ...comRegra(l) }))
      .filter((it) => Object.values(it.qtd).some((q) => q > 0));
    return vItens.length ? { grupo: grupoVaria.nome, opcoes: grupoVaria.opcoes, itens: vItens } : null;
  })();
  const fichaAtual = { itens, variaPor };
  const porOpcao = custosPorOpcao(fichaAtual, todos);
  const contaLoja = usePrecificacao();
  // Com tamanho, o custo do produto é o da 1ª opção (a do preço do produto).
  const custo = custoDaFicha(fichaAtual, todos);
  const preco = Number(String(precoAtual ?? produto.preco ?? "").replace(",", ".")) || 0;
  const custoTxt = custo === null ? "" : String(custo);
  const temItens = itens.length > 0 || !!variaPor;
  useEffect(() => {
    onCusto?.(custoTxt === "" ? null : Number(custoTxt), temItens);
  }, [custoTxt, temItens, onCusto]);
  // Os nomes dos ingredientes (na ordem) viram o "O que vem" do cardápio quando o produto é salvo. O que já vinha
  // no prato e ainda não é ingrediente cadastrado (ex.: Salada) continua no cardápio.
  const nomesJson = JSON.stringify(
    (() => {
      const daFichaNomes = [...linhas, ...varia.linhas].filter((l) => l.insumoId && todos[l.insumoId]?.nome).map((l) => todos[l.insumoId].nome);
      const semCadastro = doCadastro(produto).filter((n) => !acharInsumo(Object.values(todos), n) && !daFichaNomes.some((x) => sem(x) === sem(n)));
      return daFichaNomes.length ? [...daFichaNomes, ...semCadastro] : [];
    })()
  );
  useEffect(() => {
    onNomes?.(JSON.parse(nomesJson));
  }, [nomesJson, onNomes]);
  const lista = [...insumos, ...Object.values(criados).filter((c) => !porId[c.id])];

  // Salva sozinha um instante depois de cada mudança (sem botão a mais na tela do produto).
  const itensJson = JSON.stringify({ itens, variaPor });
  useEffect(() => {
    if (!mudou) return undefined;
    const t = setTimeout(async () => {
      try {
        await setDoc(doc(db, ...L(), "fichas", produto.id), { ...JSON.parse(itensJson), nome: produto.nome, atualizadoEm: new Date().toISOString() });
        setMudou(false);
        setMsg("✓ Ingredientes salvos");
      } catch {
        setMsg("Não foi possível salvar. Confira a internet.");
      }
    }, 700);
    return () => clearTimeout(t);
  }, [itensJson, mudou, produto.id, produto.nome]);
  // Fechou a tela antes do salvamento automático (ex.: tocou em Salvar logo depois de pôr um
  // ingrediente): grava na hora o que estava pendente, para não perder.
  const pendente = useRef(null);
  pendente.current = mudou ? { id: produto.id, nome: produto.nome, itens: itensJson } : null;
  useEffect(
    () => () => {
      const p = pendente.current;
      if (p) setDoc(doc(db, ...L(), "fichas", p.id), { ...JSON.parse(p.itens), nome: p.nome, atualizadoEm: new Date().toISOString() }).catch(() => {});
    },
    []
  );

  const doPrato = (() => {
    const faltam = doCadastro(produto).filter((n) => {
      const ins = acharInsumo(lista, n);
      return !ins || !linhas.some((l) => l.insumoId === ins.id);
    });
    if (!faltam.length) return null;
    return (
      <div className="ficha-por ficha-cadastro">
        <span>Vem neste prato (do cadastro dele):</span>
        <div className="ni-sug">
          {faltam.map((n) => {
            const ins = acharInsumo(lista, n);
            return ins ? (
              <button type="button" key={n} className="ficha-do-prato" onClick={() => muda([...linhas, { insumoId: ins.id, qtd: ins.unidade === "un" ? "1" : "100" }])}>
                + {ins.nome}
              </button>
            ) : (
              <button type="button" key={n} className="ficha-do-prato novo" onClick={() => setNovo({ nome: n })}>
                + {n} <small>(cadastrar o preço)</small>
              </button>
            );
          })}
        </div>
        <small className="ficha-dica">Falta a carne ou outro item principal? Toque em + Novo ingrediente abaixo.</small>
      </div>
    );
  })();

  // Para onde a quantidade pode ir quando o ingrediente não sai: os outros da ficha, na mesma unidade (g → g).
  const naFicha = [...new Set([...linhas, ...varia.linhas].map((l) => l.insumoId).filter(Boolean))].map((id) => todos[id]).filter(Boolean);
  const passaveis = (l) => naFicha.filter((i) => i.unidade === todos[l.insumoId]?.unidade);

  return (
    <div className="ins-ficha">
      <p className="ficha-titulo">O que vai em 1 {produto.porKg ? "kg de " : ""}<b>{produto.nome || "unidade"}</b>?</p>
      <LinhasFicha
        linhas={linhas}
        muda={muda}
        todos={todos}
        lista={lista}
        novo={() => setNovo({})}
        extra={doPrato}
        preco={preco}
        montagem={produto.montagem}
        passaveis={passaveis}
        vazio="Toque nos preparos abaixo para pôr no prato."
        podeRecusar={
          produto.id
            ? (nome, aplicar) => {
                // Vira "vem no prato" (o cliente pode tirar: sem talher, sem sacola) e só sai do estoque se ele não tirar.
                const m = produto.montagem || {};
                const vem = [...new Set([...(m.vem || []), nome])];
                setDoc(doc(db, ...L(), "produtos", produto.id), { montagem: { ...m, vem } }, { merge: true }).catch(() => {});
                aplicar({ se: { vem: nome } });
              }
            : null
        }
      />

      {grupoVaria && (
        <div className="ficha-varia">
          <span className="ficha-varia-titulo">Algum ingrediente muda com {grupoVaria.nome.toLowerCase()}?</span>
          {gruposVaria.length > 1 && (
            <select value={grupoVaria.nome} onChange={(e) => mudaVaria({ ...varia, grupo: e.target.value })} aria-label="Escolha que muda a quantidade">
              {gruposVaria.map((g) => (
                <option key={g.nome} value={g.nome}>{g.nome}</option>
              ))}
            </select>
          )}
          <small className="ficha-dica">
            Ex.: o peixe: 200 g no {grupoVaria.opcoes[0]}, 300 g no {grupoVaria.opcoes[1] || "outro"}. O que é igual em todos (arroz, feijão, salada…) fica nos ingredientes acima.
          </small>
          {varia.linhas.map((l, k) => {
            const ins = todos[l.insumoId];
            const u = unidadeDe(ins);
            return (
              <div key={l.insumoId || k} className="ficha-varia-linha">
                <div className="ficha-varia-nome">
                  <b>{preparoDe(ins, l.preparo) ? <>{preparoDe(ins, l.preparo).nome} <span className="ficha-de">de {ins.nome}</span></> : ins?.nome || "Ingrediente"}</b>
                  <button type="button" className="eo-x" aria-label={`Tirar ${ins?.nome || "ingrediente"}`} onClick={() => mudaVaria({ ...varia, linhas: varia.linhas.filter((_, j) => j !== k) })}>✕</button>
                </div>
                <EscolherPreparo linha={l} ins={ins} onChange={(nova) => mudaVaria({ ...varia, linhas: varia.linhas.map((x, j) => (j === k ? nova : x)) })} />
                <QuandoSai linha={l} montagem={produto.montagem} todos={todos} passaveis={passaveis(l)} onChange={(nova) => mudaVaria({ ...varia, linhas: varia.linhas.map((x, j) => (j === k ? nova : x)) })} />
                <div className="ficha-varia-qtds" style={{ gridTemplateColumns: `repeat(${Math.min(3, grupoVaria.opcoes.length)}, minmax(0, 1fr))` }}>
                  {grupoVaria.opcoes.map((op) => (
                    <div key={op} className="ficha-varia-celula">
                      <span>{op}{((produto.montagem?.escolhas || []).find((g) => g.nome === grupoVaria.nome)?.kg || []).includes(op) ? " (por 1 kg)" : ""}</span>
                      <span className="ficha-varia-campo">
                        <input
                          inputMode="decimal"
                          value={l.qtd?.[op] ?? ""}
                          onChange={(e) => mudaVaria({ ...varia, linhas: varia.linhas.map((x, j) => (j === k ? { ...x, qtd: { ...x.qtd, [op]: e.target.value } } : x)) })}
                          aria-label={`${ins?.nome || "Ingrediente"} no ${op}, em ${u.sub}`}
                        />
                        {u.sub}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
          {(() => {
            const dup = linhas.filter((l) => l.insumoId && varia.linhas.some((v) => v.insumoId === l.insumoId));
            return dup.length ? (
              <div className="ficha-detalhe-aviso">
                {dup.map((l) => todos[l.insumoId]?.nome || "Ingrediente").join(", ")} está nos ingredientes de sempre e aqui nos tamanhos: vale só o daqui.{" "}
                <button type="button" className="ni-link" onClick={() => setLinhas(linhas.filter((l) => !dup.includes(l)))}>
                  Tirar dos de sempre
                </button>
              </div>
            ) : null;
          })()}
          {linhas.some((l) => l.insumoId && todos[l.insumoId]) && (
            <div className="ficha-por ficha-pra-baixo">
              <span>Do prato (lá de cima): toque para pôr a quantidade de cada {grupoVaria.nome.toLowerCase()}</span>
              <div className="ni-sug">
                {linhas
                  .filter((l) => l.insumoId && todos[l.insumoId] && !varia.linhas.some((v) => v.insumoId === l.insumoId))
                  .map((l) => (
                    <button
                      type="button"
                      key={l.insumoId}
                      className="ficha-do-prato"
                      onClick={() => {
                        setLinhas(linhas.filter((x) => x.insumoId !== l.insumoId));
                        mudaVaria({ grupo: grupoVaria.nome, linhas: [...varia.linhas, { insumoId: l.insumoId, qtd: Object.fromEntries(grupoVaria.opcoes.map((op) => [op, l.qtd || "0"])), ...comRegra(l) }] });
                      }}
                    >
                      + {preparoDe(todos[l.insumoId], l.preparo)?.nome || todos[l.insumoId].nome}
                    </button>
                  ))}
              </div>
            </div>
          )}
          <button type="button" className="ficha-escolher-btn" onClick={() => setEscolhendo(true)}>
            + Pôr ingrediente com a quantidade de cada {grupoVaria.nome.toLowerCase()}
          </button>
          {escolhendo && (
            <EscolherIngrediente
              titulo={`Ingrediente que muda com ${grupoVaria.nome.toLowerCase()}`}
              doPrato={linhas.filter((l) => l.insumoId && todos[l.insumoId] && !varia.linhas.some((v) => v.insumoId === l.insumoId)).map((l) => todos[l.insumoId])}
              lista={lista.filter((i) => !varia.linhas.some((l) => l.insumoId === i.id) && !(i.preparos || []).length)}
              preparos={Object.values(todos)
                .filter((i) => i?.ativo !== false && (i?.preparos || []).length && !varia.linhas.some((l) => l.insumoId === i.id))
                .flatMap((i) => i.preparos.map((p, k) => ({ i, p, padrao: k === 0 })))}
              fechar={() => setEscolhendo(false)}
              novo={(nome) => {
                setEscolhendo(false);
                setNovo({ paraVaria: true, nome });
              }}
              escolher={(id, preparo) => {
                setEscolhendo(false);
                const naBase0 = linhas.find((x) => x.insumoId === id);
                const naBase = naBase0 && preparo ? { ...naBase0, preparo } : naBase0 || (preparo ? { preparo } : undefined);
                const ins = todos[id];
                const q = naBase?.qtd || (ins?.unidade === "un" ? "1" : "100");
                if (naBase) setLinhas(linhas.filter((x) => x.insumoId !== id));
                mudaVaria({ grupo: grupoVaria.nome, linhas: [...varia.linhas, { insumoId: id, qtd: Object.fromEntries(grupoVaria.opcoes.map((op) => [op, q])), ...(naBase ? comRegra(naBase) : {}) }] });
              }}
            />
          )}
        </div>
      )}

      {porOpcao && (
        <div className="ficha-custo ficha-custo-opcoes">
          <span>Conta de cada {grupoVaria.nome.toLowerCase()}:</span>
          {porOpcao.map(({ opcao, custo: c }) => {
            const p = grupoVaria.preco?.[opcao] ?? preco;
            // A conta completa de cada tamanho: preço − ingredientes − maquininha − parte das contas da loja.
            const conta = c !== null && contaLoja && contaLoja.conta !== "ingredientes" ? contaDoProduto(c, p, contaLoja) : null;
            const minimo = c !== null && contaLoja && contaLoja.conta !== "ingredientes" ? contaDoProduto(c, 100, contaLoja)?.minimo ?? null : null;
            const ruim = conta ? conta.lucro < 0 : c !== null && p > 0 && p - c < 0;
            return (
              <div key={opcao} className={`ficha-op-conta ${ruim ? "ficha-op-ruim" : ""}`}>
                <b>{opcao}</b>
                {c === null ? (
                  <small>falta o preço de: {semPreco(fichaAtual, todos, opcao).join(", ") || "algum ingrediente"} (ponha em Ingredientes)</small>
                ) : !(p > 0) ? (
                  <small>ingredientes {R(c)} · sem preço de venda{minimo ? `: venda por pelo menos ${R(minimo)}` : ""}</small>
                ) : conta ? (
                  <small>
                    vende {R(p)} − ingredientes {R(c)}{conta.taxas > 0 ? ` − maquininha ${R(conta.taxas)}` : ""}{conta.parteContas > 0 ? ` − contas da loja ${R(conta.parteContas)}` : ""} = <b>lucro {R(conta.lucro)} ({String(conta.margem).replace(".", ",")}%)</b>
                    {conta.faltaVendas ? " · falta dizer quanto a loja vende por mês em Preço certo" : ""}
                  </small>
                ) : (
                  <small>vende {R(p)} · ingredientes {R(c)} · sobra {R(p - c)} ({Math.round(((p - c) / p) * 100)}%)</small>
                )}
                <DetalheConta ficha={fichaAtual} todos={todos} opcao={opcao} opcoes={grupoVaria.opcoes} conta={conta} salvo={contaLoja} />
              </div>
            );
          })}
        </div>
      )}
      {!porOpcao && (
      <div className={`ficha-custo ${custo !== null && preco > 0 && preco - custo < 0 ? "ruim" : ""}`}>
        {custo !== null ? (
          <>
            <span>Custo de 1 {produto.porKg ? "kg de " : ""}{produto.nome || "unidade"}</span>
            <strong>{R(custo)}</strong>
            {(() => {
              const emb = itens.filter((it) => ehDescartavel(todos[it.insumoId])).reduce((t, it) => t + Number(it.qtd) * Number(custoPronto(todos[it.insumoId], it.preparo, todos) || 0), 0);
              return emb > 0 ? <small>comida {R(custo - emb)} + embalagem e descartáveis {R(emb)}</small> : null;
            })()}
            {(() => {
              const da = daParaQuantos(fichaAtual, todos);
              return da ? <small className="ficha-da">{da.quantos === 0 ? `${da.limitante} está sem estoque registrado (registre a compra em Ingredientes para o sistema contar quantos dá para fazer)` : `Com o estoque de hoje dá para fazer mais ${da.quantos}${da.limitante ? ` (quem acaba primeiro: ${da.limitante})` : ""}`}</small> : null;
            })()}
            {preco > 0 && (
              <small>
                vende por {R(preco)} · sobra {R(preco - custo)} ({Math.round(((preco - custo) / preco) * 100)}%) depois do custo
              </small>
            )}
            {(() => {
              // O que mais pesa no preço: os 3 ingredientes mais caros deste produto.
              if (!(preco > 0) || itens.length < 3) return null;
              const caros = itens
                .map((it) => ({ nome: nomeComPreparo(todos[it.insumoId], it.preparo), v: Number(it.qtd) * Number(custoPronto(todos[it.insumoId], it.preparo, todos) || 0) }))
                .filter((x) => x.nome && x.v > 0)
                .sort((a, b) => b.v - a.v)
                .slice(0, 3);
              return caros.length ? <small className="ficha-pesa">O que mais pesa: {caros.map((x) => `${x.nome} ${R(x.v)} (${pctPreco(x.v, preco)})`).join(" · ")}</small> : null;
            })()}
          </>
        ) : (
          <span>{itens.length ? `Falta o preço de: ${semPreco(fichaAtual, todos).join(", ") || "algum ingrediente"}. Ponha em Ingredientes que a conta aparece.` : "Ponha os ingredientes para ver quanto custa."}</span>
        )}
      </div>
      )}

      <p className={mudou ? "ficha-pendente" : "fin-ok ficha-ok"} aria-live="polite">{mudou ? <><span className="girando" aria-hidden="true" />Salvando…</> : msg}</p>
      {novo && (
        <NovoInsumo
          insumos={lista}
          nomeInicial={novo.nome || ""}
          fechar={() => setNovo(false)}
          aoCriar={(ins) => {
            setCriados((c) => ({ ...c, [ins.id]: ins }));
            const q = ins.unidade === "un" ? "1" : "100";
            // Cadastrado pela lista "muda com o tamanho": já entra lá, com a quantidade em cada opção.
            if (novo.paraVaria && grupoVaria) mudaVaria({ grupo: grupoVaria.nome, linhas: [...varia.linhas, { insumoId: ins.id, qtd: Object.fromEntries(grupoVaria.opcoes.map((op) => [op, q])) }] });
            else muda([...linhas, { insumoId: ins.id, qtd: q }]);
          }}
        />
      )}
      <PesoDoPrato produto={produto} ficha={fichaAtual} todos={todos} />
    </div>
  );
}

/** O que o dono salvou no Preço certo (configuracoes/precificacao); null enquanto carrega. */

/** Peso de 1 unidade pela ficha, do jeito que o prato sai normalmente (com a opção do tamanho, se tiver):
 * a soma do que vai em g/kg e ml/litro. Alternativas (arroz OU macarrão, feijão preto OU mulato) contam uma vez. */
export function pesoDaFicha(ficha, todos, opcao) {
  let kg = 0;
  for (const it of itensMontados(itensDaOpcao(ficha, opcao), null)) {
    const u = todos[it.insumoId]?.unidade;
    if (u === "kg" || u === "L") kg += Number(it.qtd || 0);
  }
  return Math.round(kg * 1000) / 1000;
}

/** Ingredientes da ficha (na opção) que ainda estão sem preço. */
export function semPreco(ficha, todos, opcao) {
  return itensMontados(itensDaOpcao(ficha, opcao), null)
    .filter((it) => typeof todos[it.insumoId]?.custo !== "number")
    .map((it) => todos[it.insumoId]?.nome || "ingrediente sem cadastro");
}

export const textoPeso = (kg) => (kg >= 1 ? `${String(Math.round(kg * 100) / 100).replace(".", ",")} kg` : `${Math.round(kg * 1000)} g`);

/** "Este prato pesa": pelo que vai nele (ficha) ou pelo que deu na balança, e se aparece no cardápio. */
function PesoDoPrato({ produto, ficha, todos }) {
  const opcoes = ficha?.variaPor?.itens?.length ? ficha.variaPor.opcoes || [] : [];
  const porOpcao = opcoes.map((op) => ({ op, kg: pesoDaFicha(ficha, todos, op) })).filter((x) => x.kg > 0);
  const calc = porOpcao.length ? porOpcao[0].kg : pesoDaFicha(ficha, todos);
  const salvo = typeof produto.peso === "number" && produto.peso > 0 ? produto.peso : null;
  const [balanca, setBalanca] = useState(salvo ? String(Math.round(salvo * 1000)) : "");
  const [mostrar, setMostrar] = useState(produto.mostrarPeso === true);
  const [msg, setMsg] = useState("");
  if (!calc && !salvo) return null;
  async function gravar(dados) {
    try {
      await setDoc(doc(db, ...L(), "produtos", produto.id), { ...dados, atualizadoEm: new Date().toISOString() }, { merge: true });
      setMsg("✓ Salvo");
    } catch {
      setMsg("Não foi possível salvar. Confira a internet.");
    }
  }
  const g = Number(String(balanca).replace(",", "."));
  const final = g > 0 ? g / 1000 : calc;
  return (
    <div className="ficha-peso">
      <div className="ficha-peso-topo">
        <span>Este prato pesa</span>
        <strong>{textoPeso(final)}</strong>
      </div>
      {porOpcao.length > 1 && (
        <div className="ficha-peso-opcoes">
          {porOpcao.map((x) => (
            <span key={x.op}>
              {x.op}: <b>{textoPeso(x.kg)}</b>
            </span>
          ))}
        </div>
      )}
      {calc > 0 && <small>Pelos ingredientes da ficha{porOpcao.length > 1 ? ` (${porOpcao[0].op})` : ""}: {textoPeso(calc)}{g > 0 && Math.abs(g / 1000 - calc) > 0.01 ? ` · na balança deu ${textoPeso(g / 1000)}` : ""}</small>}
      <label className="ficha-peso-linha">
        Pesou na balança? Deu
        <input
          inputMode="decimal"
          placeholder={calc ? String(Math.round(calc * 1000)) : "600"}
          value={balanca}
          onChange={(e) => setBalanca(e.target.value.replace(/[^\d,.]/g, ""))}
          onBlur={() => gravar({ peso: g > 0 ? Math.round(g) / 1000 : null })}
          aria-label="Peso do prato na balança, em gramas"
        />
        g
      </label>
      <label className="ficha-peso-check">
        <input
          type="checkbox"
          checked={mostrar}
          onChange={(e) => {
            setMostrar(e.target.checked);
            gravar({ mostrarPeso: e.target.checked, peso: final > 0 ? final : null });
          }}
        />
        Mostrar o peso no cardápio do cliente
      </label>
      {msg && <small className="ficha-peso-msg">{msg}</small>}
    </div>
  );
}


/** "Ver a conta": quanto cada ingrediente pesa no custo deste tamanho e de onde vem a parte das contas da loja. */
function DetalheConta({ ficha, todos, opcao, opcoes = [], conta, salvo }) {
  const itens = itensMontados(itensDaOpcao(ficha, opcao), null)
    .map((it) => {
      const ins = todos[it.insumoId];
      const un = custoPronto(ins, it.preparo, todos);
      return { nome: nomeComPreparo(ins, it.preparo), qtd: Number(it.qtd || 0), unidade: ins?.unidade, un, rende: rendimentoDe(ins, it.preparo), cru: ins?.custo ?? null, valor: un === null ? null : Math.round(Number(it.qtd || 0) * un * 100) / 100 };
    })
    .sort((a, b) => (b.valor ?? 0) - (a.valor ?? 0));
  if (!itens.length) return null;
  const sem = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  // Embalagem (ou item) com o nome de OUTRO tamanho neste tamanho: costuma ser engano (marmita M na P).
  const outros = opcoes.filter((o) => o !== opcao && o.trim().length > 1);
  const trocados = itens.filter((it) => outros.some((o) => sem(it.nome).includes(sem(o))) && !sem(it.nome).includes(sem(opcao)));
  const contas = pctDasContas(salvo || {});
  const nomeU = (u) => (u === "kg" ? "kg" : u === "L" ? "litro" : "un");
  return (
    <details className="ficha-detalhe">
      <summary>Ver a conta da {opcao}</summary>
      {trocados.length > 0 && (
        <p className="ficha-detalhe-aviso">
          Confira: {trocados.map((t) => t.nome).join(", ")} está na {opcao}. Se não vai nela, ponha 0 nesta coluna.
        </p>
      )}
      <ul>
        {itens.map((it, k) => (
          <li key={k}>
            <span>
              {it.nome}{" "}
              <small>
                {mostrarQtd(it.qtd, it.unidade)}
                {it.un !== null ? ` × ${R(it.un)}/${nomeU(it.unidade)}` : ""}
                {it.un !== null && (it.unidade === "kg" || it.unidade === "L") ? ` (o ${it.unidade === "kg" ? "grama" : "ml"} sai R$ ${(it.un / 1000).toFixed(3).replace(".", ",")})` : ""}
                {it.rende !== 1 ? ` · pronto: ${textoRende(it.rende)} (cru ${R(it.cru)}/${nomeU(it.unidade)})` : ""}
              </small>
            </span>
            <b>{it.valor === null ? "sem preço" : R(it.valor)}</b>
          </li>
        ))}
      </ul>
      {conta && conta.parteContas > 0 && (
        <p className="ficha-detalhe-contas">
          Parte das contas da loja: {contas.contasMes > 0 && contas.vendasMes ? `${R(contas.contasMes)} de contas por mês ÷ ${R(contas.vendasMes)} de vendas por mês = ` : ""}
          {String(contas.pct).replace(".", ",")}% de cada venda → {R(conta.parteContas)}. Muda em Preço certo (contas e quanto a loja vende por mês).
        </p>
      )}
    </details>
  );
}


/** Janela para escolher um ingrediente (no visual do sistema, com busca): os do prato primeiro, depois todos. */
export function EscolherIngrediente({ titulo, doPrato = [], lista = [], preparos = [], escolher, novo, fechar }) {
  const [busca, setBusca] = useState("");
  const q = sem(busca);
  const filtra = (l) => (q ? l.filter((i) => sem(i.nome).includes(q)) : l);
  const idsPrato = new Set(doPrato.map((i) => i.id));
  const prato = filtra(doPrato);
  const outros = filtra(lista.filter((i) => !idsPrato.has(i.id)));
  const linha = (i) => (
    <button type="button" key={i.id} className="ei-item" onClick={() => escolher(i.id)}>
      <span>{i.nome}</span>
      <small>{typeof i.custo === "number" ? `${R(i.custo)}/${i.unidade === "un" ? "un" : i.unidade === "L" ? "litro" : "kg"}` : "sem preço"}</small>
    </button>
  );
  return (
    <div className="ins-modal" role="dialog" aria-modal="true" aria-label={titulo} onClick={fechar}>
      <div className="ins-modal-caixa ei" onClick={(e) => e.stopPropagation()}>
        <div className="ei-topo">
          <h2>{titulo}</h2>
          <button type="button" className="eo-x" aria-label="Fechar" onClick={fechar}>✕</button>
        </div>
        <input className="ei-busca" type="search" placeholder="Buscar ingrediente" value={busca} onChange={(e) => setBusca(e.target.value)} autoFocus />
        <div className="ei-lista">
          {(() => {
            const ps = q ? preparos.filter(({ i, p }) => sem(p.nome).includes(q) || sem(i.nome).includes(q)) : preparos;
            if (!ps.length) return null;
            return (
              <>
                <p className="ei-grupo">Preparos</p>
                {ps.map(({ i, p, padrao }) => (
                  <button type="button" key={`${i.id}-${p.id}`} className="ei-item" onClick={() => escolher(i.id, padrao ? undefined : p.id)}>
                    <span>
                      {p.nome} <em className="ficha-de">de {i.nome}</em>
                    </span>
                    <small>{typeof i.custo === "number" ? `${R(custoPronto(i, p.id, Object.fromEntries(lista.concat(doPrato).map((x) => [x.id, x]))))}/kg pronto` : "sem preço"}</small>
                  </button>
                ))}
              </>
            );
          })()}
          {prato.length > 0 && (
            <>
              <p className="ei-grupo">Do prato</p>
              {prato.map(linha)}
            </>
          )}
          {outros.length > 0 && (
            <>
              <p className="ei-grupo">{prato.length ? "Outros ingredientes" : "Ingredientes"}</p>
              {outros.map(linha)}
            </>
          )}
          {!prato.length && !outros.length && !preparos.length && <p className="ei-vazio">Nenhum ingrediente com esse nome.</p>}
        </div>
        <button type="button" className="ei-novo" onClick={() => novo(busca.trim())}>
          + Cadastrar ingrediente novo{busca.trim() ? `: ${busca.trim()}` : ""}
        </button>
      </div>
    </div>
  );
}

export function usePrecificacao() {
  const [salvo, setSalvo] = useState(null);
  useEffect(() => onSnapshot(doc(db, ...L(), "configuracoes", "precificacao"), (s) => setSalvo(s.data() || {}), () => setSalvo({})), []);
  return salvo;
}

/** Resumo do produto pelo custo dos ingredientes: quanto sobra em cada unidade (sem despesa fixa nem meta, que
 *  ficam no resultado do mês do Preço certo). */
export function PrecoNoProduto({ custo, preco, digitado = false }) {
  const salvo = usePrecificacao();
  if (salvo === null || typeof custo !== "number") return null;
  const p = Number(String(preco ?? "").replace(",", ".")) || 0;
  if (salvo.conta === "ingredientes") {
    const peso = pesoIngredientes(salvo);
    const minimo = precoBonito(custo / (peso / 100));
    const bom = p >= minimo - 0.004;
    return (
      <div className={`pnp ${bom ? "bom" : "baixo"}`}>
        <div className="pnp-conta">
          <span>Ingredientes (comida)</span><b>{R(custo)}</b>
          <span>Preço de hoje</span><b>{R(p)}</b>
          <span className="pnp-total">Preço mínimo ({String(peso).replace(".", ",")}% de ingredientes)</span><b className="pnp-total">{R(minimo)}</b>
        </div>
        <p>{bom ? `✓ Preço bom: os ingredientes são ${p > 0 ? Math.round((custo / p) * 100) : 0}% do preço.` : `Abaixo do mínimo: os ingredientes pesam demais no preço.`}</p>
      </div>
    );
  }
  const c = contaDoProduto(custo, p, salvo);
  if (!c) {
    // Sem preço de venda: a conta não some; diz o mínimo (com a maquininha e a parte das contas da loja).
    const minimo = contaDoProduto(custo, 100, salvo)?.minimo ?? null;
    return (
      <div className="pnp baixo">
        <div className="pnp-conta">
          <span>Preço de hoje</span><b>{R(p)}</b>
          <span>{digitado ? "− Custo digitado" : "− Ingredientes (com a embalagem)"}</span><b>{R(custo)}</b>
        </div>
        <p>Ponha o preço de venda para ver o lucro, já descontando a maquininha e a parte das contas da loja (luz, gás, aluguel…).{minimo ? ` Para não ter prejuízo, venda por pelo menos ${R(minimo)}.` : ""}</p>
      </div>
    );
  }
  return (
    <div className={`pnp ${c.lucro > 0 ? "bom" : "baixo"}`}>
      <div className="pnp-conta">
        <span>Preço de hoje</span><b>{R(p)}</b>
        <span>{digitado ? "− Custo digitado" : "− Ingredientes (com a embalagem)"}</span><b>{R(custo)}</b>
        {c.taxas > 0 && (<><span>− Maquininha e impostos</span><b>{R(c.taxas)}</b></>)}
        {c.parteContas > 0 && (<><span>− Parte das contas da loja</span><b>{R(c.parteContas)}</b></>)}
        <span className="pnp-total">= Lucro para você</span><b className="pnp-total">{R(c.lucro)}</b>
      </div>
      <p>
        {c.faltaVendas
          ? "Falta a parte das contas: diga quanto a loja vende por mês em Preço certo."
          : c.lucro < 0
          ? `Prejuízo de ${R(-c.lucro)} em cada um.${c.minimo ? ` Precisa vender por pelo menos ${R(c.minimo)}.` : ""}`
          : `${String(c.margem).replace(".", ",")}% do preço é lucro.${c.minimo ? ` Abaixo de ${R(c.minimo)} dá prejuízo.` : ""}`}
      </p>
    </div>
  );
}

/** Ingredientes do produto (o custo sai deles: o preço de cada um fica em Cardápio e estoque → Custos) + preço certo. */
export function FichaDoProduto({ produto, precoAtual, onNomes, grupos = [] }) {
  const [insumos, setInsumos] = useState(null);
  const [ficha, setFicha] = useState(undefined);
  const [custoManual, setCustoManual] = useState(undefined);
  const [custoFicha, setCustoFicha] = useState({ custo: null, temItens: false });
  useEffect(() => onSnapshot(collection(db, ...L(), "insumos"), (s) => setInsumos(s.docs.map((d) => ({ id: d.id, ...d.data() }))), () => setInsumos([])), []);
  useEffect(() => onSnapshot(doc(db, ...L(), "fichas", produto.id), (s) => setFicha(s.exists() ? s.data() : null), () => setFicha(null)), [produto.id]);
  useEffect(() => onSnapshot(doc(db, ...L(), "custos", produto.id), (s) => setCustoManual(typeof s.data()?.custo === "number" ? s.data().custo : null), () => setCustoManual(null)), [produto.id]);
  const aoCusto = useCallback((custo, temItens) => setCustoFicha({ custo, temItens }), []);
  if (insumos === null || ficha === undefined || custoManual === undefined) return <p className="fin-carregando"><span className="if-carrega" aria-hidden="true"><i /></span>Carregando…</p>;
  const ativos = insumos.filter((i) => i.ativo !== false).sort((a, b) => String(a.nome).localeCompare(String(b.nome), "pt-BR"));
  const porId = Object.fromEntries(insumos.map((i) => [i.id, i]));
  const custo = custoFicha.temItens ? custoFicha.custo : custoManual;
  const digitado = !custoFicha.temItens && typeof custoManual === "number";
  // Custo digitado antes (sem ingredientes): fica valendo até o dono pôr os ingredientes ou apagar.
  async function apagarDigitado() {
    try {
      await setDoc(doc(db, ...L(), "custos", produto.id), { custo: null, nome: produto.nome, atualizadoEm: new Date().toISOString() }, { merge: true });
    } catch {
      avisarErro("Não foi possível apagar. Confira a internet e tente de novo.");
    }
  }
  return (
    <div className="fdp">
      <EditarFicha produto={produto} ficha={ficha} insumos={ativos} porId={porId} onCusto={aoCusto} precoAtual={precoAtual} onNomes={onNomes} grupos={grupos} />
      {digitado && (
        <p className="fin-aviso fdp-digitado">
          Este produto está com um custo digitado antes ({R(custoManual)}), sem ingredientes. Ponha os ingredientes acima (em gramas: ex. 150 g de arroz por porção) que o custo passa a ser deles.{" "}
          <button type="button" className="ni-link" onClick={apagarDigitado}>Apagar o custo digitado</button>
        </p>
      )}
      <PrecoNoProduto custo={custo} preco={precoAtual ?? produto.preco} digitado={digitado} />
    </div>
  );
}
