// Configurações → Sons dos avisos: ouvir cada som e ligar/desligar neste aparelho.
import { useEffect, useState } from "react";
import { SONS, ligarSons, pararSom, sonsLigados, tocarSom } from "../utils/sons";
import { assinarPush, desassinarPush, podePush, pushLigado } from "../push";

export default function SonsConfig() {
  const [ligado, setLigado] = useState(sonsLigados);
  const [tocando, setTocando] = useState("");
  const [push, setPush] = useState(false);
  const [pushOcupado, setPushOcupado] = useState(false);
  const [pushErro, setPushErro] = useState("");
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
        await assinarPush();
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
        {podePush() && push && <p className="sons-push-ok">Pronto: quando chegar pedido pelo cardápio, o celular toca mesmo com o app fechado.</p>}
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
