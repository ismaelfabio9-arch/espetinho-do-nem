import React, { useState } from "react";
import { formatarMoeda as fmt } from "../utils/texto";
import { horarioDaMesa, relatorioPorFuncionario, SEM_NOME } from "../utils/porFuncionario";

/**
 * O que cada funcionário fez no período.
 *
 * "Atendeu" e "recebeu" ficam em linhas separadas de propósito: quem cuida da mesa nem sempre é
 * quem fecha a conta, e juntar os dois num número só faria parecer que o dinheiro é de quem
 * atendeu. Mesa com dois garçons aparece nos dois, marcada, porque não dá para dividir o trabalho
 * entre eles — e inventar uma divisão seria pior que mostrar a dúvida.
 */
export default function PorFuncionario({ vendas, servicoPara, nomeDoAparelho }) {
  const lista = relatorioPorFuncionario(vendas, servicoPara, nomeDoAparelho);
  if (!lista.length) return null;
  return (
    <div className="relatorio-secao">
      <h2>Por funcionário</h2>
      <p className="relatorio-nota">
        Recebeu é quem fechou a conta. Atendeu é quem lançou na mesa. Nem sempre é a mesma pessoa.
      </p>
      {lista.map((p) => (
        <Pessoa key={p.nome} p={p} />
      ))}
    </div>
  );
}

function Pessoa({ p }) {
  const [abrir, setAbrir] = useState(false);
  const formas = Object.entries(p.formas).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  return (
    <div className="pf-pessoa">
      <div className="pf-topo">
        <h3>
          {p.nome === SEM_NOME ? "Sem nome no celular" : p.nome}
          {/* Nome de aparelho não é nome de gente: a tela diz de onde veio, para o dono não
              cobrar a taxa de um celular achando que é uma pessoa. */}
          {p.aparelho && <small> 📱 aparelho</small>}
        </h3>
        <strong>R$ {fmt(p.recebido)}</strong>
      </div>
      <p className="pf-sub">
        {p.contas > 0 ? `Recebeu em ${p.contas} ${p.contas === 1 ? "conta" : "contas"}` : "Não fechou nenhuma conta"}
        {p.mesas.length > 0 && ` · atendeu ${p.mesas.length} ${p.mesas.length === 1 ? "mesa" : "mesas"}`}
        {p.divididas > 0 && ` · ${p.divididas} com outro garçom`}
      </p>
      {/* Venda antiga não guardou o aparelho; o dono veio do registro. É dedução, e num relatório
          de dinheiro um palpite calado é pior que um buraco visível. */}
      {p.deduzidas > 0 && (
        <p className="pf-aviso">
          {p.deduzidas === p.contas ? "Essas contas" : `${p.deduzidas} dessas contas`} não guardaram quem fechou:
          foi encontrado no registro, pela mesa e pelo horário.
        </p>
      )}
      {/* Os 10% são do garçom, não da casa: cada um precisa ver quanto juntou. */}
      {p.servico > 0 && (
        <p className="pf-servico">
          Taxa de serviço <strong>R$ {fmt(p.servico)}</strong>
        </p>
      )}
      {formas.length > 0 && (
        <ul className="pf-formas">
          {formas.map(([forma, valor]) => (
            <li key={forma}>
              <span>{forma}</span>
              <strong>R$ {fmt(valor)}</strong>
            </li>
          ))}
        </ul>
      )}
      {p.nome === SEM_NOME && (
        <p className="pf-aviso">
          Vendas de antes deste controle, ou de celular onde ninguém digitou o nome. Não dá para
          saber de quem foram.
        </p>
      )}
      {p.mesas.length > 0 && (
        <>
          <button type="button" className="pf-ver" onClick={() => setAbrir(!abrir)}>
            {abrir ? "Esconder as mesas" : `Ver as ${p.mesas.length} ${p.mesas.length === 1 ? "mesa" : "mesas"}`}
          </button>
          {abrir && (
            <ul className="pf-mesas">
              {p.mesas.map((m, i) => (
                <li key={`${m.titulo}-${m.fechadaEm}-${i}`}>
                  <span>
                    {m.titulo}
                    <small>
                      {horarioDaMesa(m)}
                      {m.com.length > 0 && ` · junto com ${m.com.join(", ")}`}
                    </small>
                    {/* Mesa e horário não dizem o que foi lançado, que é a pergunta de quem
                        confere. Venda antiga pode não ter guardado item: aí não mostra linha. */}
                    {m.itens && <small className="pf-itens">{m.itens}</small>}
                  </span>
                  <strong>R$ {fmt(m.total)}</strong>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
