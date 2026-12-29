import { useEffect, useState } from "react";
import { doc, getDoc, setDoc } from "../firestore";
import { db } from "../firebase";
import { L } from "../loja";

/**
 * Checklist de fim de turno (só a dona mexe). Os itens ficam em configuracoes/checklistCaixa e
 * aparecem na hora de fechar o caixa. Cada loja tem a sua lista: o que serve para um restaurante
 * não serve para outro.
 */
const SUGERIDOS = [
  "Conferiu o dinheiro da gaveta",
  "Fechou a maquininha do cartão",
  "Guardou o dinheiro no cofre",
  "Conferiu as comandas e mesas abertas",
  "Limpou e organizou o balcão",
];

export const docChecklist = () => doc(db, ...L(), "configuracoes", "checklistCaixa");

export default function ChecklistCaixaConfig() {
  const [itens, setItens] = useState(null);
  const [novo, setNovo] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [ok, setOk] = useState("");

  useEffect(() => {
    getDoc(docChecklist())
      .then((d) => setItens(Array.isArray(d.data()?.itens) ? d.data().itens.map(String) : []))
      .catch(() => setItens([]));
  }, []);

  async function guardar(lista) {
    setSalvando(true);
    setErro("");
    setOk("");
    try {
      await setDoc(docChecklist(), { itens: lista, atualizadoEm: new Date().toISOString() }, { merge: true });
      setItens(lista);
      setOk("Checklist salvo.");
    } catch {
      setErro("Não foi possível salvar. Confira a internet.");
    } finally {
      setSalvando(false);
    }
  }

  if (itens === null) return null;

  return (
    <div className="config-card ck-config">
      <div className="config-icon">✅</div>
      <div>
        <h2>Checklist de fim de turno</h2>
        <p>A pessoa que fecha o caixa marca estes itens antes de confirmar. Se deixar algum sem marcar, precisa escrever o motivo.</p>
        {itens.length === 0 && (
          <button type="button" className="ins-btn" onClick={() => guardar(SUGERIDOS)} disabled={salvando}>
            Começar com uma lista pronta
          </button>
        )}
        <ul className="ck-lista">
          {itens.map((t, i) => (
            <li key={`${i}-${t}`}>
              <input
                value={t}
                maxLength={80}
                aria-label={`Item ${i + 1}`}
                onChange={(e) => setItens(itens.map((x, k) => (k === i ? e.target.value : x)))}
                onBlur={() => guardar(itens.map((x) => x.trim()).filter(Boolean))}
              />
              <button type="button" className="ins-btn" onClick={() => guardar(itens.filter((_, k) => k !== i))} disabled={salvando} aria-label={`Tirar ${t}`}>
                Tirar
              </button>
            </li>
          ))}
        </ul>
        <div className="ck-novo">
          <input
            placeholder="Novo item do checklist"
            maxLength={80}
            value={novo}
            onChange={(e) => setNovo(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (novo.trim()) { guardar([...itens, novo.trim()]); setNovo(""); }
              }
            }}
          />
          <button
            type="button"
            className="ins-btn"
            disabled={salvando || !novo.trim()}
            onClick={() => { guardar([...itens, novo.trim()]); setNovo(""); }}
          >
            Acrescentar
          </button>
        </div>
        {erro && <p className="fin-erro">{erro}</p>}
        {ok && <p className="ck-ok">{ok}</p>}
      </div>
    </div>
  );
}
