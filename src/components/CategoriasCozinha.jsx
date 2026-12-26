// "O que a cozinha faz": as categorias que aparecem na Tela de Cozinha.
//
// Mora em configuracoes/cozinha, e a regra do banco só deixa a CONTA DA DONA gravar ali. O tablet
// da cozinha normalmente entra com conta de equipe: lá a marcação é recusada. Antes isso falhava
// calado — a marca voltava sozinha e ninguém sabia por quê. Agora o erro aparece e diz onde mudar.
import { useState } from "react";

export default function CategoriasCozinha({ categorias, escolhidas, vaiParaCozinha, aoSalvar }) {
  const [erro, setErro] = useState("");

  async function trocar(categoria, marcar) {
    setErro("");
    const marcadas = categorias.filter((x) => vaiParaCozinha(x));
    const lista = marcar ? [...marcadas.filter((x) => x !== categoria), categoria] : marcadas.filter((x) => x !== categoria);
    try {
      await aoSalvar(lista);
    } catch (e) {
      // Recusado pelo banco: a conta desta tela não é a da dona.
      const semPermissao = String(e?.code || "").includes("permission");
      setErro(
        semPermissao
          ? "Só a conta da dona muda isto. Entre com a conta da dona e mude em Configurações → Tela de Cozinha."
          : "Não deu para salvar agora. Veja a internet e tente de novo."
      );
    }
  }

  return (
    <>
      <div className="cozinha-lista">
        {categorias.map((c) => (
          <label key={c}>
            <input type="checkbox" checked={vaiParaCozinha(c)} onChange={(e) => trocar(c, e.target.checked)} />
            {c}
          </label>
        ))}
        {categorias.length === 0 && <p className="cozinha-aviso">Nenhuma categoria cadastrada ainda.</p>}
      </div>
      {erro && <p className="cozinha-erro">{erro}</p>}
      {!erro && escolhidas?.length === 0 && categorias.length > 0 && (
        <p className="cozinha-aviso">Nenhuma categoria marcada: a Tela de Cozinha vai ficar vazia.</p>
      )}
    </>
  );
}
