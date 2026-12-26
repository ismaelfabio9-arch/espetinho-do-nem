// Modo Cozinha: o tablet que fica na parede da cozinha abre SÓ a Tela de Cozinha. Qualquer outro
// endereço volta para ela, e não tem menu nem botão de sair.
//
// Fica gravado no aparelho (não na loja), porque é uma escolha de aparelho: o mesmo login da loja
// está no celular do garçom, que continua vendo o sistema inteiro.
//
// Honestidade sobre o que isto é: tranca a tela, não tranca o dado. O tablet continua com o login
// da loja dentro dele, então quem entende de computador ainda alcança as informações pelas
// ferramentas do navegador. Serve para a cozinha não se perder e não mexer no que não é dela —
// é a mesma proteção que a senha da dona dá hoje. Separação de verdade só com um acesso próprio
// no banco, que é outro trabalho.
import { useEffect, useState } from "react";

const CHAVE = "iftech_modo_cozinha";
const ouvintes = new Set();

export function modoCozinhaLigado() {
  try {
    return localStorage.getItem(CHAVE) === "1";
  } catch {
    // Navegador sem armazenamento (aba anônima travada): sem modo cozinha.
    return false;
  }
}

export function ligarModoCozinha(ligado) {
  try {
    if (ligado) localStorage.setItem(CHAVE, "1");
    else localStorage.removeItem(CHAVE);
  } catch {
    /* sem armazenamento: vale só até fechar */
  }
  ouvintes.forEach((fn) => fn());
}

export function useModoCozinha() {
  const [ligado, setLigado] = useState(modoCozinhaLigado);
  useEffect(() => {
    const fn = () => setLigado(modoCozinhaLigado());
    ouvintes.add(fn);
    // storage: outra aba do mesmo tablet ligou ou desligou.
    window.addEventListener("storage", fn);
    return () => {
      ouvintes.delete(fn);
      window.removeEventListener("storage", fn);
    };
  }, []);
  return ligado;
}
