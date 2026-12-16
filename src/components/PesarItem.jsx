/**
 * Self-service (vendido por quilo): pergunta quanto pesou e calcula o valor.
 * Aceita "1,14" (kg) ou "1140" (gramas: acima de 20 vira gramas).
 */
import { useState } from "react";
import "../styles/PesarItem.css";

const brl = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** "1,14" → 1.14 kg; "1140" ou "1140 g" → 1.14 kg. */
export function lerPeso(txt) {
  const t = String(txt || "").trim().toLowerCase();
  const n = Number(t.replace(/[^\d,.]/g, "").replace(/\.(?=\d{3}\b)/g, "").replace(",", "."));
  if (!(n > 0)) return 0;
  const gramas = /g\b/.test(t) && !/kg/.test(t);
  return Math.round((gramas || n > 20 ? n / 1000 : n) * 1000) / 1000;
}
export const textoKg = (kg) => `${kg.toFixed(3).replace(".", ",")} kg`;

/** Linha do pedido de um item pesado: nome com o peso (pesos iguais somam na mesma linha). */
export function linhaPesada(item, kg) {
  const valor = Math.round(Number(item.preco || 0) * kg * 100) / 100;
  return { produtoId: item.id, nome: `${item.nome} · ${textoKg(kg)}`, nomeBase: item.nome, preco: valor, qtd: 1, pesoKg: kg, precoKg: Number(item.preco || 0) };
}

export default function PesarItem({ item, onConfirmar, onFechar }) {
  const [peso, setPeso] = useState("");
  const kg = lerPeso(peso);
  const valor = Math.round(Number(item.preco || 0) * kg * 100) / 100;
  const ok = kg > 0 && kg <= 50;
  return (
    <div className="pesar-fundo" role="dialog" aria-modal="true" aria-label={`Peso de ${item.nome}`} onClick={onFechar}>
      <form
        className="pesar-caixa"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          if (ok) onConfirmar(kg);
        }}
      >
        <div className="pesar-topo">
          <div>
            <h2>{item.nome}</h2>
            <small>{brl(item.preco)} o quilo</small>
          </div>
          <button type="button" className="pesar-x" aria-label="Fechar" onClick={onFechar}>✕</button>
        </div>
        <label className="pesar-campo">
          <span>Quanto pesou na balança?</span>
          <div>
            <input autoFocus inputMode="decimal" placeholder="0,000" value={peso} onChange={(e) => setPeso(e.target.value)} aria-label="Peso em quilos" />
            <b>kg</b>
          </div>
          <small>Ex.: 1,14 para 1 quilo e 140 gramas. Também pode escrever em gramas: 450.</small>
        </label>
        <div className={`pesar-total${ok ? "" : " vazio"}`}>
          {ok ? (
            <>
              <span>{textoKg(kg)} × {brl(item.preco)}</span>
              <strong>{brl(valor)}</strong>
            </>
          ) : (
            <span>{kg > 50 ? "Confira o peso." : "Digite o peso para ver o valor."}</span>
          )}
        </div>
        <div className="pesar-botoes">
          <button type="button" className="pesar-cancelar" onClick={onFechar}>Cancelar</button>
          <button type="submit" className="pesar-ok" disabled={!ok}>Adicionar {ok ? brl(valor) : ""}</button>
        </div>
      </form>
    </div>
  );
}

/** "12,50" → 12.5 (aceita "R$ 12,50" e "1.200,00"). */
export function lerValor(txt) {
  const t = String(txt || "").replace(/[^\d,.]/g, "");
  const n = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
  return n > 0 ? Math.round(n * 100) / 100 : 0;
}

/** Linha do pedido de um item de preço a consultar: o valor combinado vai no nome (valores iguais somam na mesma linha). */
export function linhaComPreco(item, valor) {
  return { produtoId: item.id, nome: `${item.nome} · ${brl(valor)}`, nomeBase: item.nome, preco: valor, qtd: 1 };
}

/** Produto de preço a consultar: o garçom digita quanto vai cobrar antes de pôr no pedido. */
export function PrecoNaHora({ item, onConfirmar, onFechar }) {
  const [txt, setTxt] = useState("");
  const valor = lerValor(txt);
  const ok = valor > 0 && valor <= 100000;
  return (
    <div className="pesar-fundo" role="dialog" aria-modal="true" aria-label={`Preço de ${item.nome}`} onClick={onFechar}>
      <form
        className="pesar-caixa"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          if (ok) onConfirmar(valor);
        }}
      >
        <div className="pesar-topo">
          <div>
            <h2>{item.nome}</h2>
            <small>Preço a consultar</small>
          </div>
          <button type="button" className="pesar-x" aria-label="Fechar" onClick={onFechar}>✕</button>
        </div>
        <label className="pesar-campo">
          <span>Quanto vai cobrar?</span>
          <div>
            <b>R$</b>
            <input autoFocus inputMode="decimal" placeholder="0,00" value={txt} onChange={(e) => setTxt(e.target.value)} aria-label="Preço em reais" />
          </div>
          <small>O preço que você combinou com o cliente, só desta vez.</small>
        </label>
        <div className="pesar-botoes">
          <button type="button" className="pesar-cancelar" onClick={onFechar}>Cancelar</button>
          <button type="submit" className="pesar-ok" disabled={!ok}>Adicionar {ok ? brl(valor) : ""}</button>
        </div>
      </form>
    </div>
  );
}

/**
 * Linha com o valor trocado na hora. O que saiu do prato fica escrito no nome (vai na comanda da
 * cozinha e na conta), e o preço passa a ser o que o funcionário combinou.
 */
export function linhaAjustada(item, valor, nota) {
  const base = item.nomeBase || item.nome;
  const marca = String(nota || "").trim() || brl(valor);
  return { ...item, nome: `${base} · ${marca}`, nomeBase: base, preco: valor, valorTrocado: true };
}

/**
 * Trocar o valor de uma linha do pedido.
 *
 * Serve para o prato que vem com algo incluso e o cliente não quer: tira o item, o valor cai, e
 * quem está atendendo diz quanto vai ficar. A nota ("sem a coca") sai na comanda, para a cozinha
 * não mandar o que foi tirado.
 */
export function TrocarValor({ item, onConfirmar, onFechar }) {
  const atual = Number(item.preco || 0);
  const [txt, setTxt] = useState("");
  const [nota, setNota] = useState("");
  const valor = lerValor(txt);
  const ok = valor > 0 && valor <= 100000;
  const base = item.nomeBase || item.nome;
  return (
    <div className="pesar-fundo" role="dialog" aria-modal="true" aria-label={`Valor de ${base}`} onClick={onFechar}>
      <form
        className="pesar-caixa"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          if (ok) onConfirmar(valor, nota);
        }}
      >
        <div className="pesar-topo">
          <div>
            <h2>{base}</h2>
            <small>Hoje está {brl(atual)}</small>
          </div>
          <button type="button" className="pesar-x" aria-label="Fechar" onClick={onFechar}>✕</button>
        </div>
        <label className="pesar-campo">
          <span>Quanto vai ficar?</span>
          <div>
            <b>R$</b>
            <input autoFocus inputMode="decimal" placeholder="0,00" value={txt} onChange={(e) => setTxt(e.target.value)} aria-label="Novo valor em reais" />
          </div>
          <small>Só nesta linha do pedido. O preço do cardápio continua o mesmo.</small>
        </label>
        <label className="pesar-campo">
          <span>O que mudou? (sai na comanda)</span>
          <div>
            <input
              placeholder="sem a coca"
              value={nota}
              maxLength={40}
              onChange={(e) => setNota(e.target.value)}
              aria-label="O que mudou no prato"
            />
          </div>
          <small>A cozinha lê isto na comanda e não manda o que o cliente tirou.</small>
        </label>
        <div className="pesar-botoes">
          <button type="button" className="pesar-cancelar" onClick={onFechar}>Cancelar</button>
          <button type="submit" className="pesar-ok" disabled={!ok}>Trocar para {ok ? brl(valor) : ""}</button>
        </div>
      </form>
    </div>
  );
}
