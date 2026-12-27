// O que a busca do registro procura dentro de cada linha.
//
// Ficava escrito dentro da tela e por isso não tinha teste. E faltava o principal: o nome de quem
// fez. Procurar "Carol" não achava nada, porque o nome não está no texto da linha — ficava num
// filtro à parte, que só acha quem sabe que ele existe.

export const semAcento = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** Tudo que vale procurar numa linha do registro, sem acento. quemFez: linha -> nome. */
export function textoBuscavel(r, quemFez = () => "") {
  const partes = [
    r?.acao,
    r?.texto,
    r?.motivo,
    (r?.detalhes || []).join(" "),
    r?.mesa ? `mesa ${r.mesa}` : "",
    quemFez(r),
  ];
  return semAcento(partes.filter(Boolean).join(" "));
}

/** A linha serve para o que foi digitado? Busca vazia serve para todas. */
export function combina(r, busca, quemFez) {
  const q = semAcento(String(busca || "").trim());
  return !q || textoBuscavel(r, quemFez).includes(q);
}

/**
 * Os pedaços escondidos da linha que combinam com o que foi procurado.
 *
 * "Encerrou a mesa" guarda a lista de itens em detalhes, que a tela não mostra. Procurar
 * "feijoada" trazia essa linha e a pessoa lia "Encerrou a mesa: R$ 40,90 · Pix", sem feijoada
 * nenhuma à vista, e achava que a busca estava errada. Mostrar o trecho que combinou explica.
 */
export function trechosQueCombinam(r, busca) {
  const q = semAcento(String(busca || "").trim());
  if (!q) return [];
  const visivel = semAcento([r?.acao, r?.texto, r?.motivo].filter(Boolean).join(" "));
  if (visivel.includes(q)) return [];
  return (r?.detalhes || []).filter((d) => semAcento(d).includes(q));
}
