// O nome que cada pessoa digitou no celular dela, descoberto pelo registro.
//
// O nome mora no aparelho (localStorage) e não no banco: a regra do Firestore não deixa o
// funcionário escrever o próprio nome em "aparelhos", e afrouxar regra de banco por causa de um
// nome não vale a pena. Mas desde o carimbo, cada linha do registro leva "por" (a conta) e
// "porNome" (o nome digitado) — então dá para ler de lá, sem escrever nada em lugar nenhum.
//
// Vale o nome MAIS RECENTE de cada conta: se a pessoa corrigiu o nome, é o novo que importa aqui.
// No histórico continua valendo o que estava carimbado na hora.
import { useEffect, useState } from "react";
import { collection, limit, onSnapshot, orderBy, query } from "../firestore";

export function nomesPorConta(linhas) {
  const mapa = {};
  const quando = {};
  for (const l of linhas || []) {
    const conta = String(l?.por || "").trim().toLowerCase();
    const nome = String(l?.porNome || "").trim();
    if (!conta || !nome) continue;
    const em = String(l?.em || "");
    if (!quando[conta] || em > quando[conta]) {
      mapa[conta] = nome;
      quando[conta] = em;
    }
  }
  return mapa;
}

/** Quando cada conta mexeu em alguma coisa pela última vez, para saber qual aparelho morreu. */
export function ultimoUsoPorConta(linhas) {
  const quando = {};
  for (const l of linhas || []) {
    const conta = String(l?.por || "").trim().toLowerCase();
    const em = String(l?.em || "");
    if (!conta || !em) continue;
    if (!quando[conta] || em > quando[conta]) quando[conta] = em;
  }
  return quando;
}

/** Lê as últimas linhas do registro só para saber quem é quem. */
export function useNomesDigitados(db, caminho) {
  const [nomes, setNomes] = useState({ nomes: {}, usos: {} });
  const chave = (caminho || []).join("/");
  useEffect(() => {
    if (!db || !chave) return undefined;
    return onSnapshot(
      query(collection(db, ...chave.split("/"), "registro"), orderBy("em", "desc"), limit(300)),
      (s) => {
        const linhas = s.docs.map((d) => d.data());
        setNomes({ nomes: nomesPorConta(linhas), usos: ultimoUsoPorConta(linhas) });
      },
      () => setNomes({ nomes: {}, usos: {} })
    );
  }, [db, chave]);
  return nomes;
}
