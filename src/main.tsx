import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";

function mount() {
  ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
}

// Sur WebKitGTK, appliquer la politique de lecture avant de créer le décodeur.
// Le rechargement natif ouvre directement le document final, sans minuterie.
if (location.search === "?live=true&prime=1") {
  history.replaceState(null, "", "?live=true");
  import("@tauri-apps/api/core").then(({ invoke }) => invoke("prime_live_webview"))
    .catch(mount);
} else mount();
