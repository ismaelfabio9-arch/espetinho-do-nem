import { ehConta } from "./quem";

// Quem atendeu uma mesa, olhando a venda.
//
// O relatório por funcionário responde "quais mesas a Carol atendeu". Na loja a pergunta chega ao
// contrário, com o cliente na frente do balcão: "quem atendeu a mesa 7?". É a mesma informação
// lida do outro lado, e sem ela a dona tinha que procurar pessoa por pessoa.

/** Nome de quem atendeu e de quem fechou. resolver: conta de celular -> nome, para venda antiga. */
export function quemAtendeu(venda, resolver = () => "") {
  const limpo = (v) => String(v || "").trim();
  const nomes = (lista) => (Array.isArray(lista) ? lista.map(limpo).filter(Boolean) : []);

  // Nomes digitados primeiro. Venda de antes do carimbo só tem a conta do celular: aí o resolver
  // devolve "aparelho 3", que é pouco, mas é melhor que linha vazia.
  const atendeu = nomes(venda?.atendentes).length
    ? nomes(venda.atendentes)
    : [...new Set(nomes(venda?.atendentesAparelhos).filter(ehConta).map((c) => limpo(resolver(c))).filter(Boolean))];

  const fechou = limpo(venda?.fechadaPorNome) || (ehConta(venda?.fechadaPor) ? limpo(resolver(venda?.fechadaPor)) : "");
  return { atendeu, fechou, soFechou: Boolean(fechou) && !atendeu.includes(fechou) };
}

/** A linha pronta: "Carol" / "Carol e Bn" / "Carol · fechou Rafaela". Vazia se não souber. */
export function textoQuemAtendeu(venda, resolver) {
  const { atendeu, fechou, soFechou } = quemAtendeu(venda, resolver);
  const juntos = atendeu.length > 1 ? `${atendeu.slice(0, -1).join(", ")} e ${atendeu[atendeu.length - 1]}` : atendeu[0] || "";
  if (!juntos) return fechou ? `fechou ${fechou}` : "";
  return soFechou ? `${juntos} · fechou ${fechou}` : juntos;
}
