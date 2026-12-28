// "Quem está usando este celular?" — perguntado UMA vez, na primeira abertura do aparelho.
//
// A partir daí todo pedido lançado aqui vai com esse nome, e a cozinha vê de quem é cada mesa.
// Não dá para fechar sem responder: um pedido sem nome é justamente o que a loja quer evitar.
// Para trocar depois: Configurações → Meu nome.
import { useState } from "react";
import { useLocation } from "react-router-dom";
import { salvarMeuNome, useMeuNome } from "../utils/quemSou";
import { useModoCozinha } from "../utils/modoCozinha";
import "./PerguntarNome.css";
import { contarMeuNome } from "../tenant";
import { useTenant } from "../tenant";
import { useAparelhos, chaveEmail } from "../utils/quem";
import { precisaPerguntarNome, lerRespondidoEm, marcarRespondido } from "../utils/pedidoDeNome";
import { db, auth } from "../firebase";
import { L } from "../loja";

export default function PerguntarNome() {
  const nome = useMeuNome();
  const trancado = useModoCozinha();
  const naCozinha = useLocation().pathname.startsWith("/cozinha");
  const [texto, setTexto] = useState("");
  const { status } = useTenant();
  // O dono pode pedir de novo o nome deste aparelho (Configurações → Equipe). Ele não escreve o
  // nome no lugar da pessoa: só pede, e a caixinha abre aqui.
  const aparelhos = useAparelhos(status === "ready" ? db : null, status === "ready" ? L() : []);
  const meu = aparelhos[chaveEmail(auth.currentUser?.email)] || {};

  // O tablet da cozinha não lança pedido: não faz sentido perguntar o nome lá.
  if (trancado || naCozinha) return null;
  if (!precisaPerguntarNome({ nome, pedirNome: meu.pedirNome, respondidoEm: lerRespondidoEm() })) return null;

  return (
    <div className="nome-fundo" role="dialog" aria-modal="true" aria-label="Quem está usando este aparelho">
      <form
        className="nome-caixa"
        onSubmit={(e) => {
          e.preventDefault();
          salvarMeuNome(texto);
          marcarRespondido();
          contarMeuNome();
        }}
      >
        <h2>Quem está usando este celular?</h2>
        <p>Só o primeiro nome já serve. Os pedidos que você lançar vão com ele, para a cozinha saber de quem é cada mesa.</p>
        <input
          className="nome-campo"
          type="text"
          autoFocus
          autoComplete="off"
          maxLength={20}
          placeholder="Seu nome"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
        />
        <button className="nome-ok" disabled={!texto.trim()}>
          Pronto
        </button>
        <p className="nome-rodape">Pergunto só desta vez. Para trocar depois: Configurações → Meu nome.</p>
      </form>
    </div>
  );
}
