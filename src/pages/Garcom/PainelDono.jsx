// Painel do Dono: para quem tem 2 ou mais lojas do Sistema de Mesas (combo). Cada loja continua
// separada; aqui o dono vê cada uma e o total somado, sem calculadora. O login é só desta tela e
// fica na memória: saiu, fechou ou trocou de aba, o painel fecha e pede o login de novo.
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { onAuthStateChanged } from "firebase/auth";
import { collection, getDocs, onSnapshot, query, where } from "../../firestore";
import { authDono, dbDono, entrarDono, sairDono } from "../../donoAuth";
import PainelDonoVisao from "./PainelDonoVisao";
import ReabrirCaixa from "../../components/ReabrirCaixa";
import SistemasDoDono from "./SistemasDoDono";
import { getLoja } from "../../loja";
import { auth } from "../../firebase";
import { escolherLoja, getTenant } from "../../tenant";
import { useRecurso } from "../../recursos";
import "../../styles/Garcom/PainelDono.css";

export default function PainelDono() {
  const navigate = useNavigate();
  const [user, setUser] = useState(null);
  const [entrando, setEntrando] = useState(false);
  const [erro, setErro] = useState("");
  const [lojas, setLojas] = useState(null);
  // Todas as lojas que esta conta acessa (dono ou da equipe), para trocar de loja.
  const [acessos, setAcessos] = useState([]);
  const [periodo, setPeriodo] = useState("hoje");
  const [atualizadoEm, setAtualizadoEm] = useState("");
  const sistemasLigado = useRecurso("sistemas-dono");
  const [indo, setIndo] = useState("");
  const [erroTroca, setErroTroca] = useState("");

  // Entra na outra loja com este celular. Se o login deste celular ainda não é daquela loja, o dono
  // libera (o celular passa a abrir as duas lojas, como um celular de cada uma).
  async function entrarNaLoja(id) {
    setIndo(id);
    setErroTroca("");
    try {
      const eu = auth.currentUser;
      if (eu && !(getTenant().lojas || []).some((l) => l.id === id)) {
        const res = await fetch("/mesas/api/_levar-aparelho", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${(await authDono.currentUser?.getIdToken()) || ""}` },
          body: JSON.stringify({ lojaId: id, origem: getLoja(), aparelho: await eu.getIdToken() }),
        });
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          throw new Error(d.error || "Não deu para abrir a loja agora. Tente de novo.");
        }
      }
      escolherLoja(id);
    } catch (e) {
      setErroTroca(e.message || "Não deu para abrir a loja agora. Confira a internet e tente de novo.");
      setIndo("");
    }
  }

  // Sai do painel: encerra o login do dono (não fica salvo) e volta.
  const fechar = useCallback(() => {
    sairDono();
    setUser(null);
    setLojas(null);
    setAcessos([]);
  }, []);

  useEffect(() => onAuthStateChanged(authDono, (u) => setUser(u)), []);
  // Saiu da tela, trocou de aba ou fechou: o acesso acaba.
  useEffect(() => {
    const some = () => document.visibilityState === "hidden" && fechar();
    document.addEventListener("visibilitychange", some);
    window.addEventListener("pagehide", fechar);
    return () => {
      document.removeEventListener("visibilitychange", some);
      window.removeEventListener("pagehide", fechar);
      sairDono();
    };
  }, [fechar]);

  const carregar = useCallback(async (u) => {
    setErro("");
    setLojas(null);
    try {
      const email = String(u.email || "").toLowerCase();
      const snap = await getDocs(query(collection(dbDono, "mesasLojas"), where("memberEmails", "array-contains", email)));
      const todas = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      setAcessos(todas.filter((l) => l.active !== false).map((l) => ({ id: l.id, nome: l.name || "Loja" })).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")));
      const minhas = todas
        .filter((l) => String(l.ownerEmail || "").toLowerCase() === email && l.active === true)
        .sort((a, b) => String(a.name).localeCompare(String(b.name), "pt-BR"));
      const comDados = await Promise.all(
        minhas.map(async (l) => {
          // O relatório gerencial de cada loja era lido inteiro aqui e jogado fora: nada nesta tela
          // usa "dias". É uma coleção que cresce para sempre, então eram milhares de leituras por
          // abertura, em cada loja, à toa - parte do que estourava a cota diária do banco.
          const [hoje, abertos] = await Promise.all([
            getDocs(collection(dbDono, "mesasLojas", l.id, "vendasDia")),
            getDocs(collection(dbDono, "mesasLojas", l.id, "pedidos")).catch(() => ({ docs: [] })),
          ]);
          return { id: l.id, nome: l.name || "Loja", membros: Array.isArray(l.memberEmails) ? l.memberEmails.length : null, hoje: hoje.docs.map((d) => d.data()), abertos: abertos.docs.map((d) => d.data()) };
        })
      );
      setLojas(comDados);
      setAtualizadoEm(new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }));
    } catch (e) {
      console.error("Painel do Dono:", e);
      setErro("Não foi possível carregar as lojas. Confira a internet e tente de novo.");
      setLojas([]);
    }
  }, []);

  useEffect(() => {
    if (user) carregar(user);
  }, [user, carregar]);

  // Ao vivo: as vendas de hoje e o que está aberto em cada loja se atualizam sozinhos (sem tocar em Atualizar).
  const idsLojas = (lojas || []).map((l) => l.id).join(",");
  useEffect(() => {
    if (!user || !idsLojas) return undefined;
    const trocar = (id, campo, docs) =>
      setLojas((ls) => (ls ? ls.map((l) => (l.id === id ? { ...l, [campo]: docs.map((d) => d.data()) } : l)) : ls));
    const marcar = () => setAtualizadoEm(new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }));
    const parar = idsLojas.split(",").flatMap((id) => [
      onSnapshot(collection(dbDono, "mesasLojas", id, "vendasDia"), (s) => { trocar(id, "hoje", s.docs); marcar(); }, () => {}),
      onSnapshot(collection(dbDono, "mesasLojas", id, "pedidos"), (s) => { trocar(id, "abertos", s.docs); marcar(); }, () => {}),
    ]);
    return () => parar.forEach((f) => f());
  }, [user, idsLojas]);

  async function entrar() {
    setEntrando(true);
    setErro("");
    try {
      await entrarDono();
    } catch (e) {
      if (e?.code !== "auth/popup-closed-by-user") setErro("Não deu para entrar. Abra no navegador (Chrome) e tente de novo.");
    }
    setEntrando(false);
  }

  return (
    <div className="container dono-pagina">
      <div className="no-print">
        <button type="button" className="voltar" onClick={() => { fechar(); navigate("/config"); }}>← Voltar</button>
      </div>
      {/* Os sistemas do dono (esta e as outras lojas, o Delivery…): abre direto, sem passar pelo site. */}
      {user && sistemasLigado && <SistemasDoDono uid={user.uid} lojaAtual={getLoja()} onEntrarLoja={entrarNaLoja} />}
      {/* Dono com 2 ou mais lojas: entra em qualquer uma daqui (o aparelho passa a abrir a loja escolhida). */}
      {user && !sistemasLigado && acessos.length > 1 && (
        <section className="dono-sistemas no-print" aria-label="Trocar de loja">
          <h2>Trocar de loja</h2>
          <div className="dono-sistemas-lista">
            {acessos.map((l) => {
              const aqui = l.id === getLoja();
              return (
                <div key={l.id} className="dono-sistema mesas">
                  <span className="dono-sistema-ic" aria-hidden="true">🍽️</span>
                  <span className="dono-sistema-txt">
                    <b>{l.nome}</b>
                    <small>{aqui ? "você está nesta loja" : "Sistema de Mesas"}</small>
                  </span>
                  <span className="dono-sistema-btns">
                    {aqui ? <span className="dono-aqui">Aberta</span> : <button type="button" onClick={() => entrarNaLoja(l.id)} disabled={!!indo}>{indo === l.id ? "Abrindo…" : "Entrar"}</button>}
                  </span>
                </div>
              );
            })}
          </div>
          {erroTroca && <p className="dono-erro">{erroTroca}</p>}
        </section>
      )}

      {!user ? (
        <div className="dono-entrar">
          <div className="dono-icone" aria-hidden="true">🏪</div>
          <h1>Painel do Dono</h1>
          <p>Cada uma das suas lojas e o total somado, num lugar só. Só o dono entra, com a conta Google dele.</p>
          <p className="dono-aviso">🔒 O acesso não fica salvo neste aparelho: saiu desta tela, ele fecha.</p>
          <button type="button" className="dono-btn" onClick={entrar} disabled={entrando}>
            {entrando ? <><span className="girando" aria-hidden="true" />Entrando…</> : "Entrar com a conta do dono"}
          </button>
          {erro && <p className="dono-erro">{erro}</p>}
        </div>
      ) : !lojas ? (
        <p className="dono-carregando"><span className="if-carrega" aria-hidden="true"><i /></span>Carregando as lojas…</p>
      ) : lojas.length < 2 ? (
        <div className="dono-entrar">
          <div className="dono-icone" aria-hidden="true">🏪</div>
          <h1>Painel do Dono</h1>
          <p>
            {lojas.length === 0
              ? `Não achamos lojas no nome de ${user.email}.`
              : `O Painel do Dono é para quem tem 2 ou mais lojas. ${user.email} tem 1 loja.`}{" "}
            Para abrir outra loja com 20% de desconto, vá em Minha conta no site da IFTech.
          </p>
          {erro && <p className="dono-erro">{erro}</p>}
          <button type="button" className="dono-btn secundario" onClick={fechar}>Sair</button>
        </div>
      ) : (
        <>
          <PainelDonoVisao lojas={lojas} periodo={periodo} setPeriodo={setPeriodo} email={user.email} atualizadoEm={atualizadoEm} onAtualizar={() => carregar(user)} onPdf={() => window.print()} onSair={fechar} />
          <ReabrirCaixa db={dbDono} lojas={lojas.map((l) => ({ id: l.id, nome: l.nome }))} />
        </>
      )}
      {!user && <p className="dono-rodape no-print"><Link to="/config">Voltar para Configurações</Link></p>}
    </div>
  );
}
