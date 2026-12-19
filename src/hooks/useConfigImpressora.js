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
  //   "perguntar" — mostra "Imprimir na cozinha?" e espera a confirmação;
  //   "sozinho"   — imprime na hora, sem perguntar;
  //   "nao"       — não imprime e não pergunta (quem quiser usa o botão da tela).
  // Este campo NÃO entra aqui com um padrão: o objeto é espalhado por cima do que está gravado na
  // loja, então um padrão tapa o campo em branco e mata a regra das lojas antigas lá embaixo — foi
  // o que fez toda loja que imprimia sozinha voltar a perguntar. Quem resolve o valor é modoDaComanda().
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
 * O modo da comanda da loja. Lojas que nunca mexeram nisto não têm o campo gravado: aí vale
 * exatamente o que elas já faziam pelas chaves antigas —
 *   chave ligada ................................. imprimia sozinho;
 *   chave desligada e nunca respondeu o aviso ..... perguntava;
 *   chave desligada e já respondeu o aviso ........ não imprimia nem perguntava.
 * Ninguém muda de comportamento sem alguém escolher na tela.
 */
export function modoDaComanda(config) {
  const m = config?.modoComanda;
  if (m === "sozinho" || m === "perguntar" || m === "nao") return m;
  if (config?.autoImprimirPedido === true) return "sozinho";
  return config?.impressaoRespondida === true ? "nao" : "perguntar";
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
