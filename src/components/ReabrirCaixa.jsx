import { useState } from "react";
import { collection, deleteDoc, doc, getDoc, getDocs, limit, orderBy, query, setDoc, where } from "../firestore";

/**
 * Reabrir o caixa (Painel do Dono). Encerrou o dia sem querer: desfaz o fechamento e devolve à loja
 * as vendas, as mesas fechadas e o estoque daquele dia.
 *
 * Os fechamentos de cada loja só são lidos quando o dono toca em "Ver fechamentos": a tela não
 * carrega nada sozinha, para não pesar no banco de quem nunca usa isso.
 */
const dinheiro = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export default function ReabrirCaixa({ db, lojas }) {
  const [aberta, setAberta] = useState("");
  const [fechamentos, setFechamentos] = useState({});
  const [carregando, setCarregando] = useState("");
  const [confirmar, setConfirmar] = useState(null);
  const [fazendo, setFazendo] = useState(false);
  const [aviso, setAviso] = useState("");
  const [erro, setErro] = useState("");

  const caminho = (lojaId) => ["mesasLojas", lojaId];

  async function verFechamentos(lojaId) {
    if (aberta === lojaId) { setAberta(""); return; }
    setAberta(lojaId);
    setErro("");
    if (fechamentos[lojaId]) return;
    setCarregando(lojaId);
    try {
      const snap = await getDocs(query(collection(db, ...caminho(lojaId), "historicoDias"), orderBy("criadoEm", "desc"), limit(5)));
      setFechamentos((f) => ({ ...f, [lojaId]: snap.docs.map((d) => ({ id: d.id, ...d.data() })) }));
    } catch {
      setErro("Não foi possível ler os fechamentos desta loja.");
    } finally {
      setCarregando("");
    }
  }

  async function reabrir(lojaId, reg) {
    setFazendo(true);
    setErro("");
    try {
      const base = caminho(lojaId);
      // As vendas vão guardadas dentro do próprio fechamento, com o identificador de cada uma:
      // voltam exatamente como estavam, sem duplicar.
      const atual = await getDoc(doc(db, ...base, "historicoDias", reg.id));
      if (!atual.exists()) throw new Error("sem-fechamento");
      const vendas = Array.isArray(atual.data().vendasDia) ? atual.data().vendasDia : [];
      for (const v of vendas) {
        const { id: idVenda, ...resto } = v;
        if (idVenda) await setDoc(doc(db, ...base, "vendasDia", String(idVenda)), resto);
      }
      // Mesas e estoque: só existem nos fechamentos feitos depois da atualização que passou a guardá-los.
      const guardados = await getDocs(query(collection(db, ...base, "fechamentoGuardado"), where("fechamentoId", "==", reg.id)));
      let mesas = 0;
      let temGuardado = false;
      for (const g of guardados.docs) {
        const d = g.data();
        temGuardado = true;
        if (d.tipo === "historicoMesas") {
          for (const m of d.itens || []) {
            const { id: idMesa, ...resto } = m;
            if (idMesa) { await setDoc(doc(db, ...base, "historicoMesas", String(idMesa)), resto); mesas++; }
          }
        }
        if (d.tipo === "estoque") {
          for (const e of d.itens || []) await setDoc(doc(db, ...base, "estoque", String(e.id)), { quantidade: e.quantidade ?? 0 }, { merge: true });
          for (const idProduto of d.acabados || []) await setDoc(doc(db, ...base, "produtos", String(idProduto)), { foraHoje: true }, { merge: true });
        }
      }
      // O fechamento sai do histórico e do relatório gerencial: o dia volta a ficar aberto.
      await deleteDoc(doc(db, ...base, "historicoDias", reg.id));
      const gerencial = await getDocs(query(collection(db, ...base, "relatorioGerencial"), where("data", "==", reg.data || "")));
      for (const r of gerencial.docs) if (r.data().horario === reg.horario) await deleteDoc(r.ref);
      for (const g of guardados.docs) await deleteDoc(g.ref);

      setFechamentos((f) => ({ ...f, [lojaId]: (f[lojaId] || []).filter((x) => x.id !== reg.id) }));
      setConfirmar(null);
      setAviso(
        `Caixa de ${reg.data || "hoje"} reaberto: ${vendas.length} ${vendas.length === 1 ? "venda voltou" : "vendas voltaram"}` +
          (temGuardado ? `, ${mesas} ${mesas === 1 ? "mesa voltou" : "mesas voltaram"} e o estoque foi restaurado.` : ". As mesas e o estoque deste fechamento não tinham cópia guardada.")
      );
    } catch {
      setErro("Não foi possível reabrir este caixa. Tente de novo; se insistir, me chame.");
    } finally {
      setFazendo(false);
    }
  }

  if (!lojas?.length) return null;

  return (
    <section className="dono-reabrir no-print" aria-label="Reabrir o caixa">
      <h2 className="dono-h2">Reabrir o caixa</h2>
      <p className="dono-reabrir-sub">Encerrou o dia sem querer? Reabra e tudo volta como estava: vendas, mesas fechadas e estoque.</p>
      {aviso && <p className="dono-reabrir-ok">{aviso}</p>}
      {erro && <p className="dono-erro">{erro}</p>}
      <div className="dono-reabrir-lista">
        {lojas.map((l) => (
          <div key={l.id}>
            <div className="dono-reabrir-item">
              <div className="dono-reabrir-txt">
                <b>{l.nome}</b>
                <span>{aberta === l.id ? "Últimos fechamentos" : "Ver os últimos fechamentos"}</span>
              </div>
              <button type="button" className="dono-btn secundario" onClick={() => verFechamentos(l.id)} disabled={carregando === l.id}>
                {carregando === l.id ? "Abrindo…" : aberta === l.id ? "Fechar" : "Ver fechamentos"}
              </button>
            </div>
            {aberta === l.id &&
              (fechamentos[l.id]?.length ? (
                fechamentos[l.id].map((reg) => (
                  <div key={reg.id} className="dono-reabrir-item dia">
                    <div className="dono-reabrir-txt">
                      <b>{reg.data || "Dia sem data"}</b>
                      <span>
                        Encerrado às {reg.horario || "—"} · {dinheiro(reg.totalVendido)} · {reg.totalPedidos || 0} {reg.totalPedidos === 1 ? "venda" : "vendas"}
                      </span>
                    </div>
                    <button type="button" className="dono-btn secundario" onClick={() => setConfirmar({ lojaId: l.id, loja: l.nome, reg })}>
                      Reabrir
                    </button>
                  </div>
                ))
              ) : (
                <p className="dono-reabrir-vazio">Nenhum fechamento guardado nesta loja.</p>
              ))}
          </div>
        ))}
      </div>

      {confirmar && (
        <div className="dono-reabrir-cx">
          <h3>Reabrir o caixa de {confirmar.reg.data || "hoje"}?</h3>
          <p>
            {confirmar.loja} · O fechamento das {confirmar.reg.horario || "—"} será desfeito e o dia volta a ficar aberto.
          </p>
          <div className="dono-reabrir-volta">
            <b>Volta para a loja:</b>
            <br />• {confirmar.reg.totalPedidos || 0} {confirmar.reg.totalPedidos === 1 ? "venda do dia" : "vendas do dia"}
            <br />• As mesas que foram fechadas
            <br />• O estoque como estava antes
          </div>
          <div className="dono-reabrir-aviso">
            O resumo impresso desse fechamento deixa de valer. Se já entregou para a dona, imprima de novo depois de fechar outra vez.
          </div>
          <div className="dono-reabrir-acoes">
            <button type="button" className="dono-btn secundario" onClick={() => setConfirmar(null)} disabled={fazendo}>
              Cancelar
            </button>
            <button type="button" className="dono-btn" onClick={() => reabrir(confirmar.lojaId, confirmar.reg)} disabled={fazendo}>
              {fazendo ? "Reabrindo…" : "Reabrir o caixa"}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
