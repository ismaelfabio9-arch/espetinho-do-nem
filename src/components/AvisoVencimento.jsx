// Aviso de vencimento para o dono, no Painel: a mensalidade (quem paga por mês) 5 dias antes, e a licença
// (manutenção anual de quem comprou a licença) 30 dias antes. Em atraso, fica vermelho até pagar.
// O servidor da IFTech grava o vencimento na loja (campo "cobranca", ver worker/comercio.ts do site).
import { MULTI } from "../loja";
import { useSouDono, useTenant } from "../tenant";
import "../styles/AvisoVencimento.css";

const ANTES = { mensalidade: 5, licenca: 30 };
const NOME = { mensalidade: "A mensalidade do sistema", licenca: "A licença do sistema" };

function diasAte(iso) {
  const [a, m, d] = String(iso).split("-").map(Number);
  if (!a || !m || !d) return null;
  const hoje = new Date();
  return Math.round((Date.UTC(a, m - 1, d) - Date.UTC(hoje.getFullYear(), hoje.getMonth(), hoje.getDate())) / 86400000);
}
const dataBr = (iso) => String(iso).split("-").reverse().slice(0, 2).join("/");

export default function AvisoVencimento() {
  const t = useTenant();
  const souDono = useSouDono();
  const c = t.loja?.cobranca;
  if (!MULTI || !souDono || !c || !ANTES[c.tipo]) return null;
  const dias = diasAte(c.vence);
  if (dias === null) return null;
  const atraso = c.atrasada || dias < 0;
  if (!atraso && dias > ANTES[c.tipo]) return null;

  const quando = atraso
    ? `está em atraso (venceu em ${dataBr(c.vence)}). Pague para a loja não sair do ar.`
    : dias === 0
      ? "vence hoje."
      : dias === 1
        ? `vence amanhã (${dataBr(c.vence)}).`
        : `vence em ${dias} dias (${dataBr(c.vence)}).`;
  const extra = !atraso && c.tipo === "licenca" ? " A renovação mantém a hospedagem, as atualizações e o suporte." : "";
  return (
    <a className={`aviso-vence${atraso ? " atraso" : ""}`} href={c.fatura || "/conta"} {...(c.fatura ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
      <span>
        <strong>{NOME[c.tipo]}</strong> {quando}
        {extra}
      </span>
      <b>{c.fatura ? "Pagar" : "Ver fatura"}</b>
    </a>
  );
}
