// Configurações → Motoboy: o WhatsApp do seu entregador (ou de um grupo de entregadores), para o
// botão "Chamar motoboy" nos pedidos de entrega mandar o endereço e os dados prontos.
import { useEffect, useState } from "react";
import { mostrarFone, numeroWhats, salvarMotoboy, useMotoboy } from "../utils/contato";

export default function MotoboyConfig() {
  const numero = useMotoboy();
  const [valor, setValor] = useState("");
  const [msg, setMsg] = useState("");
  useEffect(() => setValor(numero ? mostrarFone(numero) : ""), [numero]);
  async function salvar() {
    if (valor.trim() && !numeroWhats(valor)) return setMsg("Informe o número com DDD.");
    try {
      await salvarMotoboy(valor);
      setMsg(valor.trim() ? "Motoboy salvo!" : "Motoboy removido.");
    } catch {
      setMsg("Não foi possível salvar. Confira a internet.");
    }
    setTimeout(() => setMsg(""), 2500);
  }
  return (
    <div className="config-card taxas-card">
      <div className="config-icon">🛵</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <h2>Motoboy</h2>
        <p>WhatsApp do seu entregador (ou de um grupo de entregadores). Nos pedidos de entrega, o botão "Chamar motoboy" manda o endereço e os dados do pedido prontos para esse número.</p>
        <div className="whats-loja-linha">
          <input aria-label="WhatsApp do motoboy" inputMode="tel" placeholder="(81) 9 9999-9999" maxLength={20} value={valor} onChange={(e) => setValor(e.target.value)} />
          <button type="button" className="btn-verde" onClick={salvar}>Salvar</button>
        </div>
        {msg && <strong>{msg}</strong>}
      </div>
    </div>
  );
}
