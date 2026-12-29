// Caderneta do fiado: quem levou sem pagar, quanto deve, e a baixa quando pagar.
//
// A venda do fiado já entrou no dia em que foi feita (é venda), mas o dinheiro não entrou na
// gaveta. Quando o cliente paga, o dinheiro entra no caixa DO DIA EM QUE PAGOU: por isso a baixa
// em dinheiro vira um movimento de caixa, e não mexe no dia da venda. Sem isso o caixa de hoje
// fecharia sobrando o valor recebido.
import { useEffect, useState } from "react";
import { addDoc, collection, doc, limit, onSnapshot, orderBy, query, serverTimestamp, updateDoc } from "../../firestore";
import { auth, db } from "../../firebase";
import { L } from "../../loja";
import { registrar } from "../../utils/registro";
import { useCaixaAberto } from "../../components/AvisoCaixa";
import "../../styles/Garcom/Financas.css";

// Quem deu a baixa: a conta do aparelho, igual ao resto do dinheiro.
const quem = () => auth.currentUser?.email || "";
const R = (v) => `R$ ${Number(v || 0).toFixed(2).replace(".", ",")}`;
const dia = (iso) => (iso ? new Date(iso).toLocaleDateString("pt-BR") : "");

export default function Fiado() {
  const [lista, setLista] = useState(null);
  const [recebendo, setRecebendo] = useState(null);
  const [forma, setForma] = useState("Dinheiro");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const caixa = useCaixaAberto(true);

  useEffect(
    () =>
      onSnapshot(
        query(collection(db, ...L(), "fiados"), orderBy("em", "desc"), limit(200)),
        (s) => setLista(s.docs.map((d) => ({ id: d.id, ...d.data() }))),
        () => setLista([])
      ),
    []
  );

  if (lista === null) return <p className="fin-explica">Carregando…</p>;
  const devendo = lista.filter((f) => !f.pago);
  const pagos = lista.filter((f) => f.pago).slice(0, 20);
  const total = devendo.reduce((t, f) => t + Number(f.valor || 0), 0);
  // Quem deve mais de uma vez aparece somado no topo: é assim que a dona cobra.
  const porNome = Object.entries(
    devendo.reduce((m, f) => ({ ...m, [String(f.nome || "Sem nome")]: (m[String(f.nome || "Sem nome")] || 0) + Number(f.valor || 0) }), {})
  ).sort((a, b) => b[1] - a[1]);

  async function receber(f) {
    setSalvando(true);
    setErro("");
    try {
      await updateDoc(doc(db, ...L(), "fiados", f.id), {
        pago: true,
        pagoEm: new Date().toISOString(),
        pagoForma: forma,
        pagoPor: quem(),
      });
      // Só o dinheiro muda a gaveta. No Pix o valor cai no banco, e a conferência do Pix do dia
      // olha as vendas, não isto: por isso aqui não entra movimento nenhum.
      if (forma === "Dinheiro" && caixa?.id)
        await addDoc(collection(db, ...L(), "caixaMov"), {
          caixaId: caixa.id,
          tipo: "suprimento",
          valor: Number(f.valor || 0),
          motivo: `Fiado recebido: ${String(f.nome || "")}`.slice(0, 100),
          em: new Date().toISOString(),
          por: quem(),
          criadoEm: serverTimestamp(),
        });
      registrar({
        area: "dinheiro",
        acao: "Recebeu um fiado",
        texto: `${f.nome} pagou ${R(f.valor)} em ${forma}${forma === "Dinheiro" && !caixa?.id ? " (caixa fechado: não entrou na gaveta)" : ""}`,
        valor: Number(f.valor || 0),
      });
      setRecebendo(null);
    } catch {
      setErro("Não foi possível dar baixa. Confira a internet.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="fin-tela">
      <p className="fin-explica">
        Quem levou e ainda não pagou. A venda já está no dia em que foi feita; o dinheiro entra no caixa do dia em que o
        cliente pagar.
      </p>

      {devendo.length === 0 ? (
        <p className="fin-explica">Ninguém está devendo.</p>
      ) : (
        <>
          <div className="cx-turnos-total">
            <span>A receber</span>
            <strong>{R(total)}</strong>
          </div>
          <div className="relatorio-documento no-print">
            <h2>Quem está devendo</h2>
            <ul className="fin-lista">
              {porNome.map(([nome, v]) => (
                <li key={nome}>
                  <span>{nome}</span>
                  <strong>{R(v)}</strong>
                </li>
              ))}
            </ul>
          </div>
          <div className="relatorio-documento no-print">
            <h2>Cada conta</h2>
            <ul className="fin-lista">
              {devendo.map((f) => (
                <li key={f.id}>
                  <span>
                    <strong>{f.nome}</strong>
                    <small> · {f.titulo || `Mesa ${f.mesa}`} · {dia(f.em)}</small>
                  </span>
                  <span className="fia-direita">
                    <strong>{R(f.valor)}</strong>
                    <button type="button" className="ins-btn" onClick={() => { setErro(""); setForma("Dinheiro"); setRecebendo(f); }}>
                      Receber
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}

      {recebendo && (
        <div className="cx-reabrir">
          <h3>{recebendo.nome} pagou {R(recebendo.valor)}</h3>
          <div className="cx-turnos-escolha" role="group" aria-label="Como pagou">
            {["Dinheiro", "Pix", "Débito", "Crédito"].map((f) => (
              <button key={f} type="button" className={`ins-btn${forma === f ? " ativo" : ""}`} onClick={() => setForma(f)}>
                {f}
              </button>
            ))}
          </div>
          {forma === "Dinheiro" && !caixa?.id && (
            <p className="fin-erro">O caixa está fechado: o valor não vai entrar na gaveta de hoje. Abra o caixa antes, ou dê baixa depois.</p>
          )}
          {erro && <p className="fin-erro">{erro}</p>}
          <div className="ins-modal-botoes">
            <button type="button" className="ins-btn" onClick={() => setRecebendo(null)} disabled={salvando}>Cancelar</button>
            <button type="button" className="btn-verde" onClick={() => receber(recebendo)} disabled={salvando}>
              {salvando ? "Salvando…" : "Confirmar o pagamento"}
            </button>
          </div>
        </div>
      )}

      {pagos.length > 0 && (
        <div className="relatorio-documento no-print">
          <h2>Já pagaram</h2>
          <ul className="fin-lista">
            {pagos.map((f) => (
              <li key={f.id}>
                <span>
                  {f.nome}
                  <small> · {dia(f.em)} · pagou {dia(f.pagoEm)} em {f.pagoForma || "?"}</small>
                </span>
                <strong>{R(f.valor)}</strong>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
