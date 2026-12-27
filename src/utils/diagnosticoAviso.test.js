import { diagnosticoAviso } from "./diagnosticoAviso";

test("sem a chave no servidor, diz exatamente isso", () => {
  const r = diagnosticoAviso({ semChave: true });
  expect(r.ok).toBe(false);
  expect(r.texto).toMatch(/VAPID_PRIVATE_KEY/);
});

test("ninguém ligou os avisos", () => {
  expect(diagnosticoAviso({ inscritos: 0 }).texto).toMatch(/Nenhum aparelho desta loja/);
});

test("tem gente inscrita mas ninguém é a cozinha", () => {
  const r = diagnosticoAviso({ inscritos: 3, cozinha: 0 });
  expect(r.ok).toBe(false);
  expect(r.texto).toMatch(/3 aparelho\(s\)/);
  expect(r.texto).toMatch(/aparelho da cozinha/);
});

test("mandou: diz quantos e onde olhar se não tocou", () => {
  const r = diagnosticoAviso({ inscritos: 2, cozinha: 1, enviados: 1 });
  expect(r.ok).toBe(true);
  expect(r.texto).toMatch(/Mandei para 1/);
  expect(r.texto).toMatch(/bloqueado no próprio aparelho/);
});

test("mandou para um e outro recusou", () => {
  expect(diagnosticoAviso({ cozinha: 2, inscritos: 2, enviados: 1, recusados: 1 }).texto).toMatch(/1 não aceitou/);
});

test("endereço fora da lista aceita", () => {
  expect(diagnosticoAviso({ inscritos: 1, cozinha: 1, enviados: 0, foraDaLista: 1 }).texto).toMatch(/não aceita/);
});

test("recusa do serviço pede para refazer a inscrição", () => {
  expect(diagnosticoAviso({ inscritos: 1, cozinha: 1, enviados: 0, recusados: 1 }).texto).toMatch(/Desligue e ligue/);
});

test("nada reconhecido não inventa explicação", () => {
  expect(diagnosticoAviso({ inscritos: 1, cozinha: 1 }).texto).toMatch(/não disse por quê/);
  expect(diagnosticoAviso(null).ok).toBe(false);
});
