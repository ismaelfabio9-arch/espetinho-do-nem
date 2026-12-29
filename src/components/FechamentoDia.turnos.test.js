// A gaveta no fim de um dia com troca de turno.
//
// O caso real: a primeira pessoa fecha o caixa dela e tira o dinheiro, outra abre o turno seguinte,
// e no fim a dona encerra o dia. O encerramento olhava só o caixa aberto, então o dia anterior à
// troca sumia — e se ninguém tivesse aberto um caixa novo, a gaveta sumia inteira.
import { montarFechamento } from "./FechamentoDia";

const hoje = (h) => {
  const d = new Date();
  d.setHours(h, 0, 0, 0);
  return d.toISOString();
};

// Turno 1: abriu com 100 de troco, vendeu 200 em dinheiro, contou 300, deixou 100 e tirou 200.
const turno1 = {
  id: "c1",
  status: "fechado",
  abertoEm: hoje(8),
  fechadoEm: hoje(15),
  valorInicial: 100,
  responsavel: "Ana",
  fechadoNome: "Ana",
  contado: 300,
  diferenca: 0,
  retiradoNoFechamento: 200,
  resumo: { total: 260, dinheiro: 200, suprimentos: 0, sangrias: 0, inicial: 100 },
};
// Turno 2: abriu com os 100 que ficaram e vendeu 50 em dinheiro.
const turno2 = {
  id: "c2",
  status: "aberto",
  abertoEm: hoje(15),
  valorInicial: 100,
  responsavel: "Bia",
};
const vendaDinheiro = (valor, h) => ({ origem: "mesa", mesa: 1, total: valor, totalItens: 1, itens: [{ nome: "X", qtd: 1, preco: valor }], formaPagamento: "Dinheiro", finalizadoEm: hoje(h) });

test("com caixa aberto, a gaveta é a do turno de agora e o dia aparece inteiro", () => {
  const f = montarFechamento({
    vendas: [vendaDinheiro(200, 10), vendaDinheiro(50, 16)],
    caixa: turno2,
    caixasHoje: [turno1, turno2],
    movsCaixa: [],
    movsIns: [],
    ocorrencias: [],
  });
  // Na gaveta agora: os 100 que ficaram + os 50 do turno 2. O dinheiro do turno 1 já saiu.
  expect(f.gaveta.esperado).toBe(150);
  expect(f.diaGaveta.turnos).toHaveLength(2);
  expect(f.diaGaveta.inicial).toBe(100);
  expect(f.diaGaveta.dinheiro).toBe(250);
  expect(f.diaGaveta.retirado).toBe(200);
  // 100 de troco + 250 vendidos − 200 tirados = 150, o mesmo que está na gaveta.
  expect(f.diaGaveta.inicial + f.diaGaveta.dinheiro - f.diaGaveta.retirado).toBe(f.gaveta.esperado);
});

test("sem caixa aberto, a gaveta é o que sobrou do último turno em vez de sumir", () => {
  const f = montarFechamento({
    vendas: [vendaDinheiro(200, 10)],
    caixa: null,
    caixasHoje: [turno1],
    movsCaixa: [],
    movsIns: [],
    ocorrencias: [],
  });
  expect(f.gaveta).not.toBeNull();
  expect(f.gaveta.doTurnoFechado).toBe(true);
  expect(f.gaveta.esperado).toBe(100);
});

test("a diferença dos turnos soma em vez de mostrar só a do último", () => {
  const f = montarFechamento({
    vendas: [],
    caixa: null,
    caixasHoje: [
      { ...turno1, diferenca: -10 },
      { ...turno1, id: "c3", abertoEm: hoje(16), fechadoEm: hoje(23), diferenca: 4, responsavel: "Bia", contado: 150, retiradoNoFechamento: 50 },
    ],
    movsCaixa: [],
    movsIns: [],
    ocorrencias: [],
  });
  expect(f.diaGaveta.diferenca).toBe(-6);
  expect(f.diaGaveta.retirado).toBe(250);
  expect(f.gaveta.esperado).toBe(100);
});
