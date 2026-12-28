import { completarPeloRegistro } from "./donoPeloRegistro";

const linha = (mesa, acao, em, por, porNome) => ({ mesa, acao, em, por, porNome });

describe("recuperar o dono da venda pelo registro", () => {
  const registro = [
    linha(6, "Abriu a mesa", "2026-12-27T19:44:00.000Z", "c1@x", ""),
    linha(6, "Acrescentou pedido", "2026-12-27T19:50:00.000Z", "c2@x", "Carol"),
    linha(6, "Encerrou a mesa", "2026-12-27T21:00:00.000Z", "nb@x", ""),
    linha(9, "Encerrou a mesa", "2026-12-27T21:00:00.000Z", "zz@x", "Bn"),
  ];
  const venda = { mesa: 6, abertaEm: "2026-12-27T19:44:00.000Z", fechadaEm: "2026-12-27T21:00:00.000Z", total: 41.9 };

  test("pega o aparelho de quem encerrou aquela mesa", () => {
    const [v] = completarPeloRegistro([venda], registro);
    expect(v.fechadaPor).toBe("nb@x");
    expect(v.deduzida).toBe(true);
  });

  test("pega quem mexeu na mesa entre a abertura e o fechamento", () => {
    const [v] = completarPeloRegistro([venda], registro);
    expect(v.atendentesAparelhos).toEqual(["c1@x", "c2@x"]);
    expect(v.atendentes).toEqual(["Carol"]);
  });

  test("não mexe em venda que já tem dono carimbado", () => {
    const carimbada = { ...venda, fechadaPor: "outro@x" };
    const [v] = completarPeloRegistro([carimbada], registro);
    expect(v.fechadaPor).toBe("outro@x");
    expect(v.deduzida).toBeUndefined();
  });

  test("não pega a linha de outra mesa, mesmo no mesmo horário", () => {
    const [v] = completarPeloRegistro([venda], registro);
    expect(v.fechadaPor).not.toBe("zz@x");
  });

  test("fechamento longe do horário da venda não serve: seria chute", () => {
    const tarde = { ...venda, fechadaEm: "2026-12-27T23:30:00.000Z" };
    const [v] = completarPeloRegistro([tarde], registro);
    expect(v.deduzida).toBeUndefined();
    expect(v.fechadaPor).toBeUndefined();
  });

  test("mesa usada duas vezes: cada venda pega o seu fechamento", () => {
    const duas = [
      linha(16, "Abriu a mesa", "2026-12-27T15:00:00.000Z", "c1@x", "Carol"),
      linha(16, "Encerrou a mesa", "2026-12-27T15:30:00.000Z", "c1@x", "Carol"),
      linha(16, "Abriu a mesa", "2026-12-27T20:00:00.000Z", "c2@x", "Bn"),
      linha(16, "Encerrou a mesa", "2026-12-27T20:40:00.000Z", "c2@x", "Bn"),
    ];
    const vendas = [
      { mesa: 16, fechadaEm: "2026-12-27T15:30:00.000Z" },
      { mesa: 16, fechadaEm: "2026-12-27T20:40:00.000Z" },
    ];
    const r = completarPeloRegistro(vendas, duas);
    expect(r.map((v) => v.fechadaPorNome)).toEqual(["Carol", "Bn"]);
    expect(r[1].atendentes).toEqual(["Bn"]);
  });

  test("sem horário de abertura, o trecho começa na última abertura antes do fechamento", () => {
    const duas = [
      linha(16, "Abriu a mesa", "2026-12-27T15:00:00.000Z", "c1@x", "Carol"),
      linha(16, "Encerrou a mesa", "2026-12-27T15:30:00.000Z", "c1@x", "Carol"),
      linha(16, "Abriu a mesa", "2026-12-27T20:00:00.000Z", "c2@x", "Bn"),
      linha(16, "Encerrou a mesa", "2026-12-27T20:40:00.000Z", "c2@x", "Bn"),
    ];
    const [v] = completarPeloRegistro([{ mesa: 16, fechadaEm: "2026-12-27T20:40:00.000Z" }], duas);
    expect(v.atendentes).toEqual(["Bn"]);
  });

  test("sem registro nenhum, a venda fica como estava", () => {
    expect(completarPeloRegistro([venda], [])[0]).toEqual(venda);
  });

  test("também vale para 'Mesa fechada no encerramento do dia'", () => {
    const r = [linha(6, "Mesa fechada no encerramento", "2026-12-27T16:29:00.000Z", "nb@x", "")];
    const [v] = completarPeloRegistro([{ mesa: 6, fechadaEm: "2026-12-27T16:29:00.000Z" }], r);
    expect(v.fechadaPor).toBe("nb@x");
  });
});

test("quem fechou a conta não entra como quem atendeu: o caixa não é garçom de todas as mesas", () => {
  const r = [
    linha(6, "Abriu a mesa", "2026-12-27T19:44:00.000Z", "c1@x", "Carol"),
    linha(6, "Encerrou a mesa", "2026-12-27T21:00:00.000Z", "nb@x", "Caixa"),
  ];
  const [v] = completarPeloRegistro([{ mesa: 6, fechadaEm: "2026-12-27T21:00:00.000Z" }], r);
  expect(v.atendentesAparelhos).toEqual(["c1@x"]);
  expect(v.atendentes).toEqual(["Carol"]);
  expect(v.fechadaPorNome).toBe("Caixa");
});

test("venda que só tem o id solto do aparelho ainda é procurada no registro", () => {
  const r = [linha(6, "Encerrou a mesa", "2026-12-27T21:00:00.000Z", "nb@x", "")];
  const venda = { mesa: 6, fechadaEm: "2026-12-27T21:00:00.000Z", fechadaPor: "k3j9fma2", atendentesAparelhos: ["k3j9fma2"] };
  const [v] = completarPeloRegistro([venda], r);
  expect(v.fechadaPor).toBe("nb@x");
  expect(v.deduzida).toBe(true);
});

test("diz também quem abriu a mesa, não só quem fechou", () => {
  const r = [
    linha(6, "Abriu a mesa", "2026-12-27T19:44:00.000Z", "c1@x", "Carol"),
    linha(6, "Acrescentou pedido", "2026-12-27T19:50:00.000Z", "c1@x", "Carol"),
    linha(6, "Encerrou a mesa", "2026-12-27T21:00:00.000Z", "nb@x", "Caixa"),
  ];
  const [v] = completarPeloRegistro([{ mesa: 6, fechadaEm: "2026-12-27T21:00:00.000Z" }], r);
  expect(v.abertaPorNome).toBe("Carol");
  expect(v.fechadaPorNome).toBe("Caixa");
});

test("mesa usada duas vezes: pega quem abriu AQUELE atendimento", () => {
  const r = [
    linha(16, "Abriu a mesa", "2026-12-27T15:00:00.000Z", "c1@x", "Carol"),
    linha(16, "Encerrou a mesa", "2026-12-27T15:30:00.000Z", "c1@x", "Carol"),
    linha(16, "Abriu a mesa", "2026-12-27T20:00:00.000Z", "c2@x", "Bn"),
    linha(16, "Encerrou a mesa", "2026-12-27T20:40:00.000Z", "c2@x", "Bn"),
  ];
  const [v] = completarPeloRegistro([{ mesa: 16, fechadaEm: "2026-12-27T20:40:00.000Z" }], r);
  expect(v.abertaPorNome).toBe("Bn");
});
