// "O que aconteceu na loja no dia" para o relatório do fechamento: o registro (o mesmo de "O que foi mexido")
// sem a rotina de venda (abrir mesa, acrescentar, finalizar…), que já aparece nas mesas do relatório.
import { collection, getDocs, query, where } from "../firestore";
import { carregarNomeDe } from "./quem";

const ROTINA = /^(Abriu a mesa|Acrescentou pedido|Acrescentou na comanda|Venda baixou o estoque|Encerrou a mesa|Finalizou pedido|Pedido pelo QR da mesa|Pedido pelo card[aá]pio digital|Cliente acrescentou|Chamou o gar[cç]om|Pediu a conta|Recebeu parte da conta|Baixa do estoque|Mudou o status|Encerrou o dia|Novo pedido|Pedido de viagem)$/i;

export const isoDoDia = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** banco: o db do sistema (ou o do Painel do Dono); caminho: ["mesasLojas", id] ou [] (loja única); dia: "aaaa-mm-dd". */
export async function aconteceuNoDia(banco, caminho, dia, loja = "") {
  try {
    const [s, nomeDe] = await Promise.all([getDocs(query(collection(banco, ...caminho, "registro"), where("dia", "==", dia))), carregarNomeDe(banco, caminho)]);
    return s.docs
      .map((d) => d.data())
      .filter((r) => r.acao && !ROTINA.test(String(r.acao).trim()))
      .map((r) => ({
        em: r.em || "",
        hora: r.em ? new Date(r.em).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "",
        acao: String(r.acao),
        texto: String(r.texto || ""),
        mesa: r.mesa ? String(r.mesa) : "",
        valor: Number(r.valor || 0),
        motivo: String(r.motivo || ""),
        por: r.por ? nomeDe(r.por) : "",
        loja,
      }));
  } catch {
    return [];
  }
}
