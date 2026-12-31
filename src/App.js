import EntrarPorLink from "./components/EntrarPorLink";
import CardapioOnline from "./pages/Cliente/CardapioOnline";
import AcompanharPedido from "./pages/Cliente/AcompanharPedido";
import { BrowserRouter, Routes, Route, useParams } from "react-router-dom";
import Avisos from "./components/Avisos";
import { MULTI } from "./loja";
import LojaGate, { LojaDoEndereco } from "./components/LojaGate";

import { useEffect } from "react";
import { bloquear as bloquearSenha } from "./utils/senhaDona";
import TrancaCozinha from "./components/TrancaCozinha";
import AvisoPronto from "./components/AvisoPronto";
import PerguntarNome from "./components/PerguntarNome";
import "./App.css";
import Dashboard from "./pages/Garcom/Dashboard";
import MesaDetalhe from "./pages/Garcom/MesaDetalhe";
import Viagem from "./pages/Garcom/Viagem";
import Pedidos from "./pages/Garcom/Pedidos";
import Cozinha from "./pages/Garcom/Cozinha";
import Balcao from "./pages/Garcom/Balcao";
import Mesas from "./pages/Garcom/Mesas";
import Config from "./pages/Garcom/Config";
import ConfiguracaoImpressora from "./pages/Garcom/ConfiguracaoImpressora";
import ConectarImpressoraBluetooth from "./pages/Garcom/ConectarImpressoraBluetooth";
import Notificacoes from "./pages/Garcom/Notificacoes";
import CardapioMesa from "./pages/Cliente/CardapioMesa";
import QrCodes from "./pages/Garcom/QrCodes";
import SemInternet from "./components/SemInternet";
import VersaoNova from "./components/VersaoNova";
import ErroTela from "./components/ErroTela";
import Atalhos from "./components/Atalhos";
import NovoPedido from "./pages/Garcom/NovoPedido";
import PainelDono from "./pages/Garcom/PainelDono";
import SeLigado from "./components/SeLigado";
import { NotaFiscalArea } from "./components/NotaFiscal";
import EstacaoImpressao from "./components/EstacaoImpressao";
import FundoLoja from "./components/FundoLoja";
import AvisosSom from "./components/AvisosSom";
import AutoImpressaoEntrega from "./components/AutoImpressaoEntrega";
import { Vendas, CardapioArea, Dinheiro } from "./pages/Garcom/Areas";
import { Navigate, useLocation } from "react-router-dom";
// Por último: no computador as telas usam a largura da tela (o resto foi feito para o celular).
import "./styles/computador.css";


function App() {
 useEffect(() => {
  const tema = localStorage.getItem("tema");

  // Telas do cliente (QR da mesa e cardápio online) são sempre claras.
  const telaCliente = /mesa-cliente\/|\/c\/[^/]+\/(cardapio|mesa-cliente|pedido)/.test(window.location.pathname + window.location.hash);
  if (tema === "dark" && !telaCliente) {
    document.body.classList.add("dark");
  }
}, []);
  // Link curto do cardápio (iftechpe.com.br/<apelido>): o servidor marca a loja num <meta> e abrimos
  // o cardápio direto, sem o roteador (a URL fica curta, sem /mesas/c/<código>).
  const lojaCurta = typeof document !== "undefined" ? document.querySelector('meta[name="cardapio-loja"]')?.content || "" : "";
  if (MULTI && lojaCurta) {
    return (
      <ErroTela>
        <Avisos />
        <LojaDoEndereco id={lojaCurta}>
          <CardapioOnline />
        </LojaDoEndereco>
      </ErroTela>
    );
  }
  return (

    <BrowserRouter basename={MULTI ? "/mesas" : undefined}>
      {MULTI && <BarraNoFim />}
      <VersaoNova />
      <SemInternet />
      <Avisos />
      <Routes>
        {MULTI && <Route path="/c/:loja/mesa-cliente/:mesa" element={<MesaDaLoja />} />}
        {MULTI && <Route path="/c/:loja/cardapio" element={<CardapioDaLoja />} />}
        {MULTI && <Route path="/c/:loja/totem" element={<TotemDaLoja />} />}
        {MULTI && <Route path="/c/:loja/pedido/:pedidoId" element={<PedidoDaLoja />} />}
        {MULTI && <Route path="/entrar" element={<EntrarPorLink />} />}
        {!MULTI && <Route path="/mesa-cliente/:mesa" element={<ErroTela><CardapioMesa /></ErroTela>} />}
        <Route path="/*" element={MULTI ? <LojaGate><TelasEquipe /></LojaGate> : <TelasEquipe />} />
      </Routes>
    </BrowserRouter>
  );
}

/**
 * O Painel fica em "/mesas" (sem a barra no fim) e o app instalado no computador só considera seu o
 * que começa com "/mesas/": fora disso o Chrome mostra uma faixa branca com o endereço. Põe a barra.
 */
function BarraNoFim() {
  const { pathname } = useLocation();
  useEffect(() => {
    if (window.location.pathname === "/mesas") {
      window.history.replaceState(window.history.state, "", "/mesas/" + window.location.search + window.location.hash);
    }
  }, [pathname]);
  return null;
}

/** Cardápio da mesa numa loja do site da IFTech (sem login). */
function MesaDaLoja() {
  const { loja } = useParams();
  return (
    <ErroTela>
      <LojaDoEndereco id={loja}>
        <CardapioMesa />
      </LojaDoEndereco>
    </ErroTela>
  );
}

/** Cardápio online da loja (pedido de casa, plano Premium; sem login). */
function CardapioDaLoja() {
  const { loja } = useParams();
  return (
    <ErroTela>
      <LojaDoEndereco id={loja}>
        <CardapioOnline />
      </LojaDoEndereco>
    </ErroTela>
  );
}

/** Autoatendimento: tablet/totem da própria loja, o cliente monta o pedido e paga no Pix (sem login). */
function TotemDaLoja() {
  const { loja } = useParams();
  return (
    <ErroTela>
      <LojaDoEndereco id={loja}>
        <CardapioOnline totem />
      </LojaDoEndereco>
    </ErroTela>
  );
}

/** Acompanhar o pedido na loja (tipo a tela de acompanhamento do iFood; sem login). */
function PedidoDaLoja() {
  const { loja, pedidoId } = useParams();
  return (
    <ErroTela>
      <LojaDoEndereco id={loja}>
        <AcompanharPedido pedidoId={pedidoId} />
      </LojaDoEndereco>
    </ErroTela>
  );
}

/** Endereço antigo → aba da área nova (mantém o que vier depois do "?"). */
function Para({ to }) {
  const { search } = useLocation();
  const extra = search.replace(/^\?/, "");
  return <Navigate to={extra ? `${to}${to.includes("?") ? "&" : "?"}${extra}` : to} replace />;
}

/** Telas do garçom e do dono. */
/** Saiu do Dinheiro, do Preço certo ou das Configurações: a senha da dona volta a ser pedida. */
function BloqueioSenha() {
  const { pathname } = useLocation();
  useEffect(() => {
    if (!["/dinheiro", "/vendas", "/config", "/cardapio", "/caixa", "/relatorio"].some((r) => pathname.startsWith(r))) bloquearSenha();
  }, [pathname]);
  return null;
}

function TelasEquipe() {
  return (
    <>
    <TrancaCozinha />
    <BloqueioSenha />
    <Atalhos />
    <EstacaoImpressao />
    <FundoLoja />
    <AvisosSom />
    <AvisoPronto />
    <PerguntarNome />
    <AutoImpressaoEntrega />
    <Routes>
      <Route path="/" element={<Dashboard />} />
      <Route path="/pedidos" element={<Pedidos />} />
      <Route path="/cozinha" element={<Cozinha />} />
      <Route path="/balcao" element={<Balcao />} />
      <Route path="/mesas" element={<Mesas />} />
      <Route path="/config" element={<Config />} />
      <Route path="/config/impressora" element={<ConfiguracaoImpressora />} />
      <Route path="/config/impressora/bluetooth" element={<ConectarImpressoraBluetooth />} />
      <Route path="/notificacoes" element={<Notificacoes />} />
      {/* As 3 áreas */}
      <Route path="/vendas" element={<Vendas />} />
      <Route path="/cardapio" element={<CardapioArea />} />
      <Route path="/dinheiro" element={<Dinheiro />} />
      {/* Endereços antigos: caem na aba certa da área nova */}
      <Route path="/caixa" element={<Para to="/vendas?aba=caixa" />} />
      <Route path="/historico-mesas" element={<Para to="/vendas?aba=hoje" />} />
      <Route path="/historico" element={<Para to="/vendas?aba=dias" />} />
      <Route path="/relatorio" element={<Para to="/vendas?aba=relatorio" />} />
      <Route path="/produtos" element={<Para to="/cardapio?aba=produtos" />} />
      <Route path="/cardapio-hoje" element={<Para to="/cardapio?aba=hoje" />} />
      <Route path="/estoque" element={<Para to="/cardapio?aba=estoque&sub=dia" />} />
      <Route path="/materia-prima" element={<Para to="/cardapio?aba=ingredientes" />} />
      <Route path="/financas" element={<Para to="/dinheiro" />} />
      <Route path="/mesa/:id" element={<MesaDetalhe />} />
      <Route path="/viagem" element={<SeLigado recurso="viagem"><Viagem /></SeLigado>} />
      {MULTI && <Route path="/nota" element={<SeLigado recurso="nota-fiscal"><NotaFiscalArea /></SeLigado>} />}
      <Route path="/qrcodes" element={<QrCodes />} />
      <Route path="/novo" element={<NovoPedido />} />
      {MULTI && <Route path="/dono" element={<PainelDono />} />}
    </Routes>
    </>
  );
}

export default App;