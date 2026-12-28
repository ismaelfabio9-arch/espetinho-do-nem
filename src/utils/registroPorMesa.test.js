import { atendimentos, ehDeMesa, faixaDeHorario, horaDe, quemMexeu } from "./registroPorMesa";

const l = (mesa, em, acao, porNome, valor) => ({ mesa, em: `2026-12-27T${em}:00`, acao, porNome, valor });
const nome = (x) => x.porNome || "";

test("linha sem mesa não entra", () => {
  expect(ehDeMesa({ acao: "Sangria" })).toBe(false);
  expect(ehDeMesa({ mesa: 6 })).toBe(true);
  expect(ehDeMesa({ mesa: "  " })).toBe(false);
});

describe("hora", () => {
  test("converte a hora do mundo para a hora do relógio da pessoa", () => {
    const em = "2026-12-27T23:22:00.000Z";
    expect(horaDe(em)).toBe(new Date(em).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }));
  });

  test("em Pernambuco, 23:22 do mundo é 20:22 do relógio", () => {
    expect(horaDe("2026-12-27T23:22:00.000Z", "America/Recife")).toBe("20:22");
  });

  test("era isso que o corte do texto errava: ele mostrava 23:22", () => {
    expect(String("2026-12-27T23:22:00.000Z").slice(11, 16)).toBe("23:22");
  });

  test("data estragada não quebra a tela", () => {
    expect(horaDe("nada")).toBe("");
    expect(horaDe(undefined)).toBe("");
  });
});

describe("cada atendimento é um cartão", () => {
  // A Mesa 16 real da loja: três clientes diferentes no mesmo dia.
  const mesa16 = [
    l(16, "12:59", "Abriu a mesa", "Bn"),
    l(16, "13:29", "Mesa fechada no encerramento", "Bn", 14),
    l(16, "13:47", "Abriu a mesa", "Carol"),
    l(16, "14:36", "Encerrou a mesa", "Carol", 38.9),
    l(16, "18:10", "Abriu a mesa", "Adraiana"),
    l(16, "20:54", "Acrescentou na comanda", "Adraiana"),
  ];

  test("a mesma mesa usada três vezes vira três cartões", () => {
    expect(atendimentos(mesa16)).toHaveLength(3);
  });

  test("o atendimento mais recente vem primeiro", () => {
    expect(atendimentos(mesa16)[0].de).toContain("18:10");
  });

  test("o que ainda não fechou fica aberto, sem valor", () => {
    expect(atendimentos(mesa16)[0]).toMatchObject({ fechada: false, total: null });
  });

  test("o que fechou guarda a hora e o valor", () => {
    expect(atendimentos(mesa16)[1]).toMatchObject({ fechada: true, total: 38.9 });
  });

  test("o encerramento do dia também fecha o atendimento", () => {
    expect(atendimentos(mesa16)[2]).toMatchObject({ fechada: true, total: 14 });
  });

  test("cada cartão só tem os nomes de quem atendeu aquele cliente", () => {
    const [agora, meio, cedo] = atendimentos(mesa16);
    expect(quemMexeu(agora, nome)).toEqual(["Adraiana"]);
    expect(quemMexeu(meio, nome)).toEqual(["Carol"]);
    expect(quemMexeu(cedo, nome)).toEqual(["Bn"]);
  });

  test("dentro do cartão, a história vem do começo para o fim", () => {
    expect(atendimentos(mesa16)[0].linhas.map((x) => x.acao)).toEqual(["Abriu a mesa", "Acrescentou na comanda"]);
  });

  test("o que vem antes do primeiro 'Abriu' não é jogado fora", () => {
    const r = atendimentos([l(9, "10:00", "Acrescentou na comanda", "Bn"), l(9, "11:00", "Abriu a mesa", "Carol")]);
    expect(r).toHaveLength(2);
  });

  test("mesas diferentes não se misturam", () => {
    const r = atendimentos([l(6, "10:00", "Abriu a mesa", "Bn"), l(9, "11:00", "Abriu a mesa", "Carol")]);
    expect(r.map((x) => x.mesa)).toEqual(["9", "6"]);
  });

  test("mesa 6 e mesa '6' são a mesma", () => {
    expect(atendimentos([l(6, "10:00", "Abriu a mesa"), l("6", "11:00", "Acrescentou na comanda")])).toHaveLength(1);
  });

  test("sem linha de mesa nenhuma, lista vazia", () => {
    expect(atendimentos([{ acao: "Sangria", em: "2026-12-27T10:00" }])).toEqual([]);
    expect(atendimentos()).toEqual([]);
  });

  test("quem mexeu ignora linha sem nome", () => {
    expect(quemMexeu({ linhas: [{ porNome: "" }, { porNome: "Bn" }] }, nome)).toEqual(["Bn"]);
  });
});

describe("faixa de horário", () => {
  test("mesa fechada mostra o começo e o fim", () => {
    const a = { de: "2026-12-27T16:47:00.000Z", ate: "2026-12-27T17:36:00.000Z", fechada: true };
    expect(faixaDeHorario(a, "America/Recife")).toBe("13:47 → 14:36");
  });

  test("mesa aberta mostra que ainda está correndo", () => {
    expect(faixaDeHorario({ de: "2026-12-27T21:10:00.000Z", fechada: false }, "America/Recife")).toBe("18:10 → agora");
  });
});

describe("a busca escolhe atendimentos, não linhas", () => {
  const { atendimentos: montar, atendimentosQueServem } = require("./registroPorMesa");
  const tem = (texto) => (l) => String(l.texto || "").toLowerCase().includes(texto);
  const linha = (em, acao, texto) => ({ mesa: 6, em: `2026-12-27T${em}:00`, acao, texto });

  const mesa6 = montar([
    linha("14:20", "Abriu a mesa", "1× Feijoada"),
    linha("14:50", "Acrescentou na comanda", "+1× Brahma"),
    linha("20:22", "Tirou da comanda", "−1× Feijoada"),
  ]);

  test("procurando feijoada, vem o atendimento inteiro, com quem botou e a hora", () => {
    const r = atendimentosQueServem(mesa6, tem("feijoada"));
    expect(r).toHaveLength(1);
    expect(r[0].linhas.map((l) => l.acao)).toEqual(["Abriu a mesa", "Acrescentou na comanda", "Tirou da comanda"]);
  });

  test("atendimento sem nada a ver com a busca não aparece", () => {
    expect(atendimentosQueServem(mesa6, tem("pizza"))).toEqual([]);
  });

  test("sem atendimento nenhum, lista vazia", () => {
    expect(atendimentosQueServem()).toEqual([]);
  });
});
