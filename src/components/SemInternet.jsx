// Aviso de internet: sem internet, o sistema continua funcionando neste aparelho (src/firestore.js).
// Quando a internet volta, mostra que está enviando o que foi feito e avisa quando terminou.
import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import * as F from "../firestore";
import { db } from "../firebase";
import "./SemInternet.css";

export default function SemInternet() {
  const { pathname } = useLocation();
  const [online, setOnline] = useState(() => navigator.onLine !== false);
  const [estado, setEstado] = useState(""); // "" | "enviando" | "enviado"

  useEffect(() => {
    let parado = false;
    let timer = null;
    const off = () => {
      setOnline(false);
      setEstado("");
    };
    const on = async () => {
      setOnline(true);
      setEstado("enviando");
      try {
        if (typeof F.waitForPendingWrites === "function") await F.waitForPendingWrites(db);
      } catch {
        /* segue tentando por trás */
      }
      if (parado) return;
      setEstado("enviado");
      timer = setTimeout(() => !parado && setEstado(""), 4000);
    };
    window.addEventListener("offline", off);
    window.addEventListener("online", on);
    return () => {
      parado = true;
      clearTimeout(timer);
      window.removeEventListener("offline", off);
      window.removeEventListener("online", on);
    };
  }, []);

  // As telas do cliente (QR da mesa e cardápio online) não mostram este aviso.
  if (/mesa-cliente\/|\/c\/[^/]+\//.test(pathname)) return null;
  if (online && !estado) return null;
  return (
    <div className={`sem-internet ${online ? (estado === "enviado" ? "ok" : "enviando") : "off"}`} role="status" aria-live="polite">
      {!online && (
        <>
          <b>Sem internet.</b> Pode continuar usando: tudo fica salvo neste aparelho e vai para os outros quando a internet voltar.
        </>
      )}
      {online && estado === "enviando" && <><b>Internet voltou.</b> Enviando o que foi feito sem internet…</>}
      {online && estado === "enviado" && <><b>Tudo enviado.</b> Os outros aparelhos já estão com tudo.</>}
    </div>
  );
}
