// Sistema de Mesas da IFTech: o dono cadastra o e-mail Google de cada garçom.
import { ehAcessoPorLink } from "../tenant";
import { useEffect, useState } from "react";
import { getTenant, mesasApi, sair, subscribeTenant } from "../tenant";
import { useNomesDigitados } from "../utils/nomesDigitados";
import { db } from "../firebase";
import { L } from "../loja";

export default function Equipe() {
  const [t, setT] = useState(getTenant());
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => subscribeTenant(setT), []);
  // O nome que cada pessoa digitou no celular, lido do registro: "aparelho 2" não diz quem é.
  // Antes do return de baixo, senão o hook some quando não há loja.
  const nomesDigitados = useNomesDigitados(db, L());
  const loja = t.loja;
  if (!loja) return null;
  const eu = (t.user?.email || "").toLowerCase();
  const dono = String(loja.ownerEmail || "").toLowerCase();
  // Acesso por link da IFTech (cliente sem acesso ao e-mail): mostra o nome do celular, não o e-mail interno.
  const nomeDoLink = (m) => Object.values(loja.acessosPorLink || {}).find((x) => x?.email === m)?.nome || "";
  const donosLink = loja.donosLink || [];
  const ehDono = (m) => m === dono || donosLink.includes(m);
  const souDono = ehDono(eu);

  async function mudar(corpo) {
    setBusy(true);
    setMsg("");
    try {
      await mesasApi("_membros", corpo);
      setEmail("");
      setMsg("Pronto!");
    } catch (e) {
      setMsg(e.message);
    }
    setBusy(false);
  }

  return (
    <div className="config-card" style={{ display: "block", textAlign: "left" }}>
      <h3 style={{ margin: "0 0 6px" }}>👥 Equipe</h3>
      <p style={{ margin: "0 0 10px", fontSize: 14, opacity: 0.8 }}>
        Quem entra no sistema da loja {loja.name ? `“${loja.name}”` : ""} com a conta Google.{" "}
        O nome aparece depois que a pessoa mexe em alguma coisa pelo celular dela.
      </p>
      <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
        {(loja.memberEmails || []).map((m) => (
          <li key={m} style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "6px 0", borderTop: "1px solid rgba(0,0,0,.08)", fontSize: 14 }}>
            <span style={{ wordBreak: "break-all" }}>
              {nomesDigitados[String(m).toLowerCase()] ? (
                <>
                  <strong>{nomesDigitados[String(m).toLowerCase()]}</strong>{" "}
                  <small style={{ opacity: 0.65 }}>
                    {ehAcessoPorLink(m) ? `📱 ${nomeDoLink(m) || "entrada por link"}` : m}
                  </small>
                </>
              ) : (
                `${ehAcessoPorLink(m) ? `📱 Entrada por link${nomeDoLink(m) ? ` (${nomeDoLink(m)})` : ""}` : m}`
              )}{" "}
              {ehDono(m) ? "(dono)" : ""}
            </span>
            {souDono && m !== dono && m !== eu && (
              <button disabled={busy} onClick={() => mudar({ remove: m })} style={{ border: "none", background: "none", color: "#b91c1c" }}>
                Remover
              </button>
            )}
          </li>
        ))}
      </ul>
      {souDono && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (email.trim()) mudar({ add: email.trim() });
          }}
          style={{ display: "flex", gap: 8, marginTop: 10 }}
        >
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="e-mail Google do garçom"
            className="equipe-email"
          />
          <button disabled={busy} className="equipe-add">
            Adicionar
          </button>
        </form>
      )}
      {msg && <p style={{ fontSize: 13, marginTop: 8 }}>{msg}</p>}
      <p style={{ fontSize: 13, marginTop: 12, opacity: 0.8 }}>
        Conectado como {ehAcessoPorLink(eu) ? `entrada por link${nomeDoLink(eu) ? ` (${nomeDoLink(eu)})` : ""}` : eu}.{" "}
        <button onClick={() => sair()} style={{ border: "none", background: "none", color: "#e11d48", padding: 0, textDecoration: "underline" }}>
          Sair
        </button>
      </p>
    </div>
  );
}
