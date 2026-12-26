// "O prato está pronto": o aviso que a cozinha manda quando toca em PRONTO na Tela de Cozinha.
//
// Vai só para o aparelho de quem lançou o pedido. Na loja cada um cuida das mesas que atendeu, então
// o garçom da Mesa 3 não quer apito da Mesa 10. O aviso traz a lista de aparelhos (paras); lista
// vazia quer dizer "não se sabe quem lançou" (pedido feito pelo cliente no QR, ou lançado antes
// desta versão) e aí toca para todo mundo — melhor um apito a mais do que o prato esfriando.
//
// Aparece como faixa em cima de qualquer tela da equipe, com som, e some sozinho em 1 minuto.
import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { collection, onSnapshot } from "../firestore";
import { db } from "../firebase";
import { L } from "../loja";
import { liberarSomNoPrimeiroToque, meuAparelho, sonsLigados, tocarSom } from "../utils/sons";
import "./AvisoPronto.css";

/** Aviso velho (o celular ficou sem internet e recebeu tudo de uma vez): não vale mais. */
const VALE_MS = 2 * 60 * 1000;
/** Some sozinho: o garçom já foi buscar o prato. */
const SOME_MS = 60 * 1000;

export default function AvisoPronto() {
  // Na Tela de Cozinha não: quem mandou o aviso foi ela mesma.
  const naCozinha = useLocation().pathname.startsWith("/cozinha");
  const [avisos, setAvisos] = useState([]);

  useEffect(() => {
    if (naCozinha) return undefined;
    liberarSomNoPrimeiroToque();
    const eu = meuAparelho();
    let primeira = true;
    return onSnapshot(
      collection(db, ...L(), "notificacoes"),
      (snap) => {
        // Ao abrir o sistema não toca o que já estava lá.
        if (primeira) {
          primeira = false;
          return;
        }
        snap.docChanges().forEach((ch) => {
          if (ch.type !== "added") return;
          const n = ch.doc.data();
          if (n.tipo !== "pronto") return;
          const quando = Date.parse(n.horario || "");
          if (quando && Date.now() - quando > VALE_MS) return;
          // Com destinatário: só o aparelho que lançou. Sem: todo mundo.
          if (n.paras?.length && !n.paras.includes(eu)) return;
          setAvisos((lista) => [...lista, { id: ch.doc.id, texto: String(n.mensagem || "O prato está pronto") }]);
          if (sonsLigados()) tocarSom("garcom");
        });
      },
      () => {}
    );
  }, [naCozinha]);

  useEffect(() => {
    if (!avisos.length) return undefined;
    const t = setTimeout(() => setAvisos((lista) => lista.slice(1)), SOME_MS);
    return () => clearTimeout(t);
  }, [avisos]);

  if (naCozinha || !avisos.length) return null;
  return (
    <div className="pronto-pilha" role="status" aria-live="polite">
      {avisos.map((a) => (
        <button key={a.id} type="button" className="pronto-faixa" onClick={() => setAvisos((lista) => lista.filter((x) => x.id !== a.id))}>
          <span className="pronto-titulo">PRATO PRONTO</span>
          <span className="pronto-texto">{a.texto}</span>
          <span className="pronto-ok">Toque para tirar</span>
        </button>
      ))}
    </div>
  );
}
