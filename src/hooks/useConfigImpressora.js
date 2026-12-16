import { L, MULTI } from "../loja";
import { useEffect, useState } from "react";
import { doc, onSnapshot } from "../firestore";
import { db } from "../firebase";

export const CONFIG_IMPRESSORA_PADRAO = {
  habilitada: true,
  autoImprimirPedido: false,
  // Já respondeu "Imprimir na cozinha?" uma vez (lojas antigas; hoje quem manda é modoComanda).
  impressaoRespondida: false,
  // O que fazer com a comanda da cozinha ao salvar um pedido:
  //   "perguntar" — mostra "Imprimir na cozinha?" e espera a confirmação (padrão de sempre);
  //   "sozinho"   — imprime na hora, sem perguntar;
  //   "nao"       — não imprime e não pergunta (quem quiser usa o botão da tela).
  modoComanda: "perguntar",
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
 * O modo da comanda da loja. Lojas que nunca mexeram nisto não têm o campo gravado: aí vale o que
 * a chave antiga dizia — ligada, imprimia sozinho; desligada, perguntava. Ninguém fica no escuro.
 */
export function modoDaComanda(config) {
  const m = config?.modoComanda;
  if (m === "sozinho" || m === "perguntar" || m === "nao") return m;
  return config?.autoImprimirPedido === true ? "sozinho" : "perguntar";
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
