// Configurações → Tela de Cozinha: abrir a tela, e trancar ESTE aparelho nela.
//
// A chave vale só no aparelho em que foi ligada: o tablet da parede da cozinha fica trancado, o
// celular do garçom continua com o sistema inteiro.
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ligarModoCozinha } from "../utils/modoCozinha";
import { useSenhaDona } from "../utils/senhaDona";

export default function ModoCozinhaConfig() {
  const navegar = useNavigate();
  const cfg = useSenhaDona();
  const temSenha = !!cfg?.dona;
  const [confirmando, setConfirmando] = useState(false);

  return (
    <div className="config-card">
      <div className="config-icon">👩‍🍳</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <h2>Tela de Cozinha</h2>
        <p>Para quem não tem impressora na cozinha: o pedido aparece num tablet lá dentro e a cozinha toca em "Pronto".</p>
        <p>
          <Link to="/cozinha">Abrir a Tela de Cozinha</Link>
        </p>

        {confirmando ? (
          <div className="config-aviso">
            <p>
              <strong>Trancar este aparelho na Tela de Cozinha?</strong>
            </p>
            <p>Ele vai abrir direto nela e não sai mais: nada de mesas, cardápio ou dinheiro.</p>
            <p>
              {temSenha
                ? "Para destrancar, vai pedir a senha da dona."
                : "Esta loja ainda não tem senha da dona. Sem ela, qualquer um destranca no botão da tela. Crie a senha aqui em Configurações antes, se quiser que fique de verdade só da cozinha."}
            </p>
            <div className="config-bts">
              <button
                type="button"
                className="config-btn"
                onClick={() => {
                  ligarModoCozinha(true);
                  navegar("/cozinha");
                }}
              >
                Trancar neste aparelho
              </button>
              <button type="button" className="config-btn" onClick={() => setConfirmando(false)}>
                Agora não
              </button>
            </div>
          </div>
        ) : (
          <button type="button" className="config-btn" onClick={() => setConfirmando(true)}>
            Este aparelho é só da cozinha
          </button>
        )}
      </div>
    </div>
  );
}
