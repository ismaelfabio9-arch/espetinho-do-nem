// Configurações → Sons dos avisos: ouvir cada som e ligar/desligar neste aparelho.
import { useEffect, useState } from "react";
import { SONS, ligarSons, pararSom, sonsLigados, tocarSom } from "../utils/sons";
import { assinarPush, desassinarPush, podePush, pushLigado } from "../push";
import { mesasApi } from "../tenant";
import { diagnosticoAviso } from "../utils/diagnosticoAviso";

export default function SonsConfig() {
  const [ligado, setLigado] = useState(sonsLigados);
  const [tocando, setTocando] = useState("");
  const [push, setPush] = useState(false);
  const [pushOcupado, setPushOcupado] = useState(false);
  const [pushErro, setPushErro] = useState("");
  // Aparelho da cozinha: só ele recebe o aviso do pedido que o garçom lança. Fica guardado aqui
  // no aparelho porque é uma escolha dele, não da loja — o tablet da cozinha marca, o celular do
  // garçom não, senão o garçom seria avisado do pedido que ele mesmo acabou de salvar.
  const [cozinha, setCozinha] = useState(() => localStorage.getItem("avisoCozinha") === "1");
  const [teste, setTeste] = useState(null);
  useEffect(() => {
    let vivo = true;
    pushLigado().then((v) => vivo && setPush(v));
    return () => {
      vivo = false;
    };
  }, []);
  const ouvir = async (som) => {
    pararSom();
    setTocando(som);
    await tocarSom(som, { vezes: 1, forcar: true });
    setTocando((t) => (t === som ? "" : t));
  };
  const mudarPush = async (marcar) => {
    setPushErro("");
    setPushOcupado(true);
    try {
      if (marcar) {
        await assinarPush(cozinha);
        setPush(true);
      } else {
        await desassinarPush();
        setPush(false);
      }
    } catch (e) {
      setPushErro(e.message || "Não foi possível agora.");
    }
    setPushOcupado(false);
  };
  const mudarCozinha = async (marcar) => {
    setPushErro("");
    setPushOcupado(true);
    try {
      await assinarPush(marcar);
      localStorage.setItem("avisoCozinha", marcar ? "1" : "0");
      setCozinha(marcar);
    } catch (e) {
      setPushErro(e.message || "Não foi possível agora.");
    }
    setPushOcupado(false);
  };
  // Botão de teste: o envio falha de quatro jeitos calados, e quem está na loja precisa saber qual.
  const testarAviso = async () => {
    setTeste(null);
    setPushOcupado(true);
    try {
      const r = await mesasApi("aviso-cozinha", { titulo: "Teste do sistema", texto: "Se você está lendo isto, o aviso da cozinha funciona." });
      setTeste(diagnosticoAviso(r));
    } catch (e) {
      setTeste({ ok: false, texto: e.message || "Não foi possível falar com o servidor agora." });
    }
    setPushOcupado(false);
  };
  return (
    <div className="config-card sons-card">
      <div className="config-icon">🔊</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <h2>Sons dos avisos</h2>
        <p>Um som para cada tipo de aviso.</p>
        <label className="sons-ligar">
          <input
            type="checkbox"
            checked={ligado}
            onChange={(e) => {
              ligarSons(e.target.checked);
              setLigado(e.target.checked);
            }}
          />{" "}
          Tocar som neste aparelho
        </label>
        {podePush() && (
          <label className="sons-ligar">
            <input type="checkbox" checked={push} disabled={pushOcupado} onChange={(e) => mudarPush(e.target.checked)} />{" "}
            Avisar no celular mesmo com o app fechado
          </label>
        )}
        {pushErro && <p className="sons-push-erro">{pushErro}</p>}
        {podePush() && push && (
          <button type="button" className="config-btn" disabled={pushOcupado} onClick={testarAviso} style={{ marginTop: 8 }}>
            Testar aviso da cozinha
          </button>
        )}
        {teste && <p className={teste.ok ? "sons-push-ok" : "sons-push-erro"}>{teste.texto}</p>}
        {podePush() && push && (
          <label className="sons-ligar">
            <input type="checkbox" checked={cozinha} disabled={pushOcupado} onChange={(e) => mudarCozinha(e.target.checked)} />{" "}
            Este é o aparelho da cozinha
          </label>
        )}
        {podePush() && push && (
          <p className="sons-push-ok">
            {cozinha
              ? "Pronto: este aparelho toca quando o garçom lança pedido e quando chega pedido pelo cardápio, mesmo com a tela apagada."
              : "Pronto: quando chegar pedido pelo cardápio, o celular toca mesmo com o app fechado. Marque a opção acima se este for o aparelho da cozinha."}
          </p>
        )}
        <ul className="sons-lista">
          {Object.entries(SONS).map(([id, s]) => (
            <li key={id}>
              <span>{s.nome}</span>
              <button type="button" className="config-btn" onClick={() => ouvir(id)} aria-label={`Ouvir: ${s.nome}`}>
                {tocando === id ? <><span className="girando" aria-hidden="true" />Tocando…</> : "Ouvir"}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
