// Aviso que aparece por cima de qualquer tela: "✓ Salvo" quando deu certo, e o motivo quando não
// deu. Existe porque muita tela gravava no banco sem dizer nada à pessoa: quando falhava, o valor
// voltava sozinho e ninguém explicava por quê.
//
// Uso:
//   import { avisar, avisarErro } from "../../utils/aviso";
//   try { await setDoc(...); avisar("✓ Salvo"); } catch { avisarErro("Não foi possível salvar."); }

const ouvintes = new Set();
let proximo = 1;

/** Escuta os avisos. Devolve a função que para de escutar. */
export function ouvirAvisos(fn) {
  ouvintes.add(fn);
  return () => ouvintes.delete(fn);
}

/** Mostra um aviso. tipo: "ok" (padrão) ou "erro". */
export function avisar(texto, tipo = "ok") {
  const t = String(texto || "").trim();
  if (!t) return null;
  const aviso = { id: proximo++, texto: t.slice(0, 160), tipo: tipo === "erro" ? "erro" : "ok" };
  ouvintes.forEach((fn) => {
    try {
      fn(aviso);
    } catch {
      // um ouvinte quebrado não pode impedir os outros de receber
    }
  });
  return aviso;
}

/** O que dizer quando a gravação falhou. Mensagem curta, sem termo técnico. */
export const avisarErro = (texto = "Não foi possível salvar. Confira a internet e tente de novo.") => avisar(texto, "erro");

/**
 * Grava e avisa sozinho: faz o trabalho, diz "✓ Salvo" no fim e mostra o motivo se falhar.
 * Devolve true quando deu certo, para a tela decidir se fecha ou limpa o campo.
 */
export async function salvarAvisando(trabalho, { ok = "✓ Salvo", erro } = {}) {
  try {
    await trabalho();
    if (ok) avisar(ok);
    return true;
  } catch {
    avisarErro(erro);
    return false;
  }
}
