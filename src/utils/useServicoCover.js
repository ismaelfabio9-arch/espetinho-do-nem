// Lê a configuração de serviço e cover da loja (configuracoes/loja.servicoCover), ao vivo.
import { useEffect, useState } from "react";
import { doc, onSnapshot } from "../firestore";
import { db } from "../firebase";
import { L } from "../loja";
import { lerServicoCover, TAXAS_PADRAO } from "./taxasMesa";

export function useServicoCover() {
  const [taxas, setTaxas] = useState(TAXAS_PADRAO);
  useEffect(() => {
    return onSnapshot(
      doc(db, ...L(), "configuracoes", "loja"),
      (s) => setTaxas(lerServicoCover(s.data()?.servicoCover)),
      () => setTaxas(TAXAS_PADRAO)
    );
  }, []);
  return taxas;
}
