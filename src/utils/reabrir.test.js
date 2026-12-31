import { pedidoDeVolta, podeReabrir, diaDe } from "./reabrir";

const entrega = {
  id: "h1", origem: "entrega", modo: "entrega", mesa: null, titulo: "Entrega #42 - Maria",
  itens: [{ produtoId: "p1", nome: "X-Burguer", qtd: 2, preco: 20 }], total: 48, totalItens: 2,
  subtotal: 40, taxaEntrega: 8, cliente: "Maria", numero: 42, telefone: "81999999999",
  endereco: "Rua A, 10", referencia: "perto da praça", obs: "sem cebola", troco: 50,
  formaPagamento: "Dinheiro", por: "ap1", porNome: "Bruna",
  fechadaPor: "ap2", fechadaPorNome: "Dona", finalizadoEm: "2026-12-31T15:41:00.000Z",
};

test("a entrega volta inteira, sem a pessoa redigitar", () => {
  const p = pedidoDeVolta(entrega, "2026-12-31T16:00:00.000Z");
  expect(p.tipo).toBe("entrega");
  expect(p.modo).toBe("entrega");
  expect(p.cliente).toBe("Maria");
  expect(p.endereco).toBe("Rua A, 10");
  expect(p.telefone).toBe("81999999999");
  expect(p.taxaEntrega).toBe(8);
  expect(p.total).toBe(48);
  expect(p.itens).toHaveLength(1);
  expect(p.status).toBe("aberto");
  expect(p.reabertoEm).toBe("2026-12-31T16:00:00.000Z");
});

test("nada da finalização volta junto", () => {
  const p = pedidoDeVolta(entrega);
  expect(p.fechadaPor).toBeUndefined();
  expect(p.fechadaPorNome).toBeUndefined();
  expect(p.finalizadoEm).toBeUndefined();
  expect(p.formaPagamento).toBeUndefined();
  // a forma vira só sugestão do que o cliente ia pagar
  expect(p.pagamento).toBe("Dinheiro");
});

test("campo em branco não vira campo vazio no pedido", () => {
  const p = pedidoDeVolta({ origem: "viagem", cliente: "", endereco: undefined, itens: [] });
  expect("cliente" in p).toBe(false);
  expect("endereco" in p).toBe(false);
  expect(p.tipo).toBe("viagem");
});

test("venda antiga, sem os campos novos, ainda volta", () => {
  const p = pedidoDeVolta({ origem: "mesa", mesa: 7, itens: [{ nome: "Água", qtd: 1 }], total: 5 });
  expect(p.tipo).toBe("mesa");
  expect(p.mesa).toBe(7);
  expect(p.total).toBe(5);
});

test("só pedido de hoje reabre", () => {
  const agora = new Date("2026-12-31T20:00:00.000Z");
  expect(podeReabrir(entrega, agora)).toBe(true);
  expect(podeReabrir({ finalizadoEm: "2026-12-30T15:41:00.000Z" }, agora)).toBe(false);
  expect(podeReabrir({}, agora)).toBe(false);
  expect(podeReabrir(null, agora)).toBe(false);
});

test("data estragada não quebra", () => {
  expect(diaDe("")).toBe("");
  expect(diaDe("nao e data")).toBe("");
});
