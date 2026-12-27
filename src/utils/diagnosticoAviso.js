// Por que o aviso da cozinha não tocou, em português, a partir da contagem do servidor.
// Existe porque o envio falha de quatro jeitos diferentes e todos eram calados: de fora,
// "não tocou" parecia sempre a mesma coisa.

/** O que o servidor disse, quando disse: ajuda a achar a causa sem adivinhar. */
/**
 * O que dizer sobre a chave privada do servidor, a partir do formato dela — nunca do valor.
 * A chave de uma curva P-256 tem 32 bytes, que em base64url dão 43 letras.
 */
export function sobreAChave(k) {
  if (!k) return "A chave dos avisos do servidor parece estar errada.";
  if (k.temEspaco) return "A chave dos avisos do servidor foi colada com espaço ou quebra de linha. Cadastre de novo, sem sobras.";
  if (k.temIgual) return "A chave dos avisos do servidor foi colada com \"=\" no fim. Tire os \"=\" e cadastre de novo.";
  if (!k.base64url) return "A chave dos avisos do servidor está em outro formato (tem caractere que não é de base64url). Precisa ser só a parte privada, em base64url.";
  if (k.bytes !== 32) return `A chave dos avisos do servidor tem ${k.bytes} byte(s), e precisa ter 32. Foi cadastrada a chave errada ou em outro formato.`;
  return "A chave dos avisos do servidor tem o formato certo, mas não é o par da chave pública do sistema. Precisa gerar um par novo e cadastrar os dois.";
}

const motivos = (c) => (c.motivos?.length ? ` (${c.motivos.join(" | ")})` : "");

export function diagnosticoAviso(conta) {
  const c = conta || {};
  if (c.semChave) return { ok: false, texto: "O servidor está sem a chave dos avisos. Precisa cadastrar VAPID_PRIVATE_KEY no Cloudflare — sem ela nada toca." };
  if (!c.inscritos) return { ok: false, texto: "Nenhum aparelho desta loja ligou os avisos. Marque \"Avisar no celular mesmo com o app fechado\" no aparelho da cozinha." };
  if (!c.cozinha && c.foraDaPraca > 0) return { ok: false, texto: `Nenhum aparelho da cozinha prepara esse tipo de pedido: ${c.foraDaPraca} aparelho(s) estão com essa categoria desligada na tela deles.` };
  if (!c.cozinha) return { ok: false, texto: `Tem ${c.inscritos} aparelho(s) com avisos ligados, mas nenhum marcado como o da cozinha. Marque "Este é o aparelho da cozinha" lá.` };
  if (c.enviados > 0) {
    const sobra = Number(c.recusados || 0) + Number(c.erros || 0);
    return { ok: true, texto: `Mandei para ${c.enviados} aparelho(s) da cozinha${sobra ? `, e ${sobra} não aceitou` : ""}. Se não tocou lá, o aviso está bloqueado no próprio aparelho: veja as notificações do navegador e a economia de bateria.` };
  }
  if (c.foraDaLista > 0) return { ok: false, texto: "O aparelho da cozinha usa um serviço de avisos que o sistema não aceita. Ligue de novo os avisos nele, pelo Chrome." };
  if (c.recusados > 0) return { ok: false, texto: `O serviço de avisos recusou ${c.recusados} envio(s). Desligue e ligue os avisos no aparelho da cozinha para renovar a inscrição.${motivos(c)}` };
  if (c.preparo > 0) return { ok: false, texto: `Não deu para preparar o aviso para ${c.preparo} aparelho(s). ${sobreAChave(c.chave)}${motivos(c)}` };
  if (c.erros > 0) return { ok: false, texto: `${c.erros} envio(s) deram erro de rede. Tente de novo.${motivos(c)}` };
  return { ok: false, texto: "Não deu para mandar o aviso e o servidor não disse por quê." };
}
