// Na abertura do sistema, no computador: se a Ponte de impressão não responde, oferece ela.
//
// A janela de impressão é do navegador; quem não a vê é quem tem a Ponte. Antes isso só era dito em
// Configurações, com o nome de "duas impressoras", e a loja de uma impressora só nunca se via ali.
// Aqui a pergunta é feita uma vez por abertura, com 1,5 s de espera, e some de vez quando a Ponte
// responde naquele computador.
import { useEffect, useState } from "react";
import { calarConvite, conviteCalado, ponteJaVistaAqui, ponteStatus, registrarPonte } from "../utils/ponteLocal";
import { ehCelular } from "../utils/print";
import "../styles/Garcom/AvisoCaixa.css";

export const PONTE_EXE = "https://iftechpe.com.br/downloads/IFTech-Ponte-Impressao.exe";

export default function AvisoPonte() {
  const [mostrar, setMostrar] = useState(false);
  useEffect(() => {
    // Celular nunca tem Ponte: não pergunta e não registra, senão toda loja apareceria "sem Ponte"
    // por causa dos celulares dos garçons.
    if (ehCelular()) return undefined;
    let vivo = true;
    // O registro vai de qualquer jeito, mesmo com o convite calado ou a Ponte já conhecida aqui: é
    // ele que diz no Admin quais lojas ainda imprimem com a janela do Chrome.
    const calado = ponteJaVistaAqui() || conviteCalado();
    ponteStatus().then(
      (s) => {
        Promise.resolve(registrarPonte(s)).catch(() => {});
        if (vivo && !calado) setMostrar(!s);
      },
      () => {
        Promise.resolve(registrarPonte(null)).catch(() => {});
        if (vivo && !calado) setMostrar(true);
      }
    );
    return () => {
      vivo = false;
    };
  }, []);

  if (!mostrar) return null;
  return (
    <div className="aviso-caixa ponte">
      <span>
        🖨️ <strong>A janela de impressão não precisa aparecer.</strong> Com a Ponte de impressão neste computador a
        comanda sai direto na impressora. Ela se instala sozinha e abre junto com o Windows.
      </span>
      <span className="aviso-ponte-botoes">
        <button type="button" className="aviso-ponte-depois" onClick={() => { calarConvite(); setMostrar(false); }}>
          Agora não
        </button>
        <a className="aviso-ponte-baixar" href={PONTE_EXE}>Baixar</a>
      </span>
    </div>
  );
}
