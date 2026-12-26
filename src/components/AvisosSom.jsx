// Toca o som de cada aviso novo (pedido do cardápio digital, pedido pelo QR, acrescentou, alterou, conta,
// garçom) em qualquer tela da equipe — não só no Painel. Não toca o que já estava lá ao abrir o sistema,
// nem o pedido feito pela equipe (mesa, balcão, entrega): só o que o cliente faz.
import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { collection, onSnapshot } from "../firestore";
import { db } from "../firebase";
import { L } from "../loja";
import { liberarSomNoPrimeiroToque, meuAparelho, somDoAviso, tocarSom } from "../utils/sons";

export default function AvisosSom() {
  // A Tela de Cozinha toca o som dela mesma: aqui fica quieto para o aviso não sair duas vezes.
  const naCozinha = useLocation().pathname.startsWith("/cozinha");
  useEffect(() => {
    if (naCozinha) return;
    liberarSomNoPrimeiroToque();
    const eu = meuAparelho();
    let primeira = true;
    const sair = onSnapshot(
      collection(db, ...L(), "notificacoes"),
      (snap) => {
        if (primeira) {
          primeira = false;
          return;
        }
        snap.docChanges().forEach((ch) => {
          if (ch.type !== "added") return;
          const n = ch.doc.data();
          if (n.de && n.de === eu) return;
          // "Prato pronto" é do AvisoPronto, que toca só no aparelho de quem lançou o pedido.
          if (n.tipo === "pronto") return;
          // Aviso velho (o aparelho ficou sem internet e recebeu tudo de uma vez): não toca.
          const quando = Date.parse(n.horario || "");
          if (quando && Date.now() - quando > 2 * 60 * 1000) return;
          const som = somDoAviso(n);
          if (som) tocarSom(som);
        });
      },
      () => {}
    );
    return sair;
  }, [naCozinha]);
  return null;
}
