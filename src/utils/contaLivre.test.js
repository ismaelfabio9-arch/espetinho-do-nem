import { jaPagaram, proximoNome } from "./contaLivre";

const pg = (quem, valor) => ({ quem, forma: "Pix", valor });

test("junta os pagamentos de cada pessoa", () => {
  const r = jaPagaram([pg("Ana", 30), pg("Bia", 20), pg("Ana", 10)]);
  expect(r.map((l) => [l.nome, l.valor])).toEqual([["Ana", 40], ["Bia", 20]]);
});

test("mantém a ordem de quem pagou primeiro", () => {
  expect(jaPagaram([pg("Bia", 20), pg("Ana", 30)]).map((l) => l.nome)).toEqual(["Bia", "Ana"]);
});

test("pagamento sem nome vira uma linha só, não some", () => {
  const r = jaPagaram([pg("", 10), pg("", 5)]);
  expect(r).toHaveLength(1);
  expect(r[0]).toMatchObject({ nome: "", valor: 15 });
});

test("sem pagamento nenhum, lista vazia", () => {
  expect(jaPagaram([])).toEqual([]);
});

test("sugere o nome do próximo pela quantidade de quem já pagou", () => {
  expect(proximoNome([])).toBe("Pessoa 1");
  expect(proximoNome([pg("Ana", 30), pg("Bia", 20)])).toBe("Pessoa 3");
});
