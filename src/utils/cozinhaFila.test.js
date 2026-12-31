import { escondidosDaCozinha, esperandoPagamento, itensDaPraca, naFila, textoEscondidos } from "./cozinhaFila";

const cat = (i) => i.cat;
const soCozinha = (c) => c === "Cozinha";

test("o que a cozinha ainda tem que fazer", () => {
  expect(naFila({ status: "aberto" })).toBe(true);
  expect(naFila({})).toBe(true);
  expect(naFila({ status: "Pronto" })).toBe(false);
  expect(naFila({ status: "Entregue" })).toBe(false);
  expect(naFila({ status: "Cancelado" })).toBe(false);
});

test("Pix não pago não entra na fila", () => {
  expect(esperandoPagamento({ status: "aguardando_pagamento" })).toBe(true);
  expect(esperandoPagamento({ pagamentoOnline: true, pago: false })).toBe(true);
  expect(esperandoPagamento({ pagamentoOnline: true, pago: true })).toBe(false);
  expect(naFila({ status: "aguardando_pagamento" })).toBe(false);
});

test("item sem categoria vai para a cozinha mesmo assim", () => {
  const p = { itens: [{ nome: "Escrito na hora" }, { nome: "Caipirinha", cat: "Bar" }] };
  expect(itensDaPraca(p, cat, soCozinha).map((i) => i.nome)).toEqual(["Escrito na hora"]);
});

test("pedido que some inteiro pela praça é contado", () => {
  const pedidos = [
    { id: "1", tipo: "entrega", itens: [{ cat: "Bar" }, { cat: "Bar" }] },
    { id: "2", tipo: "mesa", itens: [{ cat: "Cozinha" }] },
    { id: "3", status: "Pronto", itens: [{ cat: "Bar" }] },
    { id: "4", pagamentoOnline: true, pago: false, itens: [{ cat: "Cozinha" }] },
  ];
  expect(escondidosDaCozinha(pedidos, cat, soCozinha)).toEqual({ praca: 1, pagamento: 1 });
});

test("pedido sem item nenhum não conta como escondido", () => {
  expect(escondidosDaCozinha([{ id: "1", itens: [] }], cat, soCozinha)).toEqual({ praca: 0, pagamento: 0 });
});

test("nada escondido, nada a dizer", () => {
  expect(textoEscondidos({ praca: 0, pagamento: 0 })).toBe("");
  expect(textoEscondidos()).toBe("");
  expect(escondidosDaCozinha(null, cat, soCozinha)).toEqual({ praca: 0, pagamento: 0 });
});

test("a frase conta cada caso", () => {
  expect(textoEscondidos({ praca: 1 })).toContain("1 pedido não aparece aqui");
  expect(textoEscondidos({ praca: 3 })).toContain("3 pedidos não aparecem aqui");
  expect(textoEscondidos({ pagamento: 2 })).toContain("2 pedidos esperam o Pix");
});
