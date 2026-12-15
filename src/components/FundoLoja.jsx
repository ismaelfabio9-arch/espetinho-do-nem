// Plano de fundo da loja (Configurações → Plano de fundo): uma imagem no fundo de todas as telas da
// equipe, com um véu da cor do tema por cima para o texto continuar fácil de ler.
// Fica em configuracoes/fundo ({ img: data URL webp/jpeg, veu: 0.55–0.9 }); só o dono troca.
import { useEffect, useState } from "react";
import { doc, onSnapshot, setDoc } from "../firestore";
import { db } from "../firebase";
import { L } from "../loja";
import { useSouDono } from "../tenant";
import { registrar } from "../utils/registro";
import "./FundoLoja.css";

const VEUS = [
  { id: 0.62, nome: "Imagem forte" },
  { id: 0.78, nome: "Médio" },
  { id: 0.88, nome: "Bem suave" },
];

const chaveCache = () => `fundoLoja:${L().join("/")}`;
function lerCache() {
  try {
    return JSON.parse(localStorage.getItem(chaveCache()) || "null");
  } catch {
    return null;
  }
}

/** O fundo salvo (null = sem fundo). Guarda uma cópia no aparelho para aparecer na hora ao abrir. */
export function useFundoLoja() {
  const [fundo, setFundo] = useState(lerCache);
  useEffect(
    () =>
      onSnapshot(
        doc(db, ...L(), "configuracoes", "fundo"),
        (snap) => {
          const d = snap.exists() ? snap.data() : null;
          const novo = d?.img ? { img: d.img, veu: Number(d.veu) || 0.78 } : null;
          setFundo(novo);
          try {
            if (novo) localStorage.setItem(chaveCache(), JSON.stringify(novo));
            else localStorage.removeItem(chaveCache());
          } catch {
            /* sem espaço no aparelho: só não guarda a cópia */
          }
        },
        () => {}
      ),
    []
  );
  return fundo;
}

/** A camada da imagem, atrás de tudo. */
export default function FundoLoja() {
  const fundo = useFundoLoja();
  useEffect(() => {
    document.body.classList.toggle("com-fundo", !!fundo);
    return () => document.body.classList.remove("com-fundo");
  }, [fundo]);
  if (!fundo) return null;
  return <div className="fundo-loja" aria-hidden="true" style={{ backgroundImage: `url("${fundo.img}")`, "--veu": fundo.veu }} />;
}

/** Diminui a imagem (até 1600 px) e vira webp leve, para caber no banco e abrir rápido. */
async function prepararImagem(arquivo) {
  const url = URL.createObjectURL(arquivo);
  try {
    const img = await new Promise((ok, erro) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = erro;
      i.src = url;
    });
    for (const [lado, q] of [[1600, 0.72], [1280, 0.6], [1000, 0.5], [800, 0.45]]) {
      const k = Math.min(1, lado / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * k);
      c.height = Math.round(img.height * k);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      let dados = c.toDataURL("image/webp", q);
      if (!dados.startsWith("data:image/webp")) dados = c.toDataURL("image/jpeg", q);
      if (dados.length < 700000) return dados;
    }
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Configurações → Plano de fundo (só o dono). */
export function FundoLojaConfig() {
  const souDono = useSouDono();
  const fundo = useFundoLoja();
  const [msg, setMsg] = useState("");
  const [indo, setIndo] = useState(false);
  if (!souDono) return null;
  const aviso = (t) => {
    setMsg(t);
    setTimeout(() => setMsg(""), 3000);
  };
  async function escolher(e) {
    const arquivo = e.target.files?.[0];
    e.target.value = "";
    if (!arquivo) return;
    if (!/^image\//.test(arquivo.type)) return aviso("Escolha uma imagem (foto, JPG, PNG).");
    setIndo(true);
    try {
      const img = await prepararImagem(arquivo);
      if (!img) return aviso("Imagem grande demais. Tente outra.");
      await setDoc(doc(db, ...L(), "configuracoes", "fundo"), { img, veu: fundo?.veu || 0.78, em: new Date().toISOString() });
      registrar({ area: "cardapio", acao: "Trocou o plano de fundo", texto: "Plano de fundo do sistema" });
      aviso("Plano de fundo salvo. Aparece em todos os aparelhos da loja.");
    } catch {
      aviso("Não deu para salvar a imagem. Tente de novo.");
    } finally {
      setIndo(false);
    }
  }
  async function mudarVeu(veu) {
    if (!fundo) return;
    await setDoc(doc(db, ...L(), "configuracoes", "fundo"), { veu }, { merge: true }).catch(() => aviso("Não deu para salvar."));
  }
  async function tirar() {
    await setDoc(doc(db, ...L(), "configuracoes", "fundo"), { img: "", veu: fundo?.veu || 0.78 }).catch(() => aviso("Não deu para tirar."));
    registrar({ area: "cardapio", acao: "Tirou o plano de fundo", texto: "Plano de fundo do sistema" });
  }
  return (
    <div className="config-card fundo-config">
      <div className="config-icon">🖼️</div>
      <div style={{ flex: 1 }}>
        <h2>Plano de fundo</h2>
        <p>Uma imagem (a logo da loja, por exemplo) no fundo de todas as telas.</p>
        {fundo && <div className="fundo-previa" style={{ backgroundImage: `url("${fundo.img}")` }} />}
        <div className="fundo-botoes">
          <label className="fundo-btn">
            {indo ? "Salvando…" : fundo ? "Trocar imagem" : "Escolher imagem"}
            <input type="file" accept="image/*" onChange={escolher} disabled={indo} hidden />
          </label>
          {fundo && (
            <button type="button" className="fundo-btn fundo-btn-tirar" onClick={tirar}>
              Tirar fundo
            </button>
          )}
        </div>
        {fundo && (
          <div className="fundo-veus" role="group" aria-label="Quanto a imagem aparece">
            {VEUS.map((v) => (
              <button key={v.id} type="button" className={Math.abs(fundo.veu - v.id) < 0.01 ? "ativo" : ""} onClick={() => mudarVeu(v.id)}>
                {v.nome}
              </button>
            ))}
          </div>
        )}
        {msg && <p className="fundo-msg">{msg}</p>}
      </div>
    </div>
  );
}
