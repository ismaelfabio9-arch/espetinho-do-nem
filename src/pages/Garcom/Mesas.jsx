import { L, MULTI } from "../../loja";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useRecurso } from "../../recursos";
import {
  collection,
  onSnapshot,
  doc,
  setDoc,
  getDocs,
  writeBatch,
} from "../../firestore";
import { db } from "../../firebase";
import { formatarMoeda } from "../../utils/texto";
import { valorDoDesconto } from "../../utils/itensMesa";
import { contaDaMesa } from "../../utils/taxasMesa";
import { useServicoCover } from "../../utils/useServicoCover";
import { registrar } from "../../utils/registro";
import { avisarErro } from "../../utils/aviso";
import "../../styles/Garcom/Mesas.css";

const TOTAL_MESAS = 15;

/** Garante que toda mesa 1..15 tenha posicao/posicaoOriginal salvos no Firebase. */
async function garantirPosicoesMesas() {
  const snapshot = await getDocs(collection(db, ...L(), "mesas"));
  const existentes = {};
  snapshot.docs.forEach((d) => {
    existentes[d.id] = d.data();
  });

  const batch = writeBatch(db);
  let precisaSalvar = false;

  for (let numero = 1; numero <= TOTAL_MESAS; numero++) {
    const dados = existentes[String(numero)];
    if (!dados || typeof dados.posicao !== "number") {
      precisaSalvar = true;
      batch.set(
        doc(db, ...L(), "mesas", String(numero)),
        {
          numero,
          posicao: numero - 1,
          posicaoOriginal: numero - 1,
        },
        { merge: true }
      );
    }
  }

  if (precisaSalvar) await batch.commit();
}

function Mesas() {
  const [dadosMesas, setDadosMesas] = useState({}); // { numero: { cliente, posicao, posicaoOriginal, desconto, pessoas, semServico, semCover } }
  const servicoCover = useServicoCover();
  const [pedidosPorMesa, setPedidosPorMesa] = useState({});
  const [modalCliente, setModalCliente] = useState(null);
  const [nomeCliente, setNomeCliente] = useState("");
  const [modoOrganizar, setModoOrganizar] = useState(false);
  const [arrastando, setArrastando] = useState(null); // numero da mesa sendo arrastada
  const [sobreNumero, setSobreNumero] = useState(null);
  const [posicaoArraste, setPosicaoArraste] = useState({ x: 0, y: 0 });
  const [adicionandoMesa, setAdicionandoMesa] = useState(false);
  const [pedidosViagem, setPedidosViagem] = useState({ count: 0, total: 0 });
  const viagemLigado = useRecurso("viagem");
  const atendenteLigado = useRecurso("atendente-mesa");

  const gridRef = useRef(null);
  const origemRef = useRef({ x: 0, y: 0, width: 0, height: 0 });
  const elementoArrastadoRef = useRef(null);
  const totalMesasRef = useRef(TOTAL_MESAS);

  useEffect(() => {
    garantirPosicoesMesas().catch((erro) =>
      console.error("Erro ao inicializar posicoes das mesas:", erro)
    );

    const cancelarMesas = onSnapshot(collection(db, ...L(), "mesas"), (snapshot) => {
      const dados = {};
      snapshot.docs.forEach((documento) => {
        const info = documento.data();
        dados[documento.id] = {
          cliente: info.cliente || "",
          // O que muda a conta: sem isto o cartão mostrava só o consumo cru, e o garçom via um
          // número diferente do que ia cobrar.
          desconto: info.desconto?.valor > 0 ? info.desconto : null,
          pessoas: Math.max(0, Math.floor(Number(info.pessoas) || 0)),
          semServico: info.semServico === true,
          semCover: info.semCover === true,
          posicao:
            typeof info.posicao === "number"
              ? info.posicao
              : Number(documento.id) - 1,
          posicaoOriginal:
            typeof info.posicaoOriginal === "number"
              ? info.posicaoOriginal
              : Number(documento.id) - 1,
        };
      });
      setDadosMesas(dados);

      const maiorNumero = Object.keys(dados).reduce(
        (max, numero) => Math.max(max, Number(numero)),
        TOTAL_MESAS
      );
      totalMesasRef.current = maiorNumero;
    });

    const cancelarPedidos = onSnapshot(collection(db, ...L(), "pedidos"), (snapshot) => {
      const pedidos = snapshot.docs.map((documento) => ({
        id: documento.id,
        ...documento.data(),
      }));

      const resultado = {};

      for (let i = 1; i <= totalMesasRef.current; i++) {
        const pedidosMesa = pedidos.filter(
          (pedido) => pedido.tipo === "mesa" && Number(pedido.mesa) === i
        );

        const total = pedidosMesa.reduce(
          (soma, pedido) => soma + Number(pedido.total || 0),
          0
        );

        const totalItens = pedidosMesa.reduce(
          (soma, pedido) => soma + Number(pedido.totalItens || 0),
          0
        );

        // Quem está atendendo a mesa: o nome vai carimbado em cada pedido (porNome). Na ordem em
        // que apareceram, então o primeiro é quem abriu a mesa - o responsável por ela.
        const atendentes = [...new Set(pedidosMesa.map((x) => String(x.porNome || "").trim()).filter(Boolean))];

        resultado[i] = {
          status: pedidosMesa.length > 0 ? "aberta" : "livre",
          total,
          totalItens,
          atendentes,
        };
      }

      setPedidosPorMesa(resultado);

      const abertosViagem = pedidos.filter(
        (p) => (p.tipo === "viagem" || p.tipo === "entrega") && p.status === "aberto" && !p.acumulado
      );
      setPedidosViagem({
        count: abertosViagem.length,
        total: abertosViagem.reduce((s, p) => s + Number(p.total || 0), 0),
      });
    });

    return () => {
      cancelarPedidos();
      cancelarMesas();
    };
  }, []);

  const totalMesas = Object.keys(dadosMesas).reduce(
    (max, numero) => Math.max(max, Number(numero)),
    TOTAL_MESAS
  );

  /** A conta de verdade da mesa: consumo, menos desconto, mais os 10% e o cover. */
  function contaDe(numero) {
    const m = dadosMesas[numero] || {};
    const consumoCru = pedidosPorMesa[numero]?.total || 0;
    const consumo = Math.round((consumoCru - valorDoDesconto(m.desconto, consumoCru)) * 100) / 100;
    return contaDaMesa({ base: consumo, taxas: servicoCover, pessoas: m.pessoas, semServico: m.semServico, semCover: m.semCover });
  }

  /** Liga e desliga os 10% sem entrar na mesa: o garçom faz na lista, de pé, ao lado do cliente. */
  async function alternarServico(e, numero) {
    e.preventDefault();
    e.stopPropagation();
    const fora = dadosMesas[numero]?.semServico === true;
    try {
      await setDoc(doc(db, ...L(), "mesas", String(numero)), { semServico: !fora }, { merge: true });
      registrar({ area: "dinheiro", acao: fora ? "Pôs os 10% na conta" : "Tirou os 10% da conta", mesa: numero, texto: `Mesa ${numero}` });
    } catch (erro) {
      // O onSnapshot devolve o valor de verdade: a tela não fica mentindo que salvou.
    }
  }

  const mesas = Array.from({ length: totalMesas }, (_, i) => i + 1).map((numero) => {
    const conta = contaDe(numero);
    return {
      numero,
      cliente: dadosMesas[numero]?.cliente || "",
      posicao: dadosMesas[numero]?.posicao ?? numero - 1,
      status: pedidosPorMesa[numero]?.status || "livre",
      total: conta.total,
      servico: conta.servico,
      semServico: dadosMesas[numero]?.semServico === true,
      totalItens: pedidosPorMesa[numero]?.totalItens || 0,
    };
  });

  const mesasOrdenadas = [...mesas].sort((a, b) => a.posicao - b.posicao);

  async function adicionarMesa() {
    if (adicionandoMesa) return;
    setAdicionandoMesa(true);

    try {
      const novoNumero = totalMesas + 1;
      const maiorPosicao = mesas.reduce(
        (max, mesa) => Math.max(max, mesa.posicao),
        -1
      );

      await setDoc(
        doc(db, ...L(), "mesas", String(novoNumero)),
        {
          numero: novoNumero,
          posicao: maiorPosicao + 1,
          posicaoOriginal: maiorPosicao + 1,
        },
        { merge: true }
      );
    } catch (erro) {
      console.error("Erro ao adicionar mesa:", erro);
    } finally {
      setAdicionandoMesa(false);
    }
  }

  function abrirModalCliente(e, mesa) {
    e.preventDefault();
    e.stopPropagation();

    setModalCliente(mesa.numero);
    setNomeCliente(mesa.cliente || "");
  }

  async function salvarNomeCliente() {
    try {
      if (!modalCliente) return;

      await setDoc(
        doc(db, ...L(), "mesas", String(modalCliente)),
        {
          numero: modalCliente,
          cliente: nomeCliente.trim(),
        },
        { merge: true }
      );

      setModalCliente(null);
      setNomeCliente("");
    } catch {
      avisarErro("Não foi possível salvar o nome. Confira a internet e tente de novo.");
    }
  }

  async function trocarPosicoes(numeroA, numeroB) {
    try {
      if (numeroA === numeroB) return;

      const posA = dadosMesas[numeroA]?.posicao ?? numeroA - 1;
      const posB = dadosMesas[numeroB]?.posicao ?? numeroB - 1;

      const batch = writeBatch(db);
      batch.update(doc(db, ...L(), "mesas", String(numeroA)), { posicao: posB });
      batch.update(doc(db, ...L(), "mesas", String(numeroB)), { posicao: posA });
      await batch.commit();
    } catch {
      avisarErro("Não foi possível mudar as mesas de lugar. Confira a internet.");
    }
  }

  // Drag via Pointer Events: funciona igual em mouse e touch, sem depender
  // da API HTML5 de drag-and-drop (que tem suporte ruim em navegadores mobile).
  function aoPressionar(e, mesa) {
    if (!modoOrganizar) return;

    const alvo = e.currentTarget;
    alvo.setPointerCapture(e.pointerId);

    const retangulo = alvo.getBoundingClientRect();
    origemRef.current = {
      x: e.clientX - retangulo.left,
      y: e.clientY - retangulo.top,
      width: retangulo.width,
      height: retangulo.height,
    };

    elementoArrastadoRef.current = alvo;
    setArrastando(mesa.numero);
    setPosicaoArraste({ x: retangulo.left, y: retangulo.top });
  }

  function aoMover(e) {
    if (arrastando === null) return;

    e.preventDefault();

    const novoLeft = e.clientX - origemRef.current.x;
    const novoTop = e.clientY - origemRef.current.y;
    setPosicaoArraste({ x: novoLeft, y: novoTop });

    const elementoAnterior = elementoArrastadoRef.current;
    if (elementoAnterior) elementoAnterior.style.pointerEvents = "none";

    const elementoEmbaixo = document.elementFromPoint(e.clientX, e.clientY);

    if (elementoAnterior) elementoAnterior.style.pointerEvents = "";

    const cartaoAlvo = elementoEmbaixo?.closest("[data-mesa-numero]");
    if (cartaoAlvo) {
      const numeroAlvo = Number(cartaoAlvo.dataset.mesaNumero);
      setSobreNumero(numeroAlvo === arrastando ? null : numeroAlvo);
    } else {
      setSobreNumero(null);
    }
  }

  async function aoSoltar() {
    if (arrastando === null) return;

    const numeroOrigem = arrastando;
    const numeroDestino = sobreNumero;

    setArrastando(null);
    setSobreNumero(null);
    elementoArrastadoRef.current = null;

    if (numeroDestino && numeroDestino !== numeroOrigem) {
      await trocarPosicoes(numeroOrigem, numeroDestino);
    }
  }

  return (
    <div className="container">
      {modalCliente && (
        <div className="modal-fechar-dia">
          <div className="modal-fechar-dia-card">
            <div className="modal-fechar-dia-icone">✏️</div>

            <h2>Nome do cliente</h2>

            <p>Identifique quem está usando a Mesa {modalCliente}.</p>

            <div className="produto-modal-form">
              <input
                placeholder="Ex: Allan"
                value={nomeCliente}
                onChange={(e) => setNomeCliente(e.target.value)}
                autoFocus
              />
            </div>

            <div className="modal-fechar-dia-botoes">
              <button
                className="modal-btn-cancelar"
                onClick={() => {
                  setModalCliente(null);
                  setNomeCliente("");
                }}
              >
                Cancelar
              </button>

              <button className="modal-btn-confirmar" onClick={salvarNomeCliente}>
                Salvar
              </button>
            </div>
          </div>
        </div>
      )}

      <Link to="/" className="voltar">
        ← Voltar
      </Link>

      <div className="mesas-header">
        <div>
          <span>Atendimento</span>
          <h1>Mesas</h1>
          <p>
            {modoOrganizar
              ? "Toque, segure e arraste uma mesa para trocar de posição."
              : "Visão geral das mesas do estabelecimento."}
          </p>
        </div>

        <div className="mesas-header-acoes">
          {MULTI && (
            <Link to="/qrcodes" className="mesas-btn-organizar" style={{ textDecoration: "none" }}>
              ▦ QR Codes
            </Link>
          )}
          <button
            className={`mesas-btn-organizar ${modoOrganizar ? "ativo" : ""}`}
            onClick={() => setModoOrganizar((v) => !v)}
          >
            {modoOrganizar ? "✓ Concluir" : "✋ Organizar mesas"}
          </button>

          <button
            className="mesas-btn-adicionar"
            onClick={adicionarMesa}
            disabled={adicionandoMesa || modoOrganizar}
          >
            {adicionandoMesa ? "Adicionando..." : "+ Adicionar mesa"}
          </button>
        </div>
      </div>

      <div className="mesas-resumo">
        <div>
          <span>Abertas</span>
          <strong>{mesas.filter((m) => m.status === "aberta").length}</strong>
        </div>

        <div>
          <span>Livres</span>
          <strong>{mesas.filter((m) => m.status === "livre").length}</strong>
        </div>

        <div>
          <span>Total</span>
          <strong>{totalMesas}</strong>
        </div>
      </div>

      <div
        className={`grid-mesas ${modoOrganizar ? "modo-organizar" : ""}`}
        ref={gridRef}
        onPointerMove={aoMover}
        onPointerUp={aoSoltar}
        onPointerCancel={aoSoltar}
      >
        {mesasOrdenadas.map((mesa) => {
          const estaArrastando = arrastando === mesa.numero;
          const estaSobre = sobreNumero === mesa.numero;

          const conteudoCartao = (
            <div
              className={`mesa-card ${mesa.status} ${
                estaArrastando ? "arrastando" : ""
              } ${estaSobre ? "alvo-troca" : ""}`}
              data-mesa-numero={mesa.numero}
              style={
                estaArrastando
                  ? {
                      position: "fixed",
                      left: posicaoArraste.x,
                      top: posicaoArraste.y,
                      width: origemRef.current.width,
                      height: origemRef.current.height,
                      zIndex: 999,
                      boxShadow: "0 12px 30px rgba(0,0,0,0.35)",
                      touchAction: "none",
                    }
                  : modoOrganizar
                  ? { touchAction: "none" }
                  : undefined
              }
              onPointerDown={(e) => aoPressionar(e, mesa)}
            >
              <div className={`status-bolinha ${mesa.status}`}></div>

              <div className="mesa-nome-linha">
                <h3>
                  Mesa {mesa.numero}
                  {mesa.cliente ? ` - ${mesa.cliente}` : ""}
                </h3>

                {!modoOrganizar && (
                  <button
                    className="mesa-editar-cliente"
                    onClick={(e) => abrirModalCliente(e, mesa)}
                    title="Editar nome do cliente"
                  >
                    ✏️
                  </button>
                )}
              </div>

              <div className="mesa-icone">{modoOrganizar ? "⠿" : "🍽️"}</div>

              <p>R$ {formatarMoeda(mesa.total)}</p>

              <small>{mesa.totalItens} itens</small>

              {atendenteLigado && mesa.atendentes?.length > 0 && (
                <small className="mesa-atende" title={mesa.atendentes.join(", ")}>
                  {mesa.atendentes[0]}
                  {mesa.atendentes.length > 1 ? ` +${mesa.atendentes.length - 1}` : ""}
                </small>
              )}

              {/* Os 10% na própria lista: o garçom tira de pé, ao lado do cliente, sem abrir a
                  mesa. O valor acima já é o que vai ser cobrado, com ou sem a taxa. */}
              {servicoCover.servico.ligado && mesa.status === "aberta" && !modoOrganizar && (
                <button
                  type="button"
                  className={mesa.semServico ? "mesa-servico fora" : "mesa-servico"}
                  onClick={(e) => alternarServico(e, mesa.numero)}
                  aria-pressed={!mesa.semServico}
                  title={mesa.semServico ? "Pôr os 10% de volta nesta conta" : "Tirar os 10% desta conta"}
                >
                  {mesa.semServico ? "sem os 10%" : `com 10% · R$ ${formatarMoeda(mesa.servico)}`}
                </button>
              )}
            </div>
          );

          if (modoOrganizar) {
            return <div key={mesa.numero}>{conteudoCartao}</div>;
          }

          return (
            <Link
              key={mesa.numero}
              to={`/mesa/${mesa.numero}`}
              style={{ textDecoration: "none" }}
            >
              {conteudoCartao}
            </Link>
          );
        })}

        {viagemLigado && (
          <Link to="/novo?aba=balcao" style={{ textDecoration: "none" }}>
            <div className={`mesa-card ${pedidosViagem.count > 0 ? "aberta" : "livre"}`}>
              <div className={`status-bolinha ${pedidosViagem.count > 0 ? "aberta" : "livre"}`}></div>
              <div className="mesa-nome-linha">
                <h3>Viagem</h3>
              </div>
              <div className="mesa-icone">🛍️</div>
              <p>R$ {formatarMoeda(pedidosViagem.total)}</p>
              <small>{pedidosViagem.count > 0 ? `${pedidosViagem.count} pedido(s)` : "Sem pedidos"}</small>
            </div>
          </Link>
        )}
      </div>

      <div className="menu-inferior">
        <Link to="/" style={{ textDecoration: "none" }}>
          ▦
          <span>Painel</span>
        </Link>

        <Link to="/pedidos" style={{ textDecoration: "none" }}>
          ▤
          <span>Pedidos</span>
        </Link>

        <Link to="/mesas" className="ativo" style={{ textDecoration: "none" }}>
          ▥
          <span>Mesas</span>
        </Link>

        <Link to="/config" style={{ textDecoration: "none" }}>
          ⚙
          <span>Config.</span>
        </Link>
      </div>
    </div>
  );
}

export default Mesas;
