import React from "react";
import ReactDOM from "react-dom/client";
import "./index.css";
import App from "./App";

const root = ReactDOM.createRoot(document.getElementById("root"));

root.render(
  <App />
);

// Sistema de Mesas no site da IFTech: guarda o sistema no aparelho para abrir sem internet (public/sw.js).
if (process.env.REACT_APP_MULTI === "1" && process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register(`${process.env.PUBLIC_URL}/sw.js`, { scope: `${process.env.PUBLIC_URL}/` }).catch(() => {});
  });
}