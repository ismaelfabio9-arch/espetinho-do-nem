// Mostra os avisos de salvar por cima de qualquer tela. Fica montado uma vez só, no App.
import { useEffect, useState } from "react";
import { ouvirAvisos } from "../utils/aviso";

/** Quanto tempo cada aviso fica na tela. Erro fica mais, para dar tempo de ler. */
const TEMPO = { ok: 2500, erro: 6000 };

export default function Avisos() {
  const [lista, setLista] = useState([]);
  useEffect(
    () =>
      ouvirAvisos((aviso) => {
        setLista((l) => [...l.slice(-2), aviso]);
        setTimeout(() => setLista((l) => l.filter((x) => x.id !== aviso.id)), TEMPO[aviso.tipo] || TEMPO.ok);
      }),
    []
  );
  if (!lista.length) return null;
  return (
    <div className="avisos" role="status" aria-live="polite">
      {lista.map((a) => (
        <div key={a.id} className={`toast aviso-${a.tipo}`} onClick={() => setLista((l) => l.filter((x) => x.id !== a.id))}>
          {a.texto}
        </div>
      ))}
    </div>
  );
}
