// Configurações → Taxas da maquininha: o dono põe a taxa do débito e do crédito à vista e escolhe
// se passa para o cliente. No fechamento da mesa o sistema já mostra o valor certo no cartão.
import { useEffect, useState } from "react";
import { salvarTaxas, useTaxas } from "../utils/taxas";

export default function TaxasMaquininha() {
  const taxas = useTaxas();
  const [form, setForm] = useState(null);
  const [aberto, setAberto] = useState(false);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    if (!aberto)
      setForm({
        debito: taxas.debito ? String(taxas.debito).replace(".", ",") : "",
        credito: taxas.credito ? String(taxas.credito).replace(".", ",") : "",
        passarDebito: taxas.passarDebito,
        passarCredito: taxas.passarCredito,
        passarPix: taxas.passarPix,
        passarParcelado: taxas.passarParcelado,
        parcelas: (taxas.parcelas || []).map((p) => ({ n: String(p.n), taxa: String(p.taxa).replace(".", ",") })),
      });
  }, [taxas, aberto]);
  const mudaParcela = (i, campo, v) => setForm((f) => ({ ...f, parcelas: f.parcelas.map((x, k) => (k === i ? { ...x, [campo]: v } : x)) }));
  const addParcela = () => setForm((f) => ({ ...f, parcelas: [...f.parcelas, { n: "", taxa: "" }].slice(0, 18) }));
  const tiraParcela = (i) => setForm((f) => ({ ...f, parcelas: f.parcelas.filter((_, k) => k !== i) }));
  if (!form) return null;
  const resumo =
    taxas.debito || taxas.credito || taxas.passarPix
      ? [
          taxas.debito ? `Débito ${String(taxas.debito).replace(".", ",")}%${taxas.passarDebito ? " (cliente paga)" : ""}` : "",
          taxas.credito ? `Crédito ${String(taxas.credito).replace(".", ",")}%${taxas.passarCredito ? " (cliente paga)" : ""}` : "",
          taxas.passarPix ? "Pix QR 0,85% (cliente paga)" : "",
          taxas.parcelas && taxas.parcelas.length ? `Parcelado ${taxas.parcelas.length}x${taxas.passarParcelado ? " (cliente paga)" : ""}` : "",
        ]
          .filter(Boolean)
          .join(" · ")
      : "Nenhuma taxa cadastrada.";
  async function salvar() {
    try {
      await salvarTaxas(form);
      setMsg("Taxas salvas!");
      setAberto(false);
    } catch {
      setMsg("Não foi possível salvar. Confira a internet.");
    }
    setTimeout(() => setMsg(""), 2500);
  }
  return (
    <div className="config-card taxas-card">
      <div className="config-icon">💳</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <h2>Taxas da maquininha</h2>
        <p>{resumo}</p>
        {!aberto ? (
          <button type="button" className="taxas-editar" onClick={() => setAberto(true)}>
            Configurar taxas
          </button>
        ) : (
          <div className="taxas-form">
            {[
              ["debito", "passarDebito", "Débito"],
              ["credito", "passarCredito", "Crédito à vista"],
            ].map(([campo, passar, rotulo]) => (
              <div key={campo} className="taxas-linha">
                <label>
                  {rotulo} (%)
                  <input inputMode="decimal" placeholder="Ex.: 1,99" value={form[campo]} onChange={(e) => setForm({ ...form, [campo]: e.target.value })} />
                </label>
                <label className="taxas-passar">
                  <input type="checkbox" checked={form[passar]} onChange={(e) => setForm({ ...form, [passar]: e.target.checked })} />
                  Passar para o cliente
                </label>
              </div>
            ))}
            <p className="taxas-ajuda">
              Marcado: no fechamento da mesa o total no cartão já sobe o necessário para você receber o valor da conta inteiro. Desmarcado: a loja paga a taxa. O cliente vê o aviso no cardápio do QR Code e a taxa separada no comprovante.
            </p>
            <div className="taxas-linha">
              <div className="taxas-pix-fixa">
                Pix no QR Code: <b>0,85%</b> (taxa fixa da paggpix)
              </div>
              <label className="taxas-passar">
                <input type="checkbox" checked={form.passarPix} onChange={(e) => setForm({ ...form, passarPix: e.target.checked })} />
                Passar para o cliente
              </label>
            </div>
            <p className="taxas-ajuda">
              Vale só para o <b>Pix pelo QR Code</b> (paggpix). A taxa é fixa em 0,85%. Marcado: quando o cliente paga a conta lendo o QR Code, o valor sobe o necessário para você receber a conta inteira — a taxa fica por conta de quem paga. Desmarcado: a loja paga a taxa do Pix.
            </p>

            <div className="taxas-divisor">Crédito parcelado</div>
            <label className="taxas-passar">
              <input type="checkbox" checked={form.passarParcelado} onChange={(e) => setForm({ ...form, passarParcelado: e.target.checked })} />
              Passar a taxa das parcelas para o cliente
            </label>
            {form.parcelas.map((p, i) => (
              <div className="taxas-linha" key={i} style={{ alignItems: "flex-end", gap: 8 }}>
                <label style={{ flex: 1 }}>
                  Em quantas vezes
                  <input inputMode="numeric" placeholder="Ex.: 2" value={p.n} onChange={(e) => mudaParcela(i, "n", e.target.value.replace(/\D/g, ""))} />
                </label>
                <label style={{ flex: 1 }}>
                  Taxa (%)
                  <input inputMode="decimal" placeholder="Ex.: 5,50" value={p.taxa} onChange={(e) => mudaParcela(i, "taxa", e.target.value)} />
                </label>
                <button type="button" onClick={() => tiraParcela(i)} aria-label="Tirar parcela" style={{ padding: "0 12px" }}>✕</button>
              </div>
            ))}
            {form.parcelas.length < 18 && (
              <button type="button" className="taxas-editar" onClick={addParcela}>+ Adicionar parcela</button>
            )}
            <p className="taxas-ajuda">
              Cadastre a taxa de cada parcela da maquininha (2x, 3x…). Ao fechar a conta no crédito, o garçom escolhe em quantas vezes e, se estiver marcado acima, o total já sobe o necessário para você receber o valor cheio. À vista usa a taxa do crédito lá de cima.
            </p>

            <div className="taxas-botoes">
              <button type="button" onClick={() => setAberto(false)}>Cancelar</button>
              <button type="button" className="btn-verde" onClick={salvar}>Salvar</button>
            </div>
          </div>
        )}
        {msg && <strong className="taxas-msg">{msg}</strong>}
      </div>
    </div>
  );
}
