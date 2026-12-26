// Configurações → Tela de Cozinha: abrir a tela, e trancar ESTE aparelho nela.
//
// A chave vale só no aparelho em que foi ligada: o tablet da parede da cozinha fica trancado, o
// celular do garçom continua com o sistema inteiro.
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ligarModoCozinha } from "../utils/modoCozinha";
import { useSenhaDona } from "../utils/senhaDona";
import { collection, doc, onSnapshot, setDoc } from "../firestore";
import { db } from "../firebase";
import { L } from "../loja";
import { ehCategoriaDeBebida } from "../utils/montagem";
import CategoriasCozinha from "./CategoriasCozinha";
import "../styles/Garcom/Cozinha.css";

export default function ModoCozinhaConfig() {
  const navegar = useNavigate();
  const cfg = useSenhaDona();
  const temSenha = !!cfg?.dona;
  const [confirmando, setConfirmando] = useState(false);
  // "O que a cozinha faz" também aqui: no tablet da cozinha a conta é de equipe e o banco recusa
  // a gravação. Aqui quem está entrada é a dona, então salva de verdade.
  const [categorias, setCategorias] = useState([]);
  const [escolhidas, setEscolhidas] = useState(null);
  useEffect(() => {
    const sairProdutos = onSnapshot(
      collection(db, ...L(), "produtos"),
      (s2) => setCategorias([...new Set(s2.docs.map((d) => String(d.data()?.categoria || "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b))),
      () => {}
    );
    const sairCfg = onSnapshot(
      doc(db, ...L(), "configuracoes", "cozinha"),
      (s2) => setEscolhidas(Array.isArray(s2.data()?.categorias) ? s2.data().categorias : null),
      () => setEscolhidas(null)
    );
    return () => {
      sairProdutos();
      sairCfg();
    };
  }, []);
  const vaiParaCozinha = (c) => (escolhidas ? escolhidas.includes(c) : !ehCategoriaDeBebida(c));
  async function salvarCategorias(lista) {
    const antes = escolhidas;
    setEscolhidas(lista);
    try {
      await setDoc(doc(db, ...L(), "configuracoes", "cozinha"), { categorias: lista, em: new Date().toISOString() }, { merge: true });
    } catch (e) {
      setEscolhidas(antes);
      throw e;
    }
  }

  return (
    <div className="config-card">
      <div className="config-icon">👩‍🍳</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <h2>Tela de Cozinha</h2>
        <p>Para quem não tem impressora na cozinha: o pedido aparece num tablet lá dentro e a cozinha toca em "Pronto".</p>
        <p>
          <Link to="/cozinha">Abrir a Tela de Cozinha</Link>
        </p>

        <h3 style={{ margin: "14px 0 2px", fontSize: 16 }}>O que a cozinha faz</h3>
        <p>Marque as categorias que aparecem na tela da cozinha. Bebida costuma ficar de fora.</p>
        <CategoriasCozinha categorias={categorias} escolhidas={escolhidas} vaiParaCozinha={vaiParaCozinha} aoSalvar={salvarCategorias} />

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
