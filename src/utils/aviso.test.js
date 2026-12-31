// O aviso de salvar: quem escuta recebe, o texto é limpo, e salvarAvisando diz se deu certo.

import { avisar, avisarErro, ouvirAvisos, salvarAvisando } from "./aviso";

test("quem escuta recebe o aviso; quem parou de escutar não", () => {
  const vistos = [];
  const parar = ouvirAvisos((a) => vistos.push(a));
  avisar("✓ Salvo");
  avisarErro("Deu ruim");
  parar();
  avisar("depois");
  expect(vistos.map((a) => [a.texto, a.tipo])).toEqual([["✓ Salvo", "ok"], ["Deu ruim", "erro"]]);
});

test("texto vazio ou só espaço não vira aviso", () => {
  const vistos = [];
  const parar = ouvirAvisos((a) => vistos.push(a));
  expect(avisar("")).toBe(null);
  expect(avisar("   ")).toBe(null);
  parar();
  expect(vistos).toEqual([]);
});

test("um ouvinte que quebra não impede os outros", () => {
  const vistos = [];
  const p1 = ouvirAvisos(() => { throw new Error("quebrei"); });
  const p2 = ouvirAvisos((a) => vistos.push(a.texto));
  avisar("chegou");
  p1(); p2();
  expect(vistos).toEqual(["chegou"]);
});

test("salvarAvisando devolve true e avisa quando dá certo", async () => {
  const vistos = [];
  const parar = ouvirAvisos((a) => vistos.push([a.texto, a.tipo]));
  const ok = await salvarAvisando(async () => undefined, { ok: "✓ Guardado" });
  parar();
  expect(ok).toBe(true);
  expect(vistos).toEqual([["✓ Guardado", "ok"]]);
});

test("salvarAvisando devolve false e mostra o motivo quando falha", async () => {
  const vistos = [];
  const parar = ouvirAvisos((a) => vistos.push([a.texto, a.tipo]));
  const ok = await salvarAvisando(async () => { throw new Error("sem rede"); }, { erro: "Não deu para guardar." });
  parar();
  expect(ok).toBe(false);
  expect(vistos).toEqual([["Não deu para guardar.", "erro"]]);
});

test("erro sem texto próprio usa a mensagem padrão", async () => {
  const vistos = [];
  const parar = ouvirAvisos((a) => vistos.push(a.texto));
  await salvarAvisando(async () => { throw new Error("x"); });
  parar();
  expect(vistos[0]).toMatch(/Não foi possível salvar/);
});
