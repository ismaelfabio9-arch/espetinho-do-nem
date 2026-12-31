// Lançar como desconto o que falta para fechar a conta.
//
// A dona marca Pix, digita 53,90 numa conta de 76,60 e a tela dizia "Falta R$ 22,70 — pagou em
// mais de uma forma?". Mas ela não estava dividindo o pagamento: estava dando 22,70 de desconto.
// O desconto da mesa já existe e já funciona (entra no registro, abate antes do serviço); o que
// faltava era alcançá-lo de dentro da tela de pagamento, na hora em que ela trava.

const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100 || 0;

/**
 * O desconto que a janela deve abrir já preenchida.
 *
 * O que falta a pagar já vem depois do desconto que a mesa tenha. Por isso os dois se somam, e o
 * desconto em porcentagem vira o valor em reais que ele estava valendo: assim nada do desconto
 * antigo se perde ao virar valor.
 */
export function descontoComSobra(descontoAtual, descontoEmReais, sobra) {
  const total = r2(r2(descontoEmReais) + r2(sobra));
  return {
    tipo: "valor",
    valor: String(total.toFixed(2)).replace(".", ","),
    motivo: descontoAtual?.motivo || "",
    erro: "",
  };
}
