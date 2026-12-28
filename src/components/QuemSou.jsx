// "Você: Carol" — quem está lançando neste aparelho.
//
// Nem todo funcionário tem celular. Dois ou três revezam o mesmo aparelho, e o notebook do caixa
// passa pela mão de todo mundo. Sem isto, o pedido sai no nome de quem pegou o aparelho por
// último, e o relatório por funcionário vira ficção.
//
// Fica à vista na comanda de propósito: um nome errado em cima da tela alguém corrige; um nome
// errado escondido em Configurações ninguém percebe até o fim do mês.
import { useState } from "react";
import { salvarMeuNome, useMeuNome } from "../utils/quemSou";
import { contarMeuNome, useTenant } from "../tenant";
import { marcarRespondido } from "../utils/pedidoDeNome";
import { useAparelhos } from "../utils/quem";
import { useNomesDigitados } from "../utils/nomesDigitados";
import { nomesDaLoja } from "../utils/nomesDaLoja";
import { db } from "../firebase";
import { L } from "../loja";
import "./QuemSou.css";

export default function QuemSou() {
  const meu = useMeuNome();
  const [aberto, setAberto] = useState(false);
  const [outro, setOutro] = useState("");
  const { status, loja } = useTenant();
  const pronto = status === "ready";
  const aparelhos = useAparelhos(pronto ? db : null, pronto ? L() : []);
  const doRegistro = useNomesDigitados(pronto ? db : null, pronto ? L() : []);
  const nomes = nomesDaLoja({ aparelhos, loja, doRegistro: doRegistro?.nomes || {} });

  function escolher(nome) {
    const limpo = String(nome || "").trim();
    if (!limpo) return;
    salvarMeuNome(limpo);
    marcarRespondido();
    contarMeuNome();
    setAberto(false);
    setOutro("");
  }

  return (
    <>
      <button type="button" className="qs-chip" onClick={() => setAberto(true)}>
        <span className="qs-rotulo">Você</span>
        <strong>{meu || "quem é você?"}</strong>
        <span className="qs-trocar">trocar</span>
      </button>

      {aberto && (
        <div className="qs-fundo" role="dialog" aria-modal="true" aria-label="Quem está lançando" onClick={() => setAberto(false)}>
          <div className="qs-caixa" onClick={(e) => e.stopPropagation()}>
            <h2>Quem está lançando?</h2>
            <p>O pedido vai sair com este nome. Quem pegar o aparelho depois troca aqui.</p>
            {nomes.length > 0 && (
              <div className="qs-nomes">
                {nomes.map((n) => (
                  <button type="button" key={n} className={n === meu ? "qs-nome escolhido" : "qs-nome"} onClick={() => escolher(n)}>
                    {n}
                  </button>
                ))}
              </div>
            )}
            <form
              className="qs-outro"
              onSubmit={(e) => {
                e.preventDefault();
                escolher(outro);
              }}
            >
              <input
                type="text"
                maxLength={20}
                autoComplete="off"
                placeholder="Outro nome"
                value={outro}
                onChange={(e) => setOutro(e.target.value)}
              />
              <button type="submit" disabled={!outro.trim()}>Usar</button>
            </form>
            <button type="button" className="qs-fechar" onClick={() => setAberto(false)}>Fechar</button>
          </div>
        </div>
      )}
    </>
  );
}
