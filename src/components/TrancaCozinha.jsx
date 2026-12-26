// Tablet da cozinha (Modo Cozinha ligado neste aparelho): não sai da Tela de Cozinha.
// Qualquer outro endereço volta para ela, inclusive se alguém digitar na barra do navegador.
import { Navigate, useLocation } from "react-router-dom";
import { useModoCozinha } from "../utils/modoCozinha";

export default function TrancaCozinha() {
  const trancado = useModoCozinha();
  const { pathname } = useLocation();
  if (!trancado || pathname === "/cozinha") return null;
  return <Navigate to="/cozinha" replace />;
}
