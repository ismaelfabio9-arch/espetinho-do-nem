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

test("falha ao preparar aponta a chave do servidor, não a rede", () => {
  const r = diagnosticoAviso({ inscritos: 1, cozinha: 1, enviados: 0, preparo: 1, motivos: ["preparo: DataError Invalid keyData"] });
  expect(r.texto).toMatch(/chave dos avisos do servidor/);
  expect(r.texto).toMatch(/Invalid keyData/);
});

test("mostra o motivo que o servidor devolveu, quando há", () => {
  expect(diagnosticoAviso({ inscritos: 1, cozinha: 1, erros: 1, motivos: ["envio: TypeError fetch failed"] }).texto).toMatch(/fetch failed/);
  expect(diagnosticoAviso({ inscritos: 1, cozinha: 1, erros: 1 }).texto).toBe("1 envio(s) deram erro de rede. Tente de novo.");
});

describe("formato da chave do servidor", () => {
  const { sobreAChave } = require("./diagnosticoAviso");

  test("colada com espaço", () => {
    expect(sobreAChave({ temEspaco: true })).toMatch(/espaço ou quebra de linha/);
  });

  test("colada com = no fim", () => {
    expect(sobreAChave({ temIgual: true, base64url: true, bytes: 32 })).toMatch(/Tire os/);
  });

  test("formato que não é base64url", () => {
    expect(sobreAChave({ base64url: false, bytes: 0, letras: 200 })).toMatch(/outro formato/);
  });

  test("tamanho errado diz quantos bytes vieram", () => {
    expect(sobreAChave({ base64url: true, bytes: 64 })).toMatch(/64 byte\(s\), e precisa ter 32/);
  });

  test("formato certo: então é par trocado, e diz o que fazer", () => {
    expect(sobreAChave({ base64url: true, bytes: 32 })).toMatch(/gerar um par novo/);
  });
});

test("ninguém prepara esse tipo: aponta a categoria desligada, não a chave", () => {
  const r = diagnosticoAviso({ inscritos: 2, cozinha: 0, foraDaPraca: 2 });
  expect(r.ok).toBe(false);
  expect(r.texto).toMatch(/categoria desligada/);
  expect(r.texto).not.toMatch(/chave/);
});
