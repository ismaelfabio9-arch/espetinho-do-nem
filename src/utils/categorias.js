// ============================================================
import { L } from "../loja";
// utils/categorias.js
// Lógica central de categorias, compartilhada entre Produtos.jsx,
// MesaDetalhe.jsx e CardapioMesa.jsx — evita duplicar regras de
// ordenação/migração em cada tela.
// ============================================================

import {
  collection,
  doc,
  getDocs,
  writeBatch,
  serverTimestamp,
  query,
  where,
} from "../firestore";
import { db } from "../firebase";
import { slugify } from "./texto";
import { categoriaNoHorario } from "./horario";

// Categoria virtual usada quando um produto fica sem categoria
// (ex: categoria excluída sem migração de produtos). Não existe
// como documento em "categorias", só é usada para agrupar/exibir.
export const SEM_CATEGORIA = "Sem categoria";

/**
 * Garante que a coleção "categorias" exista no Firebase.
 * Se estiver vazia e já existirem produtos, cria automaticamente
 * uma categoria para cada valor distinto de produto.categoria,
 * em ordem alfabética, preenchendo o campo "ordem".
 * Não apaga nem altera nenhum produto existente.
 */
export async function migrarCategoriasSeNecessario() {
  const categoriasSnap = await getDocs(collection(db, ...L(), "categorias"));
  if (!categoriasSnap.empty) return;

  const produtosSnap = await getDocs(collection(db, ...L(), "produtos"));
  if (produtosSnap.empty) return;

  const nomesUnicos = new Set();
  produtosSnap.docs.forEach((d) => {
    const categoria = (d.data().categoria || "").trim();
    if (categoria) nomesUnicos.add(categoria);
  });

  const nomesOrdenados = Array.from(nomesUnicos).sort((a, b) =>
    a.localeCompare(b, "pt-BR")
  );

  if (nomesOrdenados.length === 0) return;

  const batch = writeBatch(db);

  nomesOrdenados.forEach((nome, index) => {
    const id = slugify(nome) || `categoria-${index}`;
    batch.set(
      doc(db, ...L(), "categorias", id),
      {
        nome,
        ordem: index,
        ativo: true,
        criadoEm: serverTimestamp(),
        atualizadoEm: new Date().toISOString(),
      },
      { merge: true }
    );
  });

  await batch.commit();
}

/**
 * Ordena uma lista de "grupos por categoria" (objetos com a chave
 * `categoria` = nome) de acordo com o campo `ordem` salvo na coleção
 * categorias. Categorias sem correspondência (ex: "Sem categoria")
 * vão para o final, na ordem em que aparecerem.
 */
const chaveNome = (n) => String(n || "").trim().toLowerCase();

export function ordenarGruposPorCategoria(grupos, categoriasDocs, { semHorario = false } = {}) {
  const ordemPorNome = {};
  categoriasDocs.forEach((c) => {
    ordemPorNome[chaveNome(c.nome)] = typeof c.ordem === "number" ? c.ordem : 9999;
  });

  // Dentro da categoria: a ordem do produto quando tem (ex.: a do cardápio impresso); sem ordem, como estava.
  const pos = (i) => (typeof i?.ordem === "number" ? i.ordem : 9999);
  const comItens = grupos.map((g) => (Array.isArray(g.itens) && g.itens.some((i) => typeof i?.ordem === "number") ? { ...g, itens: [...g.itens].sort((x, y) => pos(x) - pos(y)) } : g));
  // Categoria com horário que está valendo agora (Almoço de manhã, Pizzas à noite) vem primeiro.
  const agora = new Date();
  const noHorario = {};
  categoriasDocs.forEach((c) => {
    noHorario[chaveNome(c.nome)] = !semHorario && categoriaNoHorario(c, agora);
  });
  return comItens.sort((a, b) => {
    const hA = noHorario[chaveNome(a.categoria)] ? 0 : 1;
    const hB = noHorario[chaveNome(b.categoria)] ? 0 : 1;
    if (hA !== hB) return hA - hB;
    const ordemA = ordemPorNome[chaveNome(a.categoria)] ?? 9999;
    const ordemB = ordemPorNome[chaveNome(b.categoria)] ?? 9999;

    if (ordemA !== ordemB) return ordemA - ordemB;

    return String(a.categoria ?? "").localeCompare(String(b.categoria ?? ""), "pt-BR");
  });
}

/** Cria uma nova categoria ao final da lista atual. */
export async function criarCategoria(nome, categoriasAtuais) {
  const nomeTratado = nome.trim();
  if (!nomeTratado) throw new Error("Nome da categoria é obrigatório.");

  const jaExiste = categoriasAtuais.some(
    (c) => c.nome.toLowerCase() === nomeTratado.toLowerCase()
  );
  if (jaExiste) throw new Error("Já existe uma categoria com esse nome.");

  const id = slugify(nomeTratado) || `categoria-${Date.now()}`;
  const maiorOrdem = categoriasAtuais.reduce(
    (max, c) => Math.max(max, typeof c.ordem === "number" ? c.ordem : 0),
    -1
  );

  const batch = writeBatch(db);
  batch.set(doc(db, ...L(), "categorias", id), {
    nome: nomeTratado,
    ordem: maiorOrdem + 1,
    ativo: true,
    criadoEm: serverTimestamp(),
    atualizadoEm: new Date().toISOString(),
  });
  await batch.commit();

  return id;
}

/**
 * Renomeia uma categoria e atualiza em cascata todos os produtos
 * que referenciam o nome antigo (produtos guardam o nome, não o id).
 */
export async function renomearCategoria(categoria, novoNome) {
  const nomeTratado = novoNome.trim();
  if (!nomeTratado) throw new Error("Nome da categoria é obrigatório.");
  if (nomeTratado === categoria.nome) return;

  const produtosSnap = await getDocs(
    query(collection(db, ...L(), "produtos"), where("categoria", "==", categoria.nome))
  );

  const batch = writeBatch(db);

  batch.update(doc(db, ...L(), "categorias", categoria.id), {
    nome: nomeTratado,
    atualizadoEm: new Date().toISOString(),
  });

  produtosSnap.docs.forEach((produtoDoc) => {
    batch.update(doc(db, ...L(), "produtos", produtoDoc.id), {
      categoria: nomeTratado,
      atualizadoEm: new Date().toISOString(),
    });
  });

  // Também atualiza o registro de estoque (guarda categoria só como referência de exibição)
  const estoqueSnap = await getDocs(
    query(collection(db, ...L(), "estoque"), where("categoria", "==", categoria.nome))
  );
  estoqueSnap.docs.forEach((estoqueDoc) => {
    batch.update(doc(db, ...L(), "estoque", estoqueDoc.id), {
      categoria: nomeTratado,
    });
  });

  await batch.commit();
}

/**
 * Exclui uma categoria.
 * `destino` controla o que fazer com os produtos que pertenciam a ela:
 *  - { tipo: "mover", categoriaDestino: "Bebidas" } -> move os produtos
 *  - { tipo: "sem-categoria" } -> produtos ficam com categoria "Sem categoria"
 * Nunca apaga produtos.
 */
export async function excluirCategoria(categoria, destino) {
  const produtosSnap = await getDocs(
    query(collection(db, ...L(), "produtos"), where("categoria", "==", categoria.nome))
  );

  // Apagar junto (ex.: cardápio de exemplo posto por engano): o produto e o que é só dele
  // (estoque do dia, ingredientes, custo e foto). Vendas já feitas não mudam.
  if (destino?.tipo === "apagar") {
    const refs = [];
    produtosSnap.docs.forEach((p) => ["produtos", "estoque", "fichas", "custos", "fotos"].forEach((c) => refs.push(doc(db, ...L(), c, p.id))));
    refs.push(doc(db, ...L(), "categorias", categoria.id));
    for (let i = 0; i < refs.length; i += 400) {
      const b = writeBatch(db);
      refs.slice(i, i + 400).forEach((r) => b.delete(r));
      await b.commit();
    }
    return;
  }

  const batch = writeBatch(db);

  if (produtosSnap.size > 0) {
    const novoNome =
      destino?.tipo === "mover" ? destino.categoriaDestino : SEM_CATEGORIA;

    produtosSnap.docs.forEach((produtoDoc) => {
      batch.update(doc(db, ...L(), "produtos", produtoDoc.id), {
        categoria: novoNome,
        atualizadoEm: new Date().toISOString(),
      });
    });
  }

  batch.delete(doc(db, ...L(), "categorias", categoria.id));

  await batch.commit();
}

/** Move um produto para outra categoria (seletor ou drag). */
export async function moverProdutoParaCategoria(produtoId, novaCategoria) {
  const { updateDoc } = await import("firebase/firestore");
  await updateDoc(doc(db, ...L(), "produtos", produtoId), {
    categoria: novaCategoria,
    atualizadoEm: new Date().toISOString(),
  });
}

/**
 * Persiste uma nova ordem para a lista completa de categorias.
 * Recebe a lista já na ordem desejada e grava o índice de cada uma
 * no campo `ordem`.
 */
export async function salvarOrdemCategorias(categoriasOrdenadas) {
  const batch = writeBatch(db);

  categoriasOrdenadas.forEach((categoria, index) => {
    batch.update(doc(db, ...L(), "categorias", categoria.id), {
      ordem: index,
      atualizadoEm: new Date().toISOString(),
    });
  });

  await batch.commit();
}

/**
 * Troca a posição real de duas categorias no Firebase.
 * Diferente de salvarOrdemCategorias(), não desloca as categorias
 * intermediárias: a categoria arrastada assume exatamente a posição
 * da categoria de destino e vice-versa.
 */
export async function trocarOrdemCategorias(categoriaA, categoriaB) {
  if (!categoriaA?.id || !categoriaB?.id || categoriaA.id === categoriaB.id) {
    return;
  }

  const ordemA = typeof categoriaA.ordem === "number" ? categoriaA.ordem : 9999;
  const ordemB = typeof categoriaB.ordem === "number" ? categoriaB.ordem : 9999;

  const batch = writeBatch(db);

  batch.update(doc(db, ...L(), "categorias", categoriaA.id), {
    ordem: ordemB,
    atualizadoEm: new Date().toISOString(),
  });

  batch.update(doc(db, ...L(), "categorias", categoriaB.id), {
    ordem: ordemA,
    atualizadoEm: new Date().toISOString(),
  });

  await batch.commit();
}

/** Troca duas categorias de posição (usado pelos botões subir/descer). */
export function trocarPosicao(lista, indiceA, indiceB) {
  if (indiceB < 0 || indiceB >= lista.length) return lista;

  const nova = [...lista];
  [nova[indiceA], nova[indiceB]] = [nova[indiceB], nova[indiceA]];
  return nova;
}

const mesmoNome = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();

/**
 * Grava a ordem das categorias pelos nomes, do jeito que a tela mostra (1ª, 2ª, 3ª…). Todas ganham uma
 * posição própria (assim subir/descer sempre muda alguma coisa, mesmo quando várias estavam empatadas),
 * a categoria que só existe nos produtos ganha o seu cadastro e as que não estão na lista vão para o fim.
 */
export async function salvarOrdemPorNomes(nomes, categoriasDocs) {
  const batch = writeBatch(db);
  const agora = new Date().toISOString();
  const usados = new Set();
  nomes.forEach((nome, i) => {
    const docs = categoriasDocs.filter((c) => mesmoNome(c.nome, nome));
    if (!docs.length) {
      const id = slugify(nome) || `categoria-${Date.now()}-${i}`;
      batch.set(doc(db, ...L(), "categorias", id), { nome, ordem: i, ativo: true, criadoEm: serverTimestamp(), atualizadoEm: agora }, { merge: true });
      return;
    }
    docs.forEach((c) => {
      usados.add(c.id);
      batch.set(doc(db, ...L(), "categorias", c.id), { ordem: i, atualizadoEm: agora }, { merge: true });
    });
  });
  categoriasDocs
    .filter((c) => !usados.has(c.id))
    .sort((a, b) => (a.ordem ?? 9999) - (b.ordem ?? 9999))
    .forEach((c, k) => batch.set(doc(db, ...L(), "categorias", c.id), { ordem: nomes.length + k, atualizadoEm: agora }, { merge: true }));
  await batch.commit();
}
