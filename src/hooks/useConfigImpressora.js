import { L, MULTI } from "../loja";
import { useEffect, useState } from "react";
import { doc, onSnapshot, setDoc } from "../firestore";
import { db } from "../firebase";

export const CONFIG_IMPRESSORA_PADRAO = {
  habilitada: true,
  autoImprimirPedido: false,
  // Já respondeu "Imprimir na cozinha?" uma vez (pelo modal ou mexendo na chave das Configurações):
  // a partir daí o sistema não pergunta mais e obedece a chave, ligada ou desligada.
  impressaoRespondida: false,
  autoImprimirComprovante: false,
  larguraPapel: "58mm",
  // Nas lojas do site da IFTech o nome vem da contratação (gravado em configuracoes/impressora).
  nomeEstabelecimento: MULTI ? "" : "Espetinho do Nem",
  endereco: "",
  telefone: "",
  mensagemRodape: "Obrigado pela preferência!",
  // Aviso em destaque nas contas do salão (não sai na comanda da cozinha). Em branco = não sai.
  avisoConta: "PAGAMENTO: DIRIJA-SE AO CAIXA",
};

/**
 * Guarda a resposta de "Imprimir na cozinha?" na loja, para perguntar uma vez só.
 * Depois que o garçom responde que sim, toda comanda (mesa, viagem, entrega) já sai
 * sozinha na impressora da cozinha. Dá para desfazer em Configurações → Impressora,
 * na chave "Imprimir comanda automaticamente".
 */
export async function lembrarAutoImprimirPedido(valor) {
  try {
    await setDoc(
      doc(db, ...L(), "configuracoes", "impressora"),
      { autoImprimirPedido: Boolean(valor), impressaoRespondida: true },
      { merge: true }
    );
    return true;
  } catch (erro) {
    // Sem internet a impressão desta vez continua valendo; só a lembrança não foi gravada.
    console.error("Não deu para guardar a escolha de impressão da comanda:", erro);
    return false;
  }
}

export function useConfigImpressora() {
  const [config, setConfig] = useState(CONFIG_IMPRESSORA_PADRAO);

  useEffect(() => {
    const cancelar = onSnapshot(doc(db, ...L(), "configuracoes", "impressora"), (snap) => {
      if (snap.exists()) {
        setConfig({ ...CONFIG_IMPRESSORA_PADRAO, ...snap.data() });
      } else {
        setConfig(CONFIG_IMPRESSORA_PADRAO);
      }
    });

    return () => cancelar();
  }, []);

  return config;
}
