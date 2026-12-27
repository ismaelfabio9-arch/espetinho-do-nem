import { textoDoErroPronto, comPrazo } from "./erroPronto";

test("servidor recusou: diz o que fazer, não só que falhou", () => {
  const t = textoDoErroPronto({ code: "permission-denied" }, "Mesa 12");
  expect(t).toMatch(/"Mesa 12"/);
  expect(t).toMatch(/entre de novo/i);
});

test("sem internet avisa que o prato fica na fila", () => {
  expect(textoDoErroPronto({ code: "unavailable" }, "Mesa 12")).toMatch(/internet/);
  expect(textoDoErroPronto({ code: "demorou" }, "Mesa 12")).toMatch(/internet/);
});

test("pedido que sumiu não assusta a cozinha", () => {
  expect(textoDoErroPronto({ code: "not-found" }, "Mesa 9")).toMatch(/sumir da fila sozinho/);
});

test("erro desconhecido mostra o código, sem inventar causa", () => {
  const t = textoDoErroPronto({ code: "internal" }, "Mesa 3");
  expect(t).toMatch(/\(internal\)/);
  expect(t).toMatch(/continua na fila/);
});

test("sem código nenhum ainda diz algo útil", () => {
  expect(textoDoErroPronto(null, "")).toMatch(/o pedido/);
});

test("comPrazo deixa passar o que responde a tempo", async () => {
  await expect(comPrazo(Promise.resolve("ok"), 50)).resolves.toBe("ok");
});

test("comPrazo desiste do que nunca responde", async () => {
  await expect(comPrazo(new Promise(() => {}), 20)).rejects.toMatchObject({ code: "demorou" });
});
