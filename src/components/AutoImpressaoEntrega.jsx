// Pedido de entrega/retirada que "abriu" agora (pagamento confirmado), ou primeiro pedido feito pelo QR
// Code da mesa (sem passar pelo garçom): imprime a comanda sozinho, uma vez só. Fica ligado em todas as
// telas da equipe (igual o AvisosSom), não só na tela de Pedidos — senão só imprimia se alguém estivesse
// exatamente naquela tela quando o pedido chegasse.
// Não imprime de novo quando o garçom lança ou acrescenta na mesa pelo Comanda: essas mudanças não criam
// um pedido com origem "qrcode", e o garçom já viu e já imprimiu pela própria tela dele.
import { useEffect, useRef } from "react";
import { collection, onSnapshot, query, orderBy } from "../firestore";
import { db } from "../firebase";
import { L } from "../loja";
import { modoDaComanda, useConfigImpressora } from "../hooks/useConfigImpressora";
import { useRecurso } from "../recursos";
import { imprimirPedidoEntrega, imprimirPedidoMesaQr, jaImprimiu, marcarComoImpresso } from "../utils/print";

export default function AutoImpressaoEntrega() {
  const configImpressora = useConfigImpressora();
  const imprimirLigado = useRecurso("imprimir-cozinha");
  // Guarda o status visto de cada pedido para perceber só a mudança (ex.: Pix aprovado), não reimprimir
  // os pedidos que já estavam abertos quando o aparelho carregou.
  const statusVistoRef = useRef({});
  const primeiraCargaRef = useRef(true);
  const autoImprimirRef = useRef(false);
  const configRef = useRef(configImpressora);
  useEffect(() => {
    configRef.current = configImpressora;
    // Pedido do cardápio online: ninguém está na tela para confirmar, então só sai sozinho no
    // modo "sozinho". Em "perguntar" ou "nao" a comanda sai pelo botão, quando abrirem o pedido.
    autoImprimirRef.current = Boolean(configImpressora.habilitada && imprimirLigado && modoDaComanda(configImpressora) === "sozinho");
  }, [configImpressora, imprimirLigado]);

  useEffect(() => {
    const consulta = query(collection(db, ...L(), "pedidos"), orderBy("salvoEm", "desc"));
    const cancelar = onSnapshot(consulta, (snapshot) => {
      const primeiraCarga = primeiraCargaRef.current;
      primeiraCargaRef.current = false;
      snapshot.docs.forEach((documento) => {
        const p = { id: documento.id, ...documento.data() };
        const antes = statusVistoRef.current[p.id];
        statusVistoRef.current[p.id] = p.status;
        if (primeiraCarga || p.status !== "aberto" || antes === "aberto") return;
        if (!autoImprimirRef.current) return;
        if (p.tipo === "entrega") {
          const chave = `auto-entrega-${p.id}`;
          if (jaImprimiu(chave)) return;
          marcarComoImpresso(chave);
          imprimirPedidoEntrega(p, configRef.current).catch(() => {});
        } else if (p.tipo === "mesa" && p.origem === "qrcode") {
          const chave = `auto-mesa-qr-${p.id}`;
          if (jaImprimiu(chave)) return;
          marcarComoImpresso(chave);
          imprimirPedidoMesaQr(p, configRef.current).catch(() => {});
        }
      });
    });
    return cancelar;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return null;
}
