import { quemAtendeu, textoQuemAtendeu } from "./quemAtendeu";

const quem = (c) => ({ "c1@x": "aparelho 1", "c2@x": "aparelho 2" }[c] || "");

test("um garçom só", () => {
  expect(textoQuemAtendeu({ atendentes: ["Carol"], fechadaPorNome: "Carol" }, quem)).toBe("Carol");
});

test("dois garçons na mesma mesa", () => {
  expect(textoQuemAtendeu({ atendentes: ["Carol", "Bn"], fechadaPorNome: "Carol" }, quem)).toBe("Carol e Bn");
});

test("quem fechou não foi quem atendeu: mostra os dois", () => {
  expect(textoQuemAtendeu({ atendentes: ["Carol"], fechadaPorNome: "Rafaela" }, quem)).toBe("Carol · fechou Rafaela");
});

test("venda antiga, sem nome: cai no nome do aparelho", () => {
  expect(textoQuemAtendeu({ atendentesAparelhos: ["c1@x"], fechadaPor: "c1@x" }, quem)).toBe("aparelho 1");
});

test("venda de antes de tudo: linha vazia, sem inventar", () => {
  expect(textoQuemAtendeu({}, quem)).toBe("");
});

test("só sabe quem fechou", () => {
  expect(textoQuemAtendeu({ fechadaPorNome: "Rafaela" }, quem)).toBe("fechou Rafaela");
});

test("não repete o mesmo nome em atendeu e fechou", () => {
  expect(quemAtendeu({ atendentes: ["Carol"], fechadaPorNome: "Carol" }, quem).soFechou).toBe(false);
});

test("aparelho repetido conta uma vez", () => {
  expect(quemAtendeu({ atendentesAparelhos: ["c1@x", "c1@x"] }, quem).atendeu).toEqual(["aparelho 1"]);
});
