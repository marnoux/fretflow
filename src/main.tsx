import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { registerSW } from "virtual:pwa-register";
import App from "./App";
import { PracticeProvider } from "./context/PracticeContext";
import "./index.css";

// Automatically register and update the offline-first PWA service worker
registerSW({
  immediate: true,
});

const rootElement = document.getElementById("root");
if (!rootElement) {
  throw new Error("Root element #root not found in document.");
}

createRoot(rootElement).render(
  <StrictMode>
    <PracticeProvider>
      <App />
    </PracticeProvider>
  </StrictMode>,
);
