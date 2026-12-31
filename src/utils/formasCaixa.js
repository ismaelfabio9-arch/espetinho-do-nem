// Formas de pagamento na correção do dia.
//
// Uma das formas recebe a diferença sozinha, para a soma sempre bater com o total vendido. O
// problema é que ela virava texto fixo: quem errou o Pix não tinha como corrigir o Pix, só
// mexendo nas outras três até sobrar o valor certo. Agora todas são campos, e quando a dona
// digita na forma que recebia a diferença a tela passa a dizer o que falta ou o que passou.

const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100 || 0;

/** O que falta para as formas somarem o total vendido. Positivo falta, negativo passou. */
export const diferencaDasFormas = (total, valores) =>
  r2(r2(total) - (valores || []).reduce((s, v) => s + (Number(v) || 0), 0));

/** A frase embaixo das formas. "" quando bate certinho. */
export function textoDiferenca(dif, forma = "") {
  const d = r2(dif);
  if (d === 0) return "";
  const quanto = `R$ ${Math.abs(d).toFixed(2).replace(".", ",")}`;
  const onde = forma ? ` Toque em ${forma} para a diferença voltar a cair lá sozinha.` : "";
  return d > 0
    ? `Falta ${quanto} para bater com o total vendido.${onde}`
    : `As formas passam ${quanto} do total vendido.${onde}`;
}

/**
 * Trocar qual forma recebe a diferença.
 *
 * A que deixa de receber precisa ficar com o valor que estava aparecendo nela. Sem isso ela
 * voltava para o que estivesse escrito no campo, quase sempre vazio, e o dinheiro daquela forma
 * sumia do dia sem ninguém ver.
 */
export function trocarAjuste(formas, antigo, novo, valorDoAntigo) {
  return (formas || []).map((f) =>
    f.nome === antigo && antigo !== novo ? { ...f, vendidoEdit: String(r2(valorDoAntigo)).replace(".", ",") } : f
  );
}
