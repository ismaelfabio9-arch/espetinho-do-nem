// Configurações → Meu nome: trocar o nome que vai nos pedidos lançados neste aparelho.
// O nome é perguntado uma vez, na primeira abertura; aqui é onde se corrige depois.
import { useEffect, useState } from "react";
import { salvarMeuNome, useMeuNome } from "../utils/quemSou";
import { contarMeuNome } from "../tenant";

export default function MeuNomeConfig() {
  const nome = useMeuNome();
  const [texto, setTexto] = useState(nome);
  const [salvo, setSalvo] = useState(false);
  useEffect(() => setTexto(nome), [nome]);
  return (
    <div className="config-card">
      <div className="config-icon">🙋</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <h2>Meu nome</h2>
        <p>Vai junto dos pedidos lançados neste aparelho, para a cozinha saber de quem é cada mesa.</p>
        <form
          style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}
          onSubmit={(e) => {
            e.preventDefault();
            salvarMeuNome(texto);
          contarMeuNome();
            contarMeuNome();
            setSalvo(true);
            setTimeout(() => setSalvo(false), 2500);
          }}
        >
          <input
            type="text"
            maxLength={20}
            autoComplete="off"
            placeholder="Seu nome"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            style={{ flex: "1 1 160px", minHeight: 44, padding: "0 12px", borderRadius: 10, border: "1px solid var(--border)", background: "var(--card-2)", color: "var(--text)", fontFamily: "inherit", fontSize: 16 }}
          />
          <button type="submit" className="config-btn" style={{ margin: 0 }} disabled={!texto.trim() || texto.trim() === nome}>
            Salvar
          </button>
        </form>
        {salvo && <p style={{ color: "#15803d", fontWeight: 700 }}>Salvo. Os próximos pedidos vão com este nome.</p>}
      </div>
    </div>
  );
}
