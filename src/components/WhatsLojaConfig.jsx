// Configurações → WhatsApp da loja: o número que aparece para o cliente no cardápio online e no QR da mesa.
import { useEffect, useState } from "react";
import { mostrarFone, numeroWhats, salvarAppWhats, salvarWhatsLoja, useAppWhats, useWhatsLoja } from "../utils/contato";

export default function WhatsLojaConfig() {
  const numero = useWhatsLoja();
  const app = useAppWhats();
  const [valor, setValor] = useState("");
  const [msg, setMsg] = useState("");
  useEffect(() => setValor(numero ? mostrarFone(numero) : ""), [numero]);
  async function salvar() {
    if (valor.trim() && !numeroWhats(valor)) return setMsg("Informe o número com DDD.");
    try {
      await salvarWhatsLoja(valor);
      setMsg(valor.trim() ? "WhatsApp salvo!" : "WhatsApp removido.");
    } catch {
      setMsg("Não foi possível salvar. Confira a internet.");
    }
    setTimeout(() => setMsg(""), 2500);
  }
  return (
    <div className="config-card taxas-card">
      <div className="config-icon">💬</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <h2>WhatsApp da loja</h2>
        <p>Aparece para o cliente no cardápio online e no QR Code da mesa, para ele falar com a loja.</p>
        <div className="whats-loja-linha">
          <input aria-label="WhatsApp da loja" inputMode="tel" placeholder="(81) 9 9999-9999" maxLength={20} value={valor} onChange={(e) => setValor(e.target.value)} />
          <button type="button" className="btn-verde" onClick={salvar}>Salvar</button>
        </div>
        {msg && <strong>{msg}</strong>}
        <p style={{ marginTop: 14 }}>
          <b>Qual WhatsApp abre para falar com o cliente?</b> Se o celular da loja tem o WhatsApp normal e o Business, escolha aqui. Vale para "WhatsApp do cliente", "Chamar motoboy" e o resumo do dia.
        </p>
        <div className="whats-app-opcoes" role="radiogroup" aria-label="Qual WhatsApp usar">
          {[["business", "WhatsApp Business"], ["normal", "WhatsApp normal"], ["", "O celular escolhe"]].map(([v, t]) => (
            <button
              type="button"
              key={v || "auto"}
              className={app === v ? "ativo" : ""}
              aria-pressed={app === v}
              onClick={() =>
                salvarAppWhats(v)
                  .then(() => setMsg(v ? `Pronto: vai abrir o ${t}.` : "Pronto: o celular escolhe."))
                  .catch(() => setMsg("Não foi possível salvar. Confira a internet."))
              }
            >
              {t}
            </button>
          ))}
        </div>
        <p className="taxas-ajuda">Funciona no Android. No iPhone abre o WhatsApp que estiver como padrão.</p>
      </div>
    </div>
  );
}
