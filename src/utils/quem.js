// Quem fez cada coisa: o registro guarda o e-mail de quem estava usando o sistema. Aqui ele vira o nome
// do celular: o que o dono deu (Registro → Celulares da equipe), o do link de entrada da IFTech ou o da
// conta Google.
//
// aparelhos/<e-mail com . e @ trocados por _> { email, nome, em }: cada celular grava o seu na primeira
// vez que abre a loja; só o dono renomeia (regras do banco).
import { useEffect, useMemo, useState } from "react";
import { collection, doc, getDoc, getDocs, onSnapshot, serverTimestamp, setDoc } from "../firestore";

export const chaveEmail = (e) => String(e || "").trim().toLowerCase().replace(/[.@]/g, "_");
const ehAcessoPorLink = (e) => /@acesso\.iftechpe\.com\.br$/i.test(String(e || "").trim());

/** Devolve a função "e-mail → nome do celular" para uma loja. */
/**
 * Isto identifica uma CONTA (e, por ela, uma pessoa)?
 *
 * A venda guarda dois tipos de "aparelho": a conta de quem entrou (um e-mail) e um id solto que o
 * celular sorteia para si mesmo, usado só para o aviso de "pedido pronto" voltar para ele. O id
 * solto não diz quem é ninguém — mostrá-lo como nome encheria o relatório de coisas como "k3j9fma2".
 */
export const ehConta = (v) => String(v || "").includes("@");

export function resolvedor(loja, aparelhos) {
  const porLink = (loja && loja.acessosPorLink) || {};
  return (por) => {
    const t = String(por || "").trim();
    if (!t) return "sem nome";
    if (!t.includes("@")) return t;
    const k = chaveEmail(t);
    // Ordem: o nome que o DONO deu ao aparelho, depois o que a PESSOA digitou no celular, depois
    // o nome do link. O do dono vence porque ele é quem manda na loja; o digitado vence o do link
    // porque "João" diz mais que "aparelho 3".
    const doAparelho = aparelhos && aparelhos[k];
    const nome = (doAparelho && doAparelho.nome) || (doAparelho && doAparelho.nomeDigitado) || (porLink[k] && porLink[k].nome);
    if (nome) return String(nome);
    return ehAcessoPorLink(t) ? "Celular sem nome" : t.split("@")[0];
  };
}

/**
 * O nome de quem fez uma linha do registro.
 *
 * O que a pessoa digitou no celular vence o nome do aparelho: "João" é mais útil que "aparelho 3".
 * Linha antiga, de antes do carimbo, cai no nome do aparelho como sempre foi.
 */
export function quemFezLinha(linha, resolver) {
  const digitado = String(linha?.porNome || "").trim();
  return digitado || resolver(linha?.por);
}

/** Os celulares da loja, ao vivo: { chave: { email, nome } }. caminho: L() ou ["mesasLojas", id]. */
export function useAparelhos(banco, caminho) {
  const [mapa, setMapa] = useState({});
  const chave = caminho.join("/");
  useEffect(() => {
    if (!banco) return undefined;
    return onSnapshot(
      collection(banco, ...caminho, "aparelhos"),
      (s) => setMapa(Object.fromEntries(s.docs.map((d) => [d.id, d.data()]))),
      () => setMapa({})
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [banco, chave]);
  return mapa;
}

/** Hook: função "e-mail → nome do celular" da loja aberta. */
export function useNomeDe(banco, caminho, loja) {
  const aparelhos = useAparelhos(banco, caminho);
  return useMemo(() => resolvedor(loja, aparelhos), [loja, aparelhos]);
}

/** Mesma função, lida uma vez (para relatórios e impressão). */
export async function carregarNomeDe(banco, caminho) {
  try {
    const [lojaSnap, ap] = await Promise.all([
      caminho.length ? getDoc(doc(banco, ...caminho)) : Promise.resolve(null),
      getDocs(collection(banco, ...caminho, "aparelhos")),
    ]);
    const loja = lojaSnap && lojaSnap.exists() ? lojaSnap.data() : null;
    return resolvedor(loja, Object.fromEntries(ap.docs.map((d) => [d.id, d.data()])));
  } catch {
    return resolvedor(null, {});
  }
}

/** Este celular se apresenta à loja na primeira vez (nome do link de entrada ou da conta Google). */
export async function apresentarAparelho(banco, caminho, loja, user) {
  try {
    const email = String((user && user.email) || "").trim().toLowerCase();
    if (!email) return;
    const ref = doc(banco, ...caminho, "aparelhos", chaveEmail(email));
    if ((await getDoc(ref)).exists()) return;
    const porLink = (loja && loja.acessosPorLink && loja.acessosPorLink[chaveEmail(email)]) || null;
    const nome = String((porLink && porLink.nome) || (user && user.displayName) || (ehAcessoPorLink(email) ? "" : email.split("@")[0]) || "Celular sem nome").slice(0, 40);
    await setDoc(ref, { email, nome, em: new Date().toISOString(), criadoEm: serverTimestamp() });
  } catch {
    /* sem permissão ou sem internet: tenta de novo na próxima vez */
  }
}

/**
 * O nome de quem usa um aparelho: o que a PESSOA digitou vence quase tudo.
 *
 * Cuidado com "nome": ele parece escolha do dono, mas apresentarAparelho preenche sozinho com o
 * nome do link. Só vale como escolha do dono quando é DIFERENTE do nome do link — senão é o
 * "Funcionarios · aparelho 3" automático, e deixá-lo na frente apaga o nome real da pessoa.
 */
export function nomeDeQuemUsa({ nome, nomeDigitado, nomeDoLink, doRegistro } = {}) {
  const limpo = (v) => String(v || "").trim();
  const dono = limpo(nome) && limpo(nome) !== limpo(nomeDoLink) ? limpo(nome) : "";
  return dono || limpo(nomeDigitado) || limpo(doRegistro) || "";
}

/** Dono: dá nome a um celular da equipe. */
export function renomearAparelho(banco, caminho, email, nome) {
  const e = String(email || "").trim().toLowerCase();
  return setDoc(doc(banco, ...caminho, "aparelhos", chaveEmail(e)), { email: e, nome: String(nome || "").trim().slice(0, 40) }, { merge: true });
}
