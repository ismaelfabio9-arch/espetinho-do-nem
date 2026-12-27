// Por que não deu para marcar o prato como pronto, em palavras que a cozinha entende.
// Existe porque o Firestore some com o cartão na hora (cache local) e devolve o prato à fila
// quando o servidor recusa: sem explicação, parece que a tela "bugou sozinha".

export function textoDoErroPronto(erro, titulo) {
  const codigo = String(erro?.code || "");
  const oQue = titulo ? `"${titulo}"` : "o pedido";
  if (codigo === "permission-denied") {
    return `Não deu para marcar ${oQue} como pronto: o servidor recusou. Este aparelho pode ter saído da equipe da loja — entre de novo com a conta da loja.`;
  }
  if (codigo === "unavailable" || codigo === "deadline-exceeded" || codigo === "demorou") {
    return `Sem resposta do servidor ao marcar ${oQue}. Confira a internet: enquanto não voltar, o prato continua na fila.`;
  }
  if (codigo === "not-found") {
    return `${oQue} já não existe mais (alguém encerrou a mesa). Ele vai sumir da fila sozinho.`;
  }
  if (codigo === "unauthenticated") {
    return `A conta deste aparelho saiu do ar. Entre de novo para marcar ${oQue} como pronto.`;
  }
  return `Não deu para marcar ${oQue} como pronto${codigo ? ` (${codigo})` : ""}. O prato continua na fila.`;
}

/** Espera a gravação, mas não para sempre: sem internet o Firestore nunca responde. */
export function comPrazo(promessa, ms = 8000) {
  return Promise.race([
    promessa,
    new Promise((_, falhar) => setTimeout(() => falhar(Object.assign(new Error("demorou"), { code: "demorou" })), ms)),
  ]);
}
