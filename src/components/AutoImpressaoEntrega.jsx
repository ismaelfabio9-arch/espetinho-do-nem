// Pedido de entrega/retirada que "abriu" agora (pagamento confirmado): imprime a comanda sozinho, uma
// vez só. Fica ligado em todas as telas da equipe (igual o AvisosSom), não só na tela de Pedidos — senão
// só imprimia se alguém estivesse exatamente naquela tela quando o pedido chegasse.
import { useEffect, useRef } from "react";
import { collection, onSnapshot, query, orderBy } from "../firestore";
import { db } from "../firebase";
import { L } from "../loja";
import { useConfigImpressora } from "../hooks/useConfigImpressora";
import { useRecurso } from "../recursos";
import { imprimirPedidoEntrega, jaImprimiu, marcarComoImpresso } from "../utils/print";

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
    autoImprimirRef.current = Boolean(configImpressora.habilitada && imprimirLigado && configImpressora.autoImprimirPedido);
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
        if (primeiraCarga || p.tipo !== "entrega" || p.status !== "aberto" || antes === "aberto") return;
        if (!autoImprimirRef.current) return;
        const chave = `auto-entrega-${p.id}`;
        if (jaImprimiu(chave)) return;
        marcarComoImpresso(chave);
        imprimirPedidoEntrega(p, configRef.current).catch(() => {});
      });
    });
    return cancelar;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return null;
}
