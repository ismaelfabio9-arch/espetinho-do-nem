import { useEffect, useState } from "react";
import { collection, getDocs, orderBy, query, limit, updateDoc, doc } from "../firestore";
import { db } from "../firebase";
import { L } from "../loja";
import { gerarResumoDiaHTML, imprimir } from "../utils/print";
import { useConfigImpressora } from "../hooks/useConfigImpressora";

// Corrigir o último fechamento do dia: edita quantidades e valores dos produtos e reimprime.
export default function CorrigirFechamento({ onFechar }) {
  const [reg, setReg] = useState(null);
  const [produtos, setProdutos] = useState([]);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const { configImpressora } = useConfigImpressora();

  useEffect(() => {
    getDocs(query(collection(db, ...L(), "historicoDias"), orderBy("criadoEm", "desc"), limit(1)))
      .then((snap) => {
        if (snap.empty) { setErro("Nenhum fechamento encontrado."); return; }
        const d = snap.docs[0];
        const data = d.data();
        setReg({ id: d.id, ...data });
        // produtos do relatório (nome, qtd, total)
        const lista = (data.produtos || [])
          .filter((p) => p.qtd > 0)
          .sort((a, b) => b.total - a.total);
        setProdutos(lista.map((p) => ({ ...p, qtdEdit: String(p.qtd), totalEdit: String(p.total) })));
      })
      .catch(() => setErro("Erro ao carregar o fechamento."));
  }, []);

  function atualizar(idx, campo, valor) {
    setProdutos((prev) => prev.map((p, i) => i === idx ? { ...p, [campo]: valor } : p));
  }

  // total recalculado a partir das edições
  const totalCorrigido = produtos.reduce((s, p) => {
    const v = parseFloat(String(p.totalEdit).replace(",", ".")) || 0;
    return s + v;
  }, 0);

  async function salvarEReimprimir() {
    setSalvando(true);
    try {
      const produtosCorrigidos = produtos.map((p) => ({
        nome: p.nome,
        qtd: parseInt(p.qtdEdit, 10) || 0,
        total: parseFloat(String(p.totalEdit).replace(",", ".")) || 0,
      })).filter((p) => p.qtd > 0);

      const totalVendido = Math.round(totalCorrigido * 100) / 100;

      // Atualiza o historicoDias
      await updateDoc(doc(db, ...L(), "historicoDias", reg.id), {
        produtos: produtosCorrigidos,
        totalVendido,
        corrigidoEm: new Date().toISOString(),
      });

      // Monta o objeto de relatório para impressão
      const pedidos = reg.totalPedidos || 0;
      const r = {
        titulo: "FECHAMENTO DE CAIXA (CORRIGIDO)",
        data: reg.data || "",
        de: reg.de || "",
        ate: reg.ate || "",
        total: totalVendido,
        pedidos,
        itens: reg.totalItens || 0,
        mesas: reg.mesas ?? 0,
        balcao: reg.balcao ?? 0,
        ticket: pedidos ? Math.round((totalVendido / pedidos) * 100) / 100 : 0,
        produtos: produtosCorrigidos.sort((a, b) => b.total - a.total),
        formas: reg.formas || [],
        gaveta: reg.gaveta || null,
        donaTirou: reg.donaTirou || 0,
        ficaNoCaixa: reg.ficaNoCaixa ?? null,
        paraCaixaLoja: reg.paraCaixaLoja || 0,
        saidas: reg.saidas || [],
        saidasTotal: reg.saidasTotal || 0,
        acabou: reg.acabou || [],
        mexido: reg.mexido || null,
        fechadoPor: reg.fechadoPor || "",
      };

      await imprimir(gerarResumoDiaHTML(r, configImpressora), configImpressora?.larguraPapel || "58mm", { destino: "salao" });
      onFechar();
    } catch (e) {
      setErro("Erro ao salvar: " + e.message);
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="fd-fundo" role="dialog" aria-modal="true" aria-label="Corrigir fechamento">
      <div className="fd" style={{ maxHeight: "90vh", overflowY: "auto" }}>
        <div className="fd-cab">
          <h1>Corrigir fechamento</h1>
          {reg && <p style={{ color: "var(--muted)", fontSize: 13, marginTop: 4 }}>Último fechamento: {reg.data}</p>}
        </div>

        {erro && <p style={{ color: "var(--red)", padding: "12px 20px", fontSize: 14 }}>{erro}</p>}

        {!reg && !erro && (
          <p style={{ color: "var(--muted)", padding: "20px", textAlign: "center" }}>Carregando…</p>
        )}

        {reg && (
          <>
            <p style={{ padding: "0 20px 12px", fontSize: 13, color: "var(--muted)" }}>
              Edite a quantidade e o valor de cada produto. O total é recalculado automaticamente.
            </p>

            <div style={{ padding: "0 20px" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                <thead>
                  <tr style={{ color: "var(--muted)", borderBottom: "1px solid var(--border)" }}>
                    <th style={{ textAlign: "left", paddingBottom: 6, fontWeight: 600 }}>Produto</th>
                    <th style={{ textAlign: "center", paddingBottom: 6, fontWeight: 600, width: 60 }}>Qtd</th>
                    <th style={{ textAlign: "right", paddingBottom: 6, fontWeight: 600, width: 90 }}>Total (R$)</th>
                  </tr>
                </thead>
                <tbody>
                  {produtos.map((p, i) => (
                    <tr key={p.nome} style={{ borderBottom: "1px solid var(--border)" }}>
                      <td style={{ padding: "8px 0", paddingRight: 8 }}>{p.nome}</td>
                      <td style={{ padding: "8px 0", textAlign: "center" }}>
                        <input
                          type="number"
                          min="0"
                          value={p.qtdEdit}
                          onChange={(e) => atualizar(i, "qtdEdit", e.target.value)}
                          style={{ width: 54, textAlign: "center", background: "var(--card2)", border: "1px solid var(--border)", color: "var(--text)", borderRadius: 6, padding: "4px 6px", fontSize: 13 }}
                        />
                      </td>
                      <td style={{ padding: "8px 0", textAlign: "right" }}>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={p.totalEdit}
                          onChange={(e) => atualizar(i, "totalEdit", e.target.value)}
                          style={{ width: 84, textAlign: "right", background: "var(--card2)", border: "1px solid var(--border)", color: "var(--text)", borderRadius: 6, padding: "4px 6px", fontSize: 13 }}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div style={{ display: "flex", justifyContent: "space-between", padding: "14px 0", fontWeight: 700, fontSize: 15, borderTop: "2px solid var(--border)", marginTop: 4 }}>
                <span>Total corrigido</span>
                <span style={{ color: "var(--green)" }}>
                  R$ {totalCorrigido.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>

              <p style={{ fontSize: 11, color: "var(--muted)", marginBottom: 16 }}>
                Original: R$ {Number(reg.totalVendido || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
            </div>

            <div className="fd-acoes" style={{ padding: "0 20px 20px", display: "flex", gap: 10, flexDirection: "column" }}>
              <button
                type="button"
                className="fd-com"
                onClick={salvarEReimprimir}
                disabled={salvando}
              >
                {salvando ? "Salvando…" : "✓ Salvar e reimprimir"}
              </button>
              <button type="button" className="fd-sem" onClick={onFechar}>
                Cancelar
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
