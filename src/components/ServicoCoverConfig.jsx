// Configurações → Serviço e cover. Nem toda casa cobra, e quem cobra nem sempre cobra todo dia:
// aqui a dona liga, desliga e marca os dias e o horário do cover. No salão o garçom ainda pode
// tirar de uma conta só, quando o cliente não quer pagar.
import { useEffect, useState } from "react";
import { doc, onSnapshot, setDoc } from "../firestore";
import { db } from "../firebase";
import { L } from "../loja";
import { DIAS } from "../utils/horario";
import { coverAgora, lerServicoCover, SERVICO_PARA } from "../utils/taxasMesa";
import { registrar } from "../utils/registro";

const moeda = (v) => (Number(v) || 0).toFixed(2).replace(".", ",");

export default function ServicoCoverConfig() {
  const [t, setT] = useState(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");

  useEffect(() => {
    return onSnapshot(
      doc(db, ...L(), "configuracoes", "loja"),
      (s) => setT(lerServicoCover(s.data()?.servicoCover)),
      () => setErro("Não deu para ler a configuração.")
    );
  }, []);

  async function salvar(novo) {
    const antes = t;
    setT(novo);
    setSalvando(true);
    setErro("");
    try {
      await setDoc(doc(db, ...L(), "configuracoes", "loja"), { servicoCover: novo }, { merge: true });
      registrar({ area: "dinheiro", acao: "Mudou serviço e cover", texto: resumo(novo) });
    } catch (e) {
      setT(antes); // não deixa a tela mentir que salvou
      setErro("Não deu para salvar. Tente de novo.");
    } finally {
      setSalvando(false);
    }
  }

  if (!t) return null;
  const cover = t.cover;
  const valendoAgora = coverAgora(t);

  return (
    <div className="config-card">
      <div className="config-icon">🧾</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <h2>Serviço e cover</h2>
        <p>O que entra na conta além do que foi consumido. Desligado, nada disso aparece para o garçom.</p>

        <h3 style={{ margin: "14px 0 2px", fontSize: 16 }}>Taxa de serviço (os 10% do garçom)</h3>
        <label className="config-linha">
          <input
            type="checkbox"
            checked={t.servico.ligado}
            onChange={(e) => salvar({ ...t, servico: { ...t.servico, ligado: e.target.checked } })}
          />
          <span>Cobrar a taxa de serviço</span>
        </label>
        {t.servico.ligado && (
          <label className="config-linha">
            <span>Quanto por cento</span>
            <input
              type="number"
              min="1"
              max="100"
              step="0.5"
              value={t.servico.pct}
              onChange={(e) => salvar({ ...t, servico: { ...t.servico, pct: Number(e.target.value) || 10 } })}
              style={{ width: 90 }}
            />
          </label>
        )}
        {t.servico.ligado && (
          <label className="config-linha">
            <span>A taxa é de quem</span>
            <select
              value={t.servico.para}
              onChange={(e) => salvar({ ...t, servico: { ...t.servico, para: e.target.value } })}
            >
              {Object.entries(SERVICO_PARA).map(([id, nome]) => (
                <option key={id} value={id}>{nome}</option>
              ))}
            </select>
          </label>
        )}
        {t.servico.ligado && (
          <p className="config-dica">
            Vale quando mais de um garçom atendeu a mesma mesa. O relatório por funcionário mostra quanto
            cada um juntou de taxa. Mudar aqui muda o relatório inteiro, inclusive os dias passados.
          </p>
        )}
        <p className="config-dica">
          Por lei o cliente pode não pagar. O garçom tira de uma conta só, com um toque, sem precisar de senha.
        </p>

        <h3 style={{ margin: "18px 0 2px", fontSize: 16 }}>Cover</h3>
        <label className="config-linha">
          <input
            type="checkbox"
            checked={cover.ligado}
            onChange={(e) => salvar({ ...t, cover: { ...cover, ligado: e.target.checked } })}
          />
          <span>Cobrar cover por pessoa</span>
        </label>
        {cover.ligado && (
          <>
            <label className="config-linha">
              <span>Valor por pessoa</span>
              <input
                type="number"
                min="0"
                step="0.5"
                value={cover.valor}
                onChange={(e) => salvar({ ...t, cover: { ...cover, valor: Number(e.target.value) || 0 } })}
                style={{ width: 110 }}
              />
            </label>
            <p className="config-dica">Marque os dias em que tem música. Sem marcar nenhum, vale todos os dias.</p>
            <div className="config-dias">
              {DIAS.map((nome, i) => {
                const marcado = cover.horario.dias.includes(i);
                return (
                  <button
                    key={nome}
                    type="button"
                    className={marcado ? "config-dia marcado" : "config-dia"}
                    aria-pressed={marcado}
                    onClick={() =>
                      salvar({
                        ...t,
                        cover: {
                          ...cover,
                          horario: {
                            ...cover.horario,
                            dias: marcado ? cover.horario.dias.filter((d) => d !== i) : [...cover.horario.dias, i].sort(),
                          },
                        },
                      })
                    }
                  >
                    {nome}
                  </button>
                );
              })}
            </div>
            <label className="config-linha">
              <span>Das</span>
              <input
                type="time"
                value={cover.horario.de}
                onChange={(e) => salvar({ ...t, cover: { ...cover, horario: { ...cover.horario, de: e.target.value } } })}
              />
              <span>às</span>
              <input
                type="time"
                value={cover.horario.ate}
                onChange={(e) => salvar({ ...t, cover: { ...cover, horario: { ...cover.horario, ate: e.target.value } } })}
              />
            </label>
            <p className="config-dica">
              Sem horário, vale o dia inteiro. Passa da meia-noite sem problema: das 22:00 às 02:00.
            </p>
            <p className={valendoAgora ? "config-ok" : "config-dica"}>
              {valendoAgora
                ? `Agora está valendo: R$ ${moeda(cover.valor)} por pessoa.`
                : "Agora não está valendo — fora do dia ou do horário."}
            </p>
          </>
        )}
        {salvando && <p className="config-dica">Salvando…</p>}
        {erro && <p className="config-erro">{erro}</p>}
      </div>
    </div>
  );
}

function resumo(t) {
  const partes = [];
  partes.push(t.servico.ligado ? `serviço ${t.servico.pct}%` : "sem serviço");
  partes.push(t.cover.ligado ? `cover R$ ${moeda(t.cover.valor)} por pessoa` : "sem cover");
  return partes.join(", ");
}
