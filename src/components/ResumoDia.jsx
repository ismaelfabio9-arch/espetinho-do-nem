// Resumo do dia (aparece ao encerrar o dia, na loja que liga "resumo-no-fechamento"): total vendido, pedidos,
// mesas, balcão, ticket médio, os mais vendidos e como pagaram. Imprimir, mandar no WhatsApp e fechar.
import { gerarResumoDiaHTML, imprimir } from "../utils/print";
import { useConfigImpressora } from "../hooks/useConfigImpressora";
import { propsWhatsEquipe, useAppWhats } from "../utils/contato";
import { qtdPedidos } from "../utils/tipoVenda";
import "./ResumoDia.css";
import { contarTaxa } from "../utils/contagemTaxas";
import { contagem, pctTexto } from "./LinhasTaxas";


const R = (v) => `R$ ${Number(v || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const nomeProduto = (item) => item.nomeBase || String(item.nome || "").split(" — ")[0];
const qtd = (i) => Number(i.qtd || i.quantidade || 0);

/** Monta o resumo a partir das vendas do dia (vendasDia). */
export function calcularResumoDia(vendas) {
  const total = vendas.reduce((s, v) => s + Number(v.total || 0), 0);
  const itens = vendas.reduce((s, v) => s + (Number(v.totalItens) || (v.itens || []).reduce((t, i) => t + qtd(i), 0)), 0);
  const mesas = vendas.filter((v) => v.origem === "mesa" || v.mesa).length;
  // Balcão acumulado: um registro com várias viagens conta como cada viagem.
  const pedidos = vendas.reduce((s, v) => s + qtdPedidos(v), 0);
  const produtos = {};
  vendas.forEach((v) =>
    (v.itens || []).forEach((i) => {
      const n = nomeProduto(i);
      produtos[n] = produtos[n] || { nome: n, qtd: 0, total: 0 };
      produtos[n].qtd += qtd(i);
      produtos[n].total += Number(i.preco || 0) * qtd(i);
    })
  );
  // Descontos dados nas contas (mesa): quantos e quanto deixou de entrar.
  // Conta inteira dada pela casa. Fica fora do total vendido (a venda foi gravada com total zero),
  // então sem esta linha o dia não dizia em lugar nenhum quanto foi dado. É outra coisa da cortesia
  // de item, que vem do registro em "mexido": aquela é um prato, esta é a conta da mesa.
  const contasDadas = vendas.filter((v) => Number(v.cortesia) > 0);
  const cortesiasConta = { qtd: contasDadas.length, valor: Math.round(contasDadas.reduce((s2, v) => s2 + Number(v.cortesia), 0) * 100) / 100 };
  // Fiado: foi vendido e está no total, mas o dinheiro não entrou. A dona precisa ver isso no dia.
  const saiuFiado = vendas.filter((v) => v.fiado && v.fiado.pago === false);
  const fiado = { qtd: saiuFiado.length, valor: Math.round(saiuFiado.reduce((s2, v) => s2 + Number(v.total || 0), 0) * 100) / 100 };
  const comDesconto = vendas.filter((v) => Number(v.desconto) > 0);
  const descontos = { qtd: comDesconto.length, valor: Math.round(comDesconto.reduce((s, v) => s + Number(v.desconto), 0) * 100) / 100 };
  // Taxa de serviço e cover: entram no total vendido, mas NÃO são faturamento da casa. Os 10% são
  // do garçom, e o cover costuma ser do músico. Separados aqui para a dona saber o que é dela.
  // Quem pagou e quem não pagou: a dona precisa saber quantas contas tiraram os 10%, porque isso é
  // dinheiro que o garçom deixou de receber, e quantas tiraram o cover.
  const servico = contarTaxa(vendas, "taxaServico", "servicoDevido", "taxaServicoPct");
  const cover = contarTaxa(vendas, "cover", "coverDevido");
  const consumo = Math.round((total - servico.valor - cover.valor) * 100) / 100;
  const formas = {};
  vendas.forEach((v) => {
    const lista = Array.isArray(v.pagamentos) && v.pagamentos.length ? v.pagamentos : [{ forma: v.formaPagamento || "Não informado", valor: Number(v.total || 0) }];
    lista.forEach((p) => {
      const f = p.forma || "Não informado";
      formas[f] = (formas[f] || 0) + Number(p.valor || 0);
    });
  });
  // Cada mesa / pedido do dia, na ordem em que abriu: o que pediu, quanto deu e como pagou.
  const hora = (iso) => (iso ? new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "");
  const mesasDia = vendas
    .map((v) => {
      const inicio = v.abertaEm || v.criadoEm || v.finalizadoEm || v.fechadaEm || "";
      const fim = v.fechadaEm || v.finalizadoEm || "";
      const lista = Array.isArray(v.pagamentos) && v.pagamentos.length ? v.pagamentos.map((p) => p.forma).filter(Boolean) : [v.formaPagamento].filter(Boolean);
      return {
        ordem: Date.parse(inicio) || 0,
        loja: v._loja || "",
        titulo: v.acumulado ? `Balcão · ${qtdPedidos(v)} ${qtdPedidos(v) === 1 ? "viagem" : "viagens"}` : v.titulo && !/^(pedido viagem|para viagem)$/i.test(v.titulo) ? v.titulo : v.mesa ? `Mesa ${v.mesa}` : v.origem === "entrega" ? "Entrega" : "Balcão",
        cliente: v.cliente && !String(v.titulo || "").includes(v.cliente) ? v.cliente : "",
        de: hora(inicio),
        ate: hora(fim),
        forma: [...new Set(lista)].join(" + "),
        total: Math.round(Number(v.total || 0) * 100) / 100,
        itens: (v.itens || []).map((i) => ({ qtd: qtd(i), nome: nomeProduto(i), valor: Math.round(Number(i.preco || 0) * qtd(i) * 100) / 100 })).filter((i) => i.qtd),
      };
    })
    .sort((a, b) => a.ordem - b.ordem);
  const horas = vendas.flatMap((v) => [v.abertaEm, v.finalizadoEm, v.fechadaEm].filter(Boolean)).map((h) => Date.parse(h)).filter(Number.isFinite).sort((a, b) => a - b);
  return {
    data: new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit" }),
    de: horas.length ? new Date(horas[0]).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "",
    ate: horas.length ? new Date(horas[horas.length - 1]).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "",
    total: Math.round(total * 100) / 100,
    pedidos,
    itens,
    mesas,
    balcao: pedidos - mesas,
    ticket: pedidos ? Math.round((total / pedidos) * 100) / 100 : 0,
    produtos: Object.values(produtos).sort((a, b) => b.total - a.total || b.qtd - a.qtd),
    mesasDia,
    descontos,
    cortesiasConta,
    fiado,
    servico,
    cover,
    consumo,
    formas: Object.entries(formas).map(([forma, valor]) => ({ forma, valor: Math.round(valor * 100) / 100 })).sort((a, b) => b.valor - a.valor),
  };
}

function textoResumo(r, loja) {
  return [
    `*Resumo do dia${loja ? ` · ${loja}` : ""}*`,
    `${r.data}${r.de ? ` · das ${r.de} às ${r.ate}` : ""}`,
    "",
    `Total vendido: *${R(r.total)}*`,
    `${r.pedidos} pedidos · ${r.itens} itens · ticket médio ${R(r.ticket)}`,
    `Mesas: ${r.mesas} · Balcão/viagem: ${r.balcao}`,
    ...(r.lojas && r.lojas.length ? ["", "*Por loja*", ...r.lojas.map((l) => `${l.nome}: ${R(l.total)} (${l.pedidos} pedidos)`)] : []),
    "",
    "*Mais vendidos*",
    ...r.produtos.slice(0, 10).map((p, k) => `${k + 1}. ${p.nome}: ${p.qtd}× · ${R(p.total)}`),
    "",
    "*Como pagaram*",
    ...r.formas.map((f) => `${f.forma}: ${R(f.valor)}`),
    // O que a dona precisa ver mesmo recebendo só o texto no WhatsApp.
    ...(r.cortesiasConta?.qtd > 0 ? ["", `Contas dadas pela casa: ${r.cortesiasConta.qtd} · ${R(r.cortesiasConta.valor)} (fora do total vendido)`] : []),
    ...(r.fiado?.qtd > 0 ? [`Saiu fiado: ${r.fiado.qtd} · ${R(r.fiado.valor)} (está no total, mas ainda não entrou)`] : []),
  ].join("\n");
}

// rotulo: o texto de cima ("Dia encerrado"; no Painel do Dono, "Fechamento"). nomeImpressao: nome no topo do cupom
// (no Painel do Dono, a loja escolhida ou "Loja 1 + Loja 2").
export default function ResumoDia({ resumo: r, loja = "", onFechar, rotulo = "Dia encerrado", nomeImpressao = "", onImprimir = null }) {
  const appWhats = useAppWhats();
  const configImpressora = useConfigImpressora();
  const maior = Math.max(1, ...r.produtos.map((p) => p.total));
  function imprimirResumo() {
    if (onImprimir) return onImprimir();
    const cfg = nomeImpressao ? { ...configImpressora, nomeEstabelecimento: nomeImpressao, endereco: "", telefone: "" } : configImpressora;
    imprimir(gerarResumoDiaHTML(r, cfg), configImpressora?.larguraPapel || "58mm", { destino: "salao" });
  }
  return (
    <div className="rd-fundo" role="dialog" aria-modal="true" aria-label="Resumo do dia">
      <div className="rd">
        <div className="rd-cab">
          <small>{rotulo} · {r.data}{r.de ? ` · das ${r.de} às ${r.ate}` : ""}</small>
          <h1>Resumo do dia</h1>
          {loja && rotulo !== "Dia encerrado" && <small>{loja}</small>}
        </div>
        <div className="rd-card rd-big">
          <small>Total vendido</small>
          <b>{R(r.total)}</b>
          <span>{r.itens} {r.itens === 1 ? "item" : "itens"} em {r.pedidos} {r.pedidos === 1 ? "pedido" : "pedidos"}</span>
        </div>
        <div className="rd-tres">
          <div><small>Mesas atendidas</small><b>{r.mesas}</b></div>
          <div><small>Balcão / viagem</small><b>{r.balcao}</b></div>
          <div><small>Ticket médio</small><b>{R(r.ticket)}</b></div>
        </div>
        {r.lojas && r.lojas.length > 0 && (
          <div className="rd-card rd-formas">
            <h3>Por loja</h3>
            {r.lojas.map((l) => (
              <div key={l.nome} className="rd-fp"><span>{l.nome} · {l.pedidos} {l.pedidos === 1 ? "pedido" : "pedidos"}</span><b>{R(l.total)}</b></div>
            ))}
          </div>
        )}
        {r.fechadasNoEncerramento > 0 && (
          <p className="rd-aviso">{r.fechadasNoEncerramento} {r.fechadasNoEncerramento === 1 ? "mesa aberta foi fechada" : "mesas abertas foram fechadas"} no encerramento.</p>
        )}
        <div className="rd-card rd-mais">
          <h3>Mais vendidos</h3>
          {r.produtos.length === 0 && <p className="rd-vazio">Nenhuma venda hoje.</p>}
          {r.produtos.slice(0, 15).map((p, k) => (
            <div key={p.nome} className="rd-lin">
              <span className="rd-n">{k + 1}</span>
              <div className="rd-nm">
                {p.nome}
                <div className="rd-bar"><i style={{ width: `${Math.max(3, (p.total / maior) * 100)}%` }} /></div>
              </div>
              <span className="rd-q">{p.qtd}×</span>
              <b>{R(p.total)}</b>
            </div>
          ))}
        </div>
        {r.formas.length > 0 && (
          <div className="rd-card rd-formas">
            <h3>Formas de pagamento</h3>
            {r.formas.map((f) => (
              <div key={f.forma} className="rd-fp"><span>{f.forma}</span><b>{R(f.valor)}</b></div>
            ))}
          </div>
        )}
        {r.gaveta && (
          <div className="rd-card rd-formas">
            <h3>Gaveta</h3>
            <div className="rd-fp"><span>Abriu com</span><b>{R(r.gaveta.inicial)}</b></div>
            <div className="rd-fp"><span>Vendas em dinheiro</span><b>{R(r.gaveta.dinheiro)}</b></div>
            {(r.gaveta.movimentos || []).map((m, k) => (
              <div key={k} className="rd-fp"><span>{m.tipo === "sangria" ? "Sangria" : "Reforço"}{m.motivo ? ` (${m.motivo})` : ""}</span><b>{m.tipo === "sangria" ? "− " : "+ "}{R(m.valor)}</b></div>
            ))}
            <div className="rd-fp"><span>Tinha na gaveta</span><b>{R(r.gaveta.esperado)}</b></div>
            {r.donaTirou > 0 && <div className="rd-fp"><span>Dona tirou</span><b>{R(r.donaTirou)}</b></div>}
            {r.paraCaixaLoja > 0 && <div className="rd-fp"><span>Foi para o caixa do mês</span><b>{R(r.paraCaixaLoja)}</b></div>}
            {typeof r.ficaNoCaixa === "number" && <div className="rd-fp"><span>Ficou na gaveta</span><b>{R(r.ficaNoCaixa)}</b></div>}
          </div>
        )}
        {(r.saidas || []).length > 0 && (
          <div className="rd-card rd-formas">
            <h3>Saída de alimento</h3>
            {r.saidas.map((x, k) => (
              <div key={k} className="rd-fp"><span>{x.texto}{x.motivo ? ` · ${x.motivo.toLowerCase()}` : ""}</span><b>{x.qtd || R(x.valor)}</b></div>
            ))}
            <div className="rd-fp"><span>Perdido</span><b>{R(r.saidasTotal)}</b></div>
          </div>
        )}
        {(r.acabou || []).length > 0 && (
          <div className="rd-card rd-formas">
            <h3>Acabou</h3>
            {r.acabou.map((a, k) => (
              <div key={k} className="rd-fp"><span>{a.nome}</span><b>{a.em ? new Date(a.em).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : ""}</b></div>
            ))}
          </div>
        )}
        {(r.mexido && (r.mexido.tirados || r.mexido.saiuDiferente || r.mexido.cortesias)) || r.descontos?.qtd || r.cortesiasConta?.qtd || r.fiado?.qtd ? (
          <div className="rd-card rd-formas">
            <h3>Nas comandas</h3>
            {r.mexido?.tirados > 0 && <div className="rd-fp"><span>Itens tirados ({r.mexido.tirados})</span><b>{R(r.mexido.tiradosValor)}</b></div>}
            {r.mexido?.saiuDiferente > 0 && <div className="rd-fp"><span>Saiu diferente</span><b>{r.mexido.saiuDiferente}</b></div>}
            {r.mexido?.cortesias > 0 && <div className="rd-fp"><span>Cortesias ({r.mexido.cortesias})</span><b>{R(r.mexido.cortesiasValor)}</b></div>}
            {r.descontos?.qtd > 0 && <div className="rd-fp"><span>Descontos ({r.descontos.qtd})</span><b>{R(r.descontos.valor)}</b></div>}
            {r.cortesiasConta?.qtd > 0 && <div className="rd-fp"><span>Contas dadas pela casa ({r.cortesiasConta.qtd})<small>fora do total vendido</small></span><b>{R(r.cortesiasConta.valor)}</b></div>}
            {r.fiado?.qtd > 0 && <div className="rd-fp"><span>Saiu fiado ({r.fiado.qtd})<small>está no total, mas ainda não entrou</small></span><b>{R(r.fiado.valor)}</b></div>}
            {(r.servico?.valor > 0 || r.servico?.naoPagaram > 0) && (
              <div className="rd-fp"><span>Taxa de serviço{r.servico.pct ? ` (${pctTexto(r.servico.pct)}%)` : ""} · do garçom<small>{contagem(r.servico)}</small></span><b>{R(r.servico.valor)}</b></div>
            )}
            {(r.cover?.valor > 0 || r.cover?.naoPagaram > 0) && (
              <div className="rd-fp"><span>Cover · do músico<small>{contagem(r.cover)}</small></span><b>{R(r.cover.valor)}</b></div>
            )}
            {(r.servico?.valor > 0 || r.cover?.valor > 0) && <div className="rd-fp"><span>Fica com a casa</span><b>{R(r.consumo)}</b></div>}
          </div>
        ) : null}
        {(r.mesasDia || []).length > 0 && (
          <div className="rd-card rd-formas rd-mesas">
            <h3>Mesas e pedidos do dia ({r.mesasDia.length})</h3>
            {r.mesasDia.map((m, k) => (
              <div key={k} className="rd-mesa">
                <div className="rd-fp">
                  <span>
                    <b>{m.loja ? `${m.loja} · ` : ""}{m.titulo}</b>
                    {m.cliente ? ` · ${m.cliente}` : ""}
                    <small>{m.de}{m.ate && m.ate !== m.de ? ` às ${m.ate}` : ""}{m.forma ? ` · ${m.forma}` : ""}</small>
                  </span>
                  <b>{R(m.total)}</b>
                </div>
                {m.itens.map((i, j) => (
                  <div key={j} className="rd-mesa-item"><span>{i.qtd}× {i.nome}</span><span>{R(i.valor)}</span></div>
                ))}
              </div>
            ))}
          </div>
        )}
        {(r.aconteceu || []).length > 0 && (
          <div className="rd-card rd-formas rd-mesas">
            <h3>O que aconteceu na loja ({r.aconteceu.length})</h3>
            {r.aconteceu.map((a, k) => (
              <div key={k} className="rd-mesa">
                <div className="rd-fp">
                  <span>
                    <b>{a.hora ? `${a.hora} · ` : ""}{a.loja ? `${a.loja} · ` : ""}{a.acao}</b>
                    <small>{[a.texto, a.mesa ? `Mesa ${a.mesa}` : "", a.motivo, a.por ? `por ${a.por}` : ""].filter(Boolean).join(" · ")}</small>
                  </span>
                  {a.valor ? <b>{R(Math.abs(a.valor))}</b> : <span />}
                </div>
              </div>
            ))}
          </div>
        )}
        <div className="rd-bt">
          <button type="button" onClick={imprimirResumo}>Imprimir</button>
          <a className="w" {...propsWhatsEquipe("", textoResumo(r, loja), appWhats)}>WhatsApp</a>
          <button type="button" className="v" onClick={onFechar}>OK, fechar</button>
        </div>
      </div>
    </div>
  );
}
