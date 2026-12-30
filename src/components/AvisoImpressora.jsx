// Faixa vermelha quando a impressora da ponte não vai imprimir.
//
// Antes disto o sistema mandava a comanda para a ponte, a ponte entregava ao spooler do Windows e
// pronto: com a térmica desligada da tomada ninguém na loja ficava sabendo. O pedido estava salvo,
// mas a cozinha nunca via o papel. Agora a ponte diz o estado de verdade da impressora e isto põe
// o motivo na tela, no lugar onde a pessoa já está olhando.
//
// Só no computador: no celular não há ponte nenhuma ouvindo, e perguntar de 30 em 30 segundos a uma
// porta que não existe é gasto à toa.
import { useEffect, useState } from "react";
import { ponteStatus } from "../utils/ponteLocal";
import { ehCelular } from "../utils/print";
import "../styles/Garcom/AvisoCaixa.css";

const OLHAR_MS = 30 * 1000;

export default function AvisoImpressora() {
  const [problemas, setProblemas] = useState([]);
  const [comoArrumar, setComoArrumar] = useState(false);

  useEffect(() => {
    if (ehCelular()) return undefined;
    let vivo = true;
    const olhar = async () => {
      let s = null;
      try {
        s = await ponteStatus();
      } catch {
        s = null; // ponte fechada: não é problema de impressora, não acusa nada
      }
      if (!vivo) return;
      const lista = [];
      // Com uma impressora só ela atende tudo, e aí dizer "da cozinha" ou "do balcão" confunde.
      if (s && s.cozinhaMotivo) lista.push({ onde: s.separadas ? " da cozinha" : "", motivo: s.cozinhaMotivo });
      if (s && s.balcaoMotivo) lista.push({ onde: s.separadas ? " do balcão" : "", motivo: s.balcaoMotivo });
      setProblemas(lista);
    };
    olhar();
    const relogio = setInterval(olhar, OLHAR_MS);
    return () => {
      vivo = false;
      clearInterval(relogio);
    };
  }, []);

  if (!problemas.length) return null;
  const titulo =
    problemas.length > 1
      ? "As impressoras não vão imprimir"
      : `A impressora${problemas[0].onde} não vai imprimir`;

  return (
    <div className="aviso-caixa impressora">
      <span className="ai-txt">
        <strong>{titulo}</strong>
        {problemas.map((p, i) => (
          <span key={i}>
            {problemas.length > 1 && p.onde ? `Impressora${p.onde}: ` : ""}
            {p.motivo}.
          </span>
        ))}
        <span>Os pedidos continuam salvos no sistema.</span>
        {comoArrumar && (
          <span className="ai-passos">
            Veja se a impressora está ligada e com o cabo no computador. Confira o papel. No Windows,
            abra Impressoras e veja se ela não está como desconectada nem com a impressão pausada.
            Depois de arrumar, este aviso some sozinho em até meio minuto.
          </span>
        )}
      </span>
      <b role="button" tabIndex={0} onClick={() => setComoArrumar((v) => !v)} onKeyDown={(e) => e.key === "Enter" && setComoArrumar((v) => !v)}>
        {comoArrumar ? "Fechar" : "Ver como arrumar"}
      </b>
    </div>
  );
}
