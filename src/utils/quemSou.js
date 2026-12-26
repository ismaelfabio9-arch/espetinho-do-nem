// Quem está usando este aparelho: o nome que a pessoa digita UMA vez, na primeira abertura.
//
// Serve para a cozinha saber de quem é o pedido ("Mesa 3 · João") e para o aviso de prato pronto
// voltar para quem lançou.
//
// Fica no aparelho, não no banco. Por quê: a regra do Firestore deixa o celular CRIAR o próprio
// registro em "aparelhos", mas só o dono pode renomear depois — então o funcionário não
// conseguiria escrever o próprio nome lá sem afrouxar a regra, e afrouxar regra de banco por causa
// de um nome não vale a pena. O nome vai carimbado em cada pedido (campo porNome), então a cozinha
// lê direto do pedido e o histórico guarda quem lançou mesmo que a pessoa mude de nome depois.
import { useEffect, useState } from "react";

const CHAVE = "iftech_meu_nome";
const ouvintes = new Set();

export function meuNome() {
  try {
    return String(localStorage.getItem(CHAVE) || "").trim();
  } catch {
    return "";
  }
}

export function salvarMeuNome(nome) {
  const limpo = String(nome || "").replace(/\s+/g, " ").trim().slice(0, 20);
  try {
    if (limpo) localStorage.setItem(CHAVE, limpo);
    else localStorage.removeItem(CHAVE);
  } catch {
    /* sem armazenamento: vale só até fechar */
  }
  ouvintes.forEach((fn) => fn());
  return limpo;
}

export function useMeuNome() {
  const [nome, setNome] = useState(meuNome);
  useEffect(() => {
    const fn = () => setNome(meuNome());
    ouvintes.add(fn);
    window.addEventListener("storage", fn);
    return () => {
      ouvintes.delete(fn);
      window.removeEventListener("storage", fn);
    };
  }, []);
  return nome;
}
