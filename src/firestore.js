// Firestore do sistema, que funciona sem internet. Todas as telas importam daqui (e não de "firebase/firestore").
// O banco guarda tudo no aparelho (firebase.js liga o cache local): sem internet, ler mostra o que já
// estava no aparelho e gravar vale na hora neste aparelho e sobe sozinho quando a internet volta.
// O Firebase só "termina" de gravar quando o servidor confirma; sem internet isso nunca acontece e o
// botão ficaria travado em "Salvando…". Aqui a gravação termina na hora sem internet (ou depois de
// alguns segundos com internet ruim), e o envio continua por trás.
import * as F from "firebase/firestore";

export * from "firebase/firestore";

const LIMITE_MS = 4000;
const semInternet = () => typeof navigator !== "undefined" && navigator.onLine === false;

/** Termina quando o servidor confirma, ou logo (sem internet) / em poucos segundos (internet ruim). */
function semTravar(promessa) {
  const p = Promise.resolve(promessa);
  p.catch((erro) => console.error("Firestore:", erro));
  if (semInternet()) return Promise.race([p, Promise.resolve()]);
  return Promise.race([p, new Promise((ok) => setTimeout(ok, LIMITE_MS))]);
}

export function setDoc(...args) {
  return semTravar(F.setDoc(...args));
}
export function updateDoc(...args) {
  return semTravar(F.updateDoc(...args));
}
export function deleteDoc(...args) {
  return semTravar(F.deleteDoc(...args));
}
/** Cria com o código já escolhido aqui: assim o documento existe na hora, mesmo sem internet. */
export function addDoc(colecao, dados) {
  const ref = F.doc(colecao);
  return semTravar(F.setDoc(ref, dados)).then(() => ref);
}
export function writeBatch(...args) {
  const lote = F.writeBatch(...args);
  const commit = lote.commit.bind(lote);
  lote.commit = () => semTravar(commit());
  return lote;
}
