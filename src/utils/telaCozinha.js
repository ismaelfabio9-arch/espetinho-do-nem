// O que ESTA tela de cozinha mostra. Por aparelho, não por loja.
//
// Numa cozinha com praças separadas — o cozinheiro da comida de um lado, o do bar do outro — cada
// tela precisa mostrar só o que aquela pessoa faz. Isso é escolha do aparelho, não da loja: não
// passa pelo banco, não pede senha da dona e um não atrapalha o outro.
//
// A lista da loja ("O que a cozinha faz", de configuracoes/cozinha) continua valendo como PADRÃO:
// quem não escolhe nada aqui vê o padrão da loja.
import { useEffect, useState } from "react";

const CHAVE = "iftech_cozinha_tela";
const ouvintes = new Set();

/** Lista deste aparelho, ou null quando ele nunca escolheu (vale o padrão da loja). */
export function categoriasDaTela() {
  try {
    const v = JSON.parse(localStorage.getItem(CHAVE) || "null");
    return Array.isArray(v) ? v.map(String) : null;
  } catch {
    return null;
  }
}

/** Guarda a lista deste aparelho. null volta a seguir o padrão da loja. */
export function salvarCategoriasDaTela(lista) {
  try {
    if (Array.isArray(lista)) localStorage.setItem(CHAVE, JSON.stringify(lista.map(String)));
    else localStorage.removeItem(CHAVE);
  } catch {
    /* sem armazenamento: vale só até fechar */
  }
  ouvintes.forEach((fn) => fn());
}

export function useCategoriasDaTela() {
  const [lista, setLista] = useState(categoriasDaTela);
  useEffect(() => {
    const fn = () => setLista(categoriasDaTela());
    ouvintes.add(fn);
    window.addEventListener("storage", fn);
    return () => {
      ouvintes.delete(fn);
      window.removeEventListener("storage", fn);
    };
  }, []);
  return lista;
}
