// Conta do entregador: o vizinho que faz entrega de vez em quando e come na casa.
//
// Espelho do fiado. No fiado o cliente deve à loja; aqui a loja deve a ele. Cada entrega soma; o
// que ele come e o que ela paga descontam. O pagamento em dinheiro sai da gaveta do dia em que foi
// pago, como movimento de caixa, e não mexe no dia das entregas.
import { useEffect, useState } from "react";
import { addDoc, collection, limit, onSnapshot, orderBy, query, serverTimestamp } from "../../firestore";
import { auth, db } from "../../firebase";
import { L } from "../../loja";
import { registrar } from "../../utils/registro";
import { avisar, avisarErro } from "../../utils/aviso";
import { lerValor } from "../../utils/financas";
import { nomeLimpo, porEntregador, textoSaldo } from "../../utils/entregador";
import { useCaixaAberto } from "../../components/AvisoCaixa";
import "../../styles/Garcom/Financas.css";

const quem = () => auth.currentUser?.email || "";
const R = (v) => `R$ ${Number(v || 0).toFixed(2).replace(".", ",")}`;
const dia = (iso) => (iso ? new Date(iso).toLocaleDateString("pt-BR") : "");
const TIPOS = {
  entrega: { nome: "Entrega feita", ajuda: "Quanto você paga por entrega", acao: "Lançou entrega do entregador" },
  consumo: { nome: "Comeu", ajuda: "Quanto ele consumiu, para descontar", acao: "Entregador comeu: descontou da conta" },
  pagamento: { nome: "Paguei", ajuda: "Quanto você pagou a ele em dinheiro", acao: "Pagou o entregador" },
};

export default function Entregador() {
  const [movs, setMovs] = useState(null);
  const [aberto, setAberto] = useState("");
  const [form, setForm] = useState(null); // { tipo, nome, valor, salvando }
  const caixa = useCaixaAberto(true);

  useEffect(
    () =>
      onSnapshot(
        query(collection(db, ...L(), "entregadorMov"), orderBy("em", "desc"), limit(400)),
        (s) => setMovs(s.docs.map((d) => ({ id: d.id, ...d.data() }))),
        () => setMovs([])
      ),
    []
  );

  if (movs === null) return <p className="fin-explica">Carregando…</p>;
  const pessoas = porEntregador(movs);
  const aDever = pessoas.reduce((t, p) => t + Math.max(0, p.saldo), 0);

  async function salvar() {
    const nome = nomeLimpo(form.nome);
    const valor = lerValor(form.valor);
    if (!nome) return setForm({ ...form, erro: "Escreva o nome." });
    if (!(valor > 0)) return setForm({ ...form, erro: "Escreva o valor." });
    setForm({ ...form, salvando: true, erro: "" });
    const em = new Date().toISOString();
    try {
      await addDoc(collection(db, ...L(), "entregadorMov"), { nome, tipo: form.tipo, valor, em, por: quem(), criadoEm: serverTimestamp() });
      // Só o dinheiro que sai da gaveta vira movimento de caixa. Entrega e consumo são conta entre
      // os dois: não tiram nem põem dinheiro agora.
      if (form.tipo === "pagamento" && caixa?.id)
        await addDoc(collection(db, ...L(), "caixaMov"), {
          caixaId: caixa.id,
          tipo: "sangria",
          valor,
          motivo: `Pagou o entregador: ${nome}`.slice(0, 100),
          em,
          por: quem(),
          criadoEm: serverTimestamp(),
        });
      registrar({
        area: "dinheiro",
        acao: TIPOS[form.tipo].acao,
        texto: `${nome}: ${R(valor)}${form.tipo === "pagamento" && !caixa?.id ? " (caixa fechado: não saiu da gaveta)" : ""}`,
        valor,
      });
      avisar("✓ Lançado");
      setAberto(nome);
      setForm(null);
    } catch {
      setForm({ ...form, salvando: false });
      avisarErro("Não foi possível lançar. Confira a internet e tente de novo.");
    }
  }

  const abrirForm = (tipo, nome = "") => setForm({ tipo, nome, valor: "", salvando: false, erro: "" });

  return (
    <div className="container">
      <p className="fin-explica">
        Para quem faz entrega de vez em quando e come na casa. O que você deve a ele vai somando; o que ele
        consome e o que você paga descontam.
      </p>

      <div className="fin-total">
        <span>Você deve, no total</span>
        <strong>{R(aDever)}</strong>
      </div>

      <div className="ins-separar">
        <button type="button" className="ins-btn" onClick={() => abrirForm("entrega")}>Entrega feita</button>
        <button type="button" className="ins-btn" onClick={() => abrirForm("consumo")}>Comeu</button>
        <button type="button" className="ins-btn" onClick={() => abrirForm("pagamento")}>Paguei</button>
      </div>

      {form && (
        <div className="cx-reabrir">
          <h3>{TIPOS[form.tipo].nome}</h3>
          <label className="ni-cat-rotulo" htmlFor="ent-nome">Quem</label>
          <input
            id="ent-nome"
            autoFocus={!form.nome}
            list="ent-nomes"
            maxLength={40}
            placeholder="Nome do entregador"
            value={form.nome}
            onChange={(e) => setForm({ ...form, nome: e.target.value, erro: "" })}
          />
          <datalist id="ent-nomes">
            {pessoas.map((p) => (
              <option key={p.nome} value={p.nome} />
            ))}
          </datalist>
          <label className="ni-cat-rotulo" htmlFor="ent-valor">{TIPOS[form.tipo].ajuda}</label>
          <input
            id="ent-valor"
            inputMode="decimal"
            maxLength={12}
            placeholder="8,00"
            value={form.valor}
            onChange={(e) => setForm({ ...form, valor: e.target.value, erro: "" })}
          />
          {form.tipo === "pagamento" && !caixa?.id && (
            <p className="fin-erro">O caixa está fechado: o valor não vai sair da gaveta de hoje. Abra o caixa antes, ou lance depois.</p>
          )}
          {form.erro && <p className="fin-erro">{form.erro}</p>}
          <div className="ins-modal-botoes">
            <button type="button" className="ins-btn" onClick={() => setForm(null)} disabled={form.salvando}>Cancelar</button>
            <button type="button" className="btn-verde" onClick={salvar} disabled={form.salvando}>
              {form.salvando ? "Salvando…" : "Lançar"}
            </button>
          </div>
        </div>
      )}

      {pessoas.length === 0 ? (
        <p className="fin-explica">Ninguém lançado ainda.</p>
      ) : (
        pessoas.map((p) => {
          const t = textoSaldo(p.nome, p.saldo);
          const ab = aberto === p.nome;
          return (
            <div className="relatorio-documento no-print" key={p.nome}>
              <button type="button" className="hist-mesa-topo" onClick={() => setAberto(ab ? "" : p.nome)} aria-expanded={ab}>
                <span>
                  <strong>{t.titulo}</strong>
                  <small> · {p.movs.length} {p.movs.length === 1 ? "lançamento" : "lançamentos"}</small>
                </span>
                <strong>{t.valor}</strong>
              </button>
              {ab && (
                <>
                  <ul className="fin-lista">
                    {p.movs.map((m) => (
                      <li key={m.id}>
                        <span>
                          <strong>{TIPOS[m.tipo]?.nome || m.tipo}</strong>
                          <small> · {dia(m.em)}</small>
                        </span>
                        <strong className={m.tipo === "entrega" ? "ent-mais" : "ent-menos"}>
                          {m.tipo === "entrega" ? "+" : "−"} {R(m.valor)}
                        </strong>
                      </li>
                    ))}
                  </ul>
                  <div className="ins-separar">
                    <button type="button" className="ins-btn" onClick={() => abrirForm("entrega", p.nome)}>Entrega feita</button>
                    <button type="button" className="ins-btn" onClick={() => abrirForm("consumo", p.nome)}>Comeu</button>
                    {p.saldo > 0 && (
                      <button type="button" className="btn-verde" onClick={() => setForm({ tipo: "pagamento", nome: p.nome, valor: String(p.saldo).replace(".", ","), salvando: false, erro: "" })}>
                        Pagar {t.valor}
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          );
        })
      )}
    </div>
  );
}
