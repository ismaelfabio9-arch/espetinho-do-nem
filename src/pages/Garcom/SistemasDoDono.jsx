// Painel do Dono → "Seus sistemas": todos os sistemas da IFTech da conta do dono (Sistema de Mesas,
// Delivery, Distribuidora…), cada um com o botão de abrir, sem precisar passar pelo site.
import { useEffect, useState } from "react";
import { collection, getDocs, query, where } from "../../firestore";
import { dbDono } from "../../donoAuth";

const VALE = ["ativa", "teste", "aguardando_pagamento", "atrasada"];
const STATUS = { teste: "teste grátis", aguardando_pagamento: "aguardando pagamento", atrasada: "pagamento atrasado" };

/** Os links de cada contratação: { titulo, sub, links: [{ rotulo, url, novaAba }] }. */
function sistemaDe(c) {
  const nome = String(c.companyName || c.comercio?.nome || "Loja");
  const sistema = String(c.productName || "Sistema");
  const status = STATUS[c.status] || "";
  // Sistema de Mesas: no cadastro da IFTech o tipo dele é "espetinho" (o nome antigo); o link abre a loja certa.
  const ehMesas = c.comercio?.lojaId && (["espetinho", "mesas"].includes(c.comercio.kind) || String(c.accessUrl || "").includes("/mesas"));
  if (ehMesas) {
    return { id: c.id, tipo: "mesas", titulo: nome, sub: [sistema, status].filter(Boolean).join(" · "), lojaId: c.comercio.lojaId, links: [{ rotulo: "Abrir", url: `/mesas/?loja=${encodeURIComponent(c.comercio.lojaId)}` }] };
  }
  if (c.delivery) {
    const painel = c.panelUrl || c.delivery.panelUrl;
    const cardapio = c.accessUrl || c.delivery.menuUrl;
    return {
      id: c.id,
      tipo: "delivery",
      titulo: nome,
      sub: [sistema, status].filter(Boolean).join(" · "),
      links: [painel && { rotulo: "Painel", url: painel, novaAba: true }, cardapio && { rotulo: "Cardápio", url: cardapio, novaAba: true }].filter(Boolean),
    };
  }
  if (c.accessUrl) return { id: c.id, tipo: "outro", titulo: nome, sub: [sistema, status].filter(Boolean).join(" · "), links: [{ rotulo: "Abrir", url: c.accessUrl, novaAba: !String(c.accessUrl).includes("/mesas/") }] };
  return null;
}

export default function SistemasDoDono({ uid, lojaAtual, onEntrarLoja }) {
  const [lista, setLista] = useState(null);
  useEffect(() => {
    let vivo = true;
    getDocs(query(collection(dbDono, "contracts"), where("uid", "==", uid)))
      .then((s) => {
        if (!vivo) return;
        const vistos = new Set();
        const itens = s.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .filter((c) => VALE.includes(c.status) && c.access !== "suspenso")
          .map(sistemaDe)
          .filter((x) => x && x.links.length)
          // A mesma loja contratada de novo aparece uma vez só.
          .filter((x) => {
            const k = x.tipo === "outro" ? `outro:${x.id}` : `${x.tipo}:${x.links[0].url}`;
            if (vistos.has(k)) return false;
            vistos.add(k);
            return true;
          })
          .sort((a, b) => a.tipo.localeCompare(b.tipo) || a.titulo.localeCompare(b.titulo, "pt-BR"));
        setLista(itens);
      })
      .catch(() => vivo && setLista([]));
    return () => {
      vivo = false;
    };
  }, [uid]);

  if (!lista || !lista.length) return null;
  return (
    <section className="dono-sistemas no-print" aria-label="Seus sistemas">
      <h2>Seus sistemas</h2>
      <div className="dono-sistemas-lista">
        {lista.map((x) => {
          const aqui = x.tipo === "mesas" && lojaAtual && x.links[0].url.includes(encodeURIComponent(lojaAtual));
          return (
            <div key={x.id} className={`dono-sistema ${x.tipo}`}>
              <span className="dono-sistema-ic" aria-hidden="true">{x.tipo === "delivery" ? "🛵" : x.tipo === "mesas" ? "🍽️" : "🏪"}</span>
              <span className="dono-sistema-txt">
                <b>{x.titulo}</b>
                <small>{x.sub}{aqui ? " · aberta agora" : ""}</small>
              </span>
              <span className="dono-sistema-btns">
                {x.tipo === "mesas" && onEntrarLoja && !aqui ? (
                  <button type="button" onClick={() => onEntrarLoja(x.lojaId)}>Abrir</button>
                ) : x.links.map((l) => (
                  <a key={l.rotulo} href={l.url} {...(l.novaAba ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
                    {l.rotulo}
                  </a>
                ))}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
