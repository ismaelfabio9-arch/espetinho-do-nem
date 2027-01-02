import { CartaoImpressoraBt } from "../../components/ImpressoraBt";
import { L } from "../../loja";
import { modoDaComanda } from "../../hooks/useConfigImpressora";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { collection, doc, onSnapshot, setDoc } from "../../firestore";
import { db } from "../../firebase";
import {
  CONFIG_IMPRESSORA_PADRAO,
} from "../../hooks/useConfigImpressora";
import {
  definirEsteAparelhoImprime,
  ehCelular,
  gerarComandaHTML,
  gerarComprovanteHTML,
  papelEsteAparelho,
  imprimir,
  SEM_SINAL_PC_MS,
} from "../../utils/print";
import { definirLarguraDesteComputador, larguraDesteComputador, ponteEsquecer, ponteJaVistaAqui, ponteStatus } from "../../utils/ponteLocal";
import "../../styles/Garcom/Config.css";
import "../../styles/Garcom/ConfiguracaoImpressora.css";

/**
 * Duas impressoras no cabo deste computador. O navegador não escolhe impressora (só alcança a padrão
 * do Windows), então quem separa cozinha e balcão é a Ponte de impressão instalada no computador.
 * Ela se configura sozinha; aqui só mostramos se está de pé e, se não estiver, o programa para baixar.
 */
function CartaoPonte() {
  const [estado, setEstado] = useState("procurando");

  const ler = (s) => (s ? (s.cozinha && s.balcao ? "duas" : "uma") : "sem");

  const procurar = () => {
    setEstado("procurando");
    ponteEsquecer();
    ponteStatus().then((s) => setEstado(ler(s)), () => setEstado("sem"));
  };

  useEffect(() => {
    let vivo = true;
    ponteStatus().then(
      (s) => vivo && setEstado(ler(s)),
      () => vivo && setEstado("sem")
    );
    return () => {
      vivo = false;
    };
  }, []);

  if (ehCelular()) {
    return (
      <div className="config-card impressora-card">
        <div className="config-icon">🖨️</div>
        <div style={{ flex: 1 }}>
          <h2>Imprimir sem a janela de impressão</h2>
          <p>
            A janela de impressão que aparece a cada comanda é do navegador. Quem não vê essa janela é quem tem a Ponte
            de impressão no computador: a comanda sai direto na impressora. Vale com uma impressora só, e com duas ela
            ainda separa cozinha e balcão sozinha. Como é um programa de Windows, abra este endereço{" "}
            <b>no computador da impressora</b>:
          </p>
          <p>
            <a href="https://iftechpe.com.br/downloads/IFTech-Ponte-Impressao.exe">
              iftechpe.com.br/downloads/IFTech-Ponte-Impressao.exe
            </a>
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="config-card impressora-card">
      <div className="config-icon">🖨️</div>
      <div style={{ flex: 1 }}>
        <h2>Imprimir sem a janela de impressão</h2>
        {estado === "duas" && (
          <p style={{ fontWeight: 700, color: "#15803d" }}>
            ✅ Reconhecidas: a comanda sai na impressora da cozinha e o resto (conta, comprovante, resumo do dia,
            fechamento e relatório do caixa) sai na do balcão.
          </p>
        )}
        {estado === "uma" && (
          <p style={{ fontWeight: 700, color: "#15803d" }}>✅ Ponte de impressão ligada, com uma impressora. Tudo sai nela, sem a janela de impressão.</p>
        )}
        {estado === "procurando" && <p>Procurando a ponte de impressão neste computador…</p>}
        {estado === "sem" && (
          <>
            <p>
              A janela de impressão que aparece a cada comanda é do navegador, não do sistema. Baixe e abra a Ponte de
              impressão neste computador: a comanda passa a sair direto na impressora, sem essa janela. Ela escolhe a
              impressora sozinha, se instala e abre junto com o Windows — não precisa configurar nada. Com duas
              impressoras no cabo, ela ainda separa cozinha e balcão.
            </p>
            <p>
              <a
                href="https://iftechpe.com.br/downloads/IFTech-Ponte-Impressao.exe"
                style={{ display: "inline-block", textDecoration: "none", fontWeight: 700, background: "#16a34a", color: "#fff", padding: "10px 16px", borderRadius: 8 }}
              >
                Baixar a Ponte de impressão
              </a>
            </p>
          </>
        )}
        <p>
          <button type="button" onClick={procurar} style={{ background: "none", border: 0, padding: 0, color: "#2563eb", fontWeight: 700, cursor: "pointer" }}>
            Procurar de novo
          </button>
        </p>
      </div>
    </div>
  );
}

function ConfiguracaoImpressora() {
  const [config, setConfig] = useState(CONFIG_IMPRESSORA_PADRAO);
  const [salvando, setSalvando] = useState(false);
  const [mensagem, setMensagem] = useState("");
  // O que este aparelho imprime da fila da loja: "tudo", "cozinha" (comandas), "salao" (contas) ou null.
  const [papel, setPapel] = useState(papelEsteAparelho());
  // A impressora que está no cabo DESTE computador. Só faz sentido onde a Ponte já respondeu: num
  // celular não há impressora ligada aqui para declarar.
  const [larguraDaqui, setLarguraDaqui] = useState(larguraDesteComputador());
  const temPonteAqui = ponteJaVistaAqui();
  const estePc = papel !== null;
  // Último sinal de cada aparelho que imprime (pc, tudo, cozinha, salao).
  const [sinais, setSinais] = useState({});
  const [agora, setAgora] = useState(Date.now());

  useEffect(() => {
    const cancelar = onSnapshot(
      collection(db, ...L(), "estacaoImpressao"),
      (snap) => setSinais(Object.fromEntries(snap.docs.map((d) => [d.id, Number(d.data().vistoMs) || 0]))),
      () => {}
    );
    const relogio = setInterval(() => setAgora(Date.now()), 30 * 1000);
    return () => {
      cancelar();
      clearInterval(relogio);
    };
  }, []);

  const vivo = (ms) => agora - (ms || 0) < SEM_SINAL_PC_MS;
  const separado = vivo(sinais.cozinha) || vivo(sinais.salao);
  const sinalDe = (destino) => Math.max(sinais.tudo || 0, sinais[destino] || 0, separado ? 0 : sinais.pc || 0);

  /** Cozinha, salão ou tudo neste aparelho (quando a loja tem duas impressoras). */
  function mudarPapel(novo) {
    definirEsteAparelhoImprime(novo);
    setPapel(novo);
    mostrarMensagem(novo === "cozinha" ? "Pronto. Aqui saem só as comandas da cozinha." : novo === "salao" ? "Pronto. Aqui saem só as contas do salão." : "Pronto. Aqui sai tudo.");
  }

  /** Liga/desliga "este computador imprime": vale na hora (não precisa tocar em Salvar). */
  async function mudarEstePc(ligado) {
    // Celular: ligar aqui faz ele imprimir sozinho (abre a impressão do Android) em vez de mandar ao computador.
    if (ligado && ehCelular() && !window.confirm("Isto é para o computador que está com a impressora. Ligando neste celular, ele para de mandar a impressão para o computador. Ligar mesmo assim?")) return;
    // Desligar num celular vale só para ele: não desliga o computador da impressora da loja.
    if (!ligado && ehCelular()) {
      definirEsteAparelhoImprime(false);
      setPapel(null);
      mostrarMensagem("Pronto. Este celular volta a mandar a impressão para o computador.");
      return;
    }
    // Desligar aqui com o outro aparelho (cozinha ou salão) ainda imprimindo: a loja continua mandando para ele.
    const outro = papel === "cozinha" ? "salao" : papel === "salao" ? "cozinha" : null;
    const outroVivo = !ligado && outro && vivo(sinais[outro]);
    definirEsteAparelhoImprime(ligado);
    setPapel(ligado ? "tudo" : null);
    if (outroVivo) {
      mostrarMensagem(`Pronto. Este aparelho parou; a impressão ${outro === "salao" ? "do salão" : "da cozinha"} continua no outro.`);
      return;
    }
    try {
      if (ligado) {
        await setDoc(doc(db, ...L(), "configuracoes", "impressora"), { imprimirNoPc: true }, { merge: true });
        mostrarMensagem("Pronto! Os celulares agora mandam a impressão para este computador.");
      } else {
        await setDoc(doc(db, ...L(), "configuracoes", "impressora"), { imprimirNoPc: false }, { merge: true });
        mostrarMensagem("Cada aparelho volta a imprimir sozinho.");
      }
    } catch (erro) {
      console.error("Erro ao salvar impressão pelo computador:", erro);
      mostrarMensagem("Erro ao salvar.");
    }
  }

  useEffect(() => {
    const cancelar = onSnapshot(doc(db, ...L(), "configuracoes", "impressora"), (snap) => {
      if (snap.exists()) {
        setConfig({ ...CONFIG_IMPRESSORA_PADRAO, ...snap.data() });
      }
    });

    return () => cancelar();
  }, []);

  function mostrarMensagem(texto, ms = 2500) {
    setMensagem(texto);
    setTimeout(() => setMensagem(""), ms);
  }

  function atualizarCampo(campo, valor) {
    setConfig((atual) => ({ ...atual, [campo]: valor }));
  }

  async function salvar() {
    setSalvando(true);
    try {
      await setDoc(
        doc(db, ...L(), "configuracoes", "impressora"),
        {
          ...config,
          // Loja antiga ainda não tem o campo: grava o que ela já fazia, e nunca undefined.
          modoComanda: modoDaComanda(config),
          atualizadoEm: new Date().toISOString(),
        },
        { merge: true }
      );
      mostrarMensagem("Configurações salvas!");
    } catch (erro) {
      console.error("Erro ao salvar configuração da impressora:", erro);
      mostrarMensagem("Erro ao salvar.");
    }
    setSalvando(false);
  }

  async function imprimirTeste() {
    const html = gerarComandaHTML({
      numeroPedido: "TESTE",
      mesa: "1",
      cliente: "",
      itens: [
        process.env.REACT_APP_MULTI === "1" ? { nome: "Bife acebolado", qtd: 1, preco: 25 } : { nome: "Espetinho de Carne", qtd: 2, preco: 8 },
        { nome: "Coca-Cola", qtd: 1, preco: 6 },
      ],
      total: process.env.REACT_APP_MULTI === "1" ? 31 : 22,
      // A largura vai escrita no papel de propósito: quando a comanda sai estreita, é esta linha que
      // diz se o sistema usou o valor da loja ou caiu num palpite. Só no teste, nunca na comanda real.
      observacoes: `Impressão de teste do sistema. Largura usada: ${config.larguraPapel} (${config.larguraPapel === "80mm" ? 576 : 384} pontos).`,
      config,
    });

    await imprimir(html, config.larguraPapel, { destino: "cozinha" });
  }

  async function imprimirTesteConta() {
    const html = gerarComprovanteHTML({
      mesa: "1",
      cliente: "",
      itens: [{ nome: "Coca-Cola", qtd: 1, preco: 6 }],
      total: 6,
      formaPagamento: "Teste",
      config,
    });
    // Teste do balcão: antes de mandar, diz o que está faltando. Sem a ponte o navegador só alcança
    // a impressora padrão do Windows — que nestas lojas é a da cozinha —, e um teste do balcão saindo
    // na cozinha não prova nada e ainda confunde quem está preparando.
    ponteEsquecer();
    const status = await ponteStatus();
    if (!status) {
      mostrarMensagem("Não encontrei a Ponte de impressão neste computador. Abra o programa e toque em Procurar de novo.", 8000);
      return;
    }
    if (status.separadas === false) {
      mostrarMensagem("A Ponte está aberta, mas só com uma impressora escolhida. Escolha a do balcão na janela da Ponte.", 8000);
      return;
    }
    await imprimir(html, config.larguraPapel, { destino: "salao" });
  }

  return (
    <div className="container">
      {mensagem && <div className="toast">{mensagem}</div>}

      <Link to="/config" className="voltar">
        ← Voltar
      </Link>

      <div className="config-header">
        <div>
          <span>🖨️ Impressora</span>
          <h1>Configuração de impressão</h1>
          <p>Ajuste como comandas e comprovantes são impressos.</p>
        </div>
      </div>

      <CartaoImpressoraBt larguraPapel={config.larguraPapel} nomeLoja={config.nomeEstabelecimento} />

      <CartaoPonte />

      <div className="config-card impressora-card">
        <div className="config-icon">🖥️</div>
        <div style={{ flex: 1 }}>
          <h2>Este computador imprime os pedidos dos celulares</h2>
          <p>
            Ligue no computador que está com a impressora. Deixe o sistema aberto nele: quando
            alguém tocar em imprimir no celular, a comanda sai aqui.
          </p>
          <p>
            Sem internet: instale a{" "}
            <a href="https://iftechpe.com.br/downloads/IFTech-Ponte-Impressao.zip" target="_blank" rel="noopener noreferrer">
              Ponte de impressão
            </a>{" "}
            neste computador (Windows 10 ou 11 com Bluetooth). Os celulares conectam nela em "Impressora Bluetooth neste
            aparelho" e imprimem aqui pelo Bluetooth, mesmo sem internet.
          </p>
          <p>
            Duas impressoras (cozinha e salão)? Ligue esta opção nos dois aparelhos e escolha em cada um o que sai nele:
            as comandas vão para a cozinha e as contas para o salão.
          </p>
          <p>
            As duas impressoras no cabo do mesmo computador? Abra a{" "}
            <a href="https://iftechpe.com.br/downloads/IFTech-Ponte-Impressao.exe">Ponte de impressão</a> nele: ela
            escolhe as duas sozinha e passa a mandar a comanda para a cozinha e o resto para o balcão. O link baixa um
            programa de Windows, então ele precisa ser aberto no computador das impressoras.
          </p>
          {estePc && config.imprimirNoPc && (
            <div className="impressora-papel" role="radiogroup" aria-label="O que sai neste aparelho">
              {[["tudo", "Tudo"], ["cozinha", "Só cozinha (comandas)"], ["salao", "Só salão (contas)"]].map(([v, t]) => (
                <button type="button" key={v} className={papel === v ? "ativo" : ""} aria-pressed={papel === v} onClick={() => mudarPapel(v)}>
                  {t}
                </button>
              ))}
            </div>
          )}
          {config.imprimirNoPc && !estePc && separado && (
            <p style={{ fontWeight: 700 }}>
              <span style={{ color: vivo(sinalDe("cozinha")) ? "#15803d" : "#b45309" }}>{vivo(sinalDe("cozinha")) ? "✅ Cozinha aberta" : "⚠️ Cozinha sem sinal"}</span>
              {" · "}
              <span style={{ color: vivo(sinalDe("salao")) ? "#15803d" : "#b45309" }}>{vivo(sinalDe("salao")) ? "✅ Salão aberto" : "⚠️ Salão sem sinal"}</span>
            </p>
          )}
          {config.imprimirNoPc && !estePc && !separado && (
            <p style={{ fontWeight: 700, color: vivo(sinalDe("cozinha")) ? "#15803d" : "#b45309" }}>
              {vivo(sinalDe("cozinha"))
                ? "✅ Este aparelho manda a impressão para o computador, que está aberto agora."
                : "⚠️ Este aparelho manda a impressão para o computador, mas ele está sem sinal (sistema fechado ou sem internet)."}
            </p>
          )}
        </div>
        <label className="switch">
          <input
            type="checkbox"
            checked={Boolean(estePc && config.imprimirNoPc)}
            disabled={!config.habilitada}
            onChange={(e) => mudarEstePc(e.target.checked)}
          />
          <span className="slider"></span>
        </label>
      </div>

      <div className="config-card impressora-card">
        <div className="config-icon">🔌</div>
        <div style={{ flex: 1 }}>
          <h2>Impressão habilitada</h2>
          <p>Liga ou desliga toda a função de impressão no sistema.</p>
        </div>
        <label className="switch">
          <input
            type="checkbox"
            checked={config.habilitada}
            onChange={(e) => atualizarCampo("habilitada", e.target.checked)}
          />
          <span className="slider"></span>
        </label>
      </div>

      <div className="config-card impressora-card">
        <div className="config-icon">🧾</div>
        <div style={{ flex: 1 }}>
          <h2>Comanda da cozinha ao salvar o pedido</h2>
          <p>
            Vale ao salvar um pedido na mesa, para viagem ou entrega, e quando chega um pedido pago pelo cardápio
            online. O que você escolher aqui fica valendo — o sistema não muda isto sozinho.
          </p>
          <div className="online-opcoes" role="radiogroup" aria-label="Comanda da cozinha ao salvar o pedido">
            {[
              ["perguntar", "Perguntar antes", "Mostra “Imprimir na cozinha?” e espera você confirmar."],
              ["sozinho", "Imprimir sozinho", "Sai na hora, sem perguntar nada."],
              ["nao", "Não imprimir", "Não sai nem pergunta. Quem quiser imprime pelo botão da tela."],
            ].map(([valor, titulo, ajuda]) => (
              <label key={valor} className="taxas-passar">
                <input
                  type="radio"
                  name="modo-comanda"
                  value={valor}
                  checked={modoDaComanda(config) === valor}
                  disabled={!config.habilitada}
                  onChange={() => atualizarCampo("modoComanda", valor)}
                />
                <span>
                  <b>{titulo}</b>
                  <br />
                  <small>{ajuda}</small>
                </span>
              </label>
            ))}
          </div>
        </div>
      </div>

      <div className="config-card impressora-card">
        <div className="config-icon">💳</div>
        <div style={{ flex: 1 }}>
          <h2>Sugerir comprovante ao encerrar</h2>
          <p>Deixa a opção "Emitir comprovante" pré-selecionada ao fechar a mesa.</p>
        </div>
        <label className="switch">
          <input
            type="checkbox"
            checked={config.autoImprimirComprovante}
            disabled={!config.habilitada}
            onChange={(e) =>
              atualizarCampo("autoImprimirComprovante", e.target.checked)
            }
          />
          <span className="slider"></span>
        </label>
      </div>

      <div className="pedido-card impressora-form">
        <h3 style={{ marginBottom: "12px" }}>Papel e dados do estabelecimento</h3>

        <label className="impressora-campo">
          <span>Largura do papel</span>
          <select
            value={config.larguraPapel}
            onChange={(e) => atualizarCampo("larguraPapel", e.target.value)}
          >
            <option value="58mm">58mm</option>
            <option value="80mm">80mm</option>
          </select>
        </label>

        {temPonteAqui && (
          <label className="impressora-daqui">
            <input
              type="checkbox"
              checked={larguraDaqui === "80mm"}
              onChange={(e) => {
                const valor = e.target.checked ? "80mm" : "";
                definirLarguraDesteComputador(valor);
                setLarguraDaqui(valor);
              }}
            />
            <span>
              <strong>A impressora deste computador é de 80 mm</strong>
              <small>
                Vale para tudo que sair por esta impressora, venha do celular, da fila ou desta tela.
                Fica guardado só neste computador, não na loja.
              </small>
            </span>
          </label>
        )}

        <label className="impressora-campo">
          <span>Nome do estabelecimento</span>
          <input
            value={config.nomeEstabelecimento}
            onChange={(e) => atualizarCampo("nomeEstabelecimento", e.target.value)}
          />
        </label>

        <label className="impressora-campo">
          <span>Endereço</span>
          <input
            value={config.endereco}
            onChange={(e) => atualizarCampo("endereco", e.target.value)}
            placeholder="Opcional"
          />
        </label>

        <label className="impressora-campo">
          <span>Telefone</span>
          <input
            value={config.telefone}
            onChange={(e) => atualizarCampo("telefone", e.target.value)}
            placeholder="Opcional"
          />
        </label>

        <label className="impressora-campo">
          <span>Mensagem de rodapé (comprovante)</span>
          <input
            value={config.mensagemRodape}
            onChange={(e) => atualizarCampo("mensagemRodape", e.target.value)}
          />
        </label>

        <label className="impressora-campo">
          <span>Aviso em destaque na conta do salão (não sai na cozinha)</span>
          <input
            value={config.avisoConta}
            onChange={(e) => atualizarCampo("avisoConta", e.target.value)}
            placeholder="Em branco: não imprime aviso"
            maxLength={60}
          />
        </label>
      </div>

      <div className="impressora-acoes">
        <button className="btn-cinza" onClick={imprimirTesteConta} disabled={!config.habilitada}>
          🧾 Testar conta (salão)
        </button>
        <button className="btn-cinza" onClick={imprimirTeste} disabled={!config.habilitada}>
          🖨️ Testar comanda (cozinha)
        </button>

        <button className="btn-verde" onClick={salvar} disabled={salvando}>
          {salvando ? "Salvando..." : "Salvar configurações"}
        </button>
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

        <Link to="/mesas" style={{ textDecoration: "none" }}>
          ▥
          <span>Mesas</span>
        </Link>

        <Link to="/config" className="ativo" style={{ textDecoration: "none" }}>
          ⚙
          <span>Config.</span>
        </Link>
      </div>
    </div>
  );
}

export default ConfiguracaoImpressora;
