// Horário pela metade: o que fazia o cardápio online fechar o dia sem ninguém entender.

import { horariosPelaMetade, lojaNoHorario, textoHorariosPelaMetade } from "./entrega";

const comSemana = (semana) => ({ horarios: { usar: true, semana } });

test("faixa com só o abrir é apontada, e diz o que falta", () => {
  const ruins = horariosPelaMetade({ usar: true, semana: { 2: [{ de: "18:00", ate: "" }] } });
  expect(ruins).toHaveLength(1);
  expect(ruins[0]).toMatchObject({ dia: 2, nome: "terça", falta: "fecha" });
  expect(textoHorariosPelaMetade(ruins)).toContain("Na terça falta o horário de fecha");
});

test("faixa com só o fechar também", () => {
  expect(horariosPelaMetade({ usar: true, semana: { 0: [{ de: "", ate: "23:00" }] } })[0].falta).toBe("abre");
});

test("linha toda em branco não é erro: a pessoa só não usou", () => {
  expect(horariosPelaMetade({ usar: true, semana: { 3: [{ de: "", ate: "" }] } })).toEqual([]);
});

test("horário completo, ou agenda desligada, não reclama", () => {
  expect(horariosPelaMetade({ usar: true, semana: { 1: [{ de: "11:00", ate: "15:00" }] } })).toEqual([]);
  expect(horariosPelaMetade({ usar: false, semana: { 1: [{ de: "11:00", ate: "" }] } })).toEqual([]);
  expect(horariosPelaMetade(null)).toEqual([]);
});

test("vários dias pela metade: avisa o primeiro e conta os outros", () => {
  const ruins = horariosPelaMetade({ usar: true, semana: { 1: [{ de: "18:00", ate: "" }], 5: [{ de: "", ate: "23:00" }] } });
  expect(ruins).toHaveLength(2);
  expect(textoHorariosPelaMetade(ruins)).toContain("mais 1 dia");
});

test("sem erro nenhum, não tem frase", () => {
  expect(textoHorariosPelaMetade([])).toBe("");
});

// A razão de existir disso: assim o dia realmente fecha.
test("o dia com faixa pela metade fica fechado o dia todo", () => {
  const terca = new Date("2026-12-29T20:00:00");
  expect(terca.getDay()).toBe(2);
  expect(lojaNoHorario(comSemana({ 2: [{ de: "18:00", ate: "" }] }), terca)).toBe(false);
  expect(lojaNoHorario(comSemana({ 2: [{ de: "18:00", ate: "23:00" }] }), terca)).toBe(true);
});
