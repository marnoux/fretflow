import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { registerSW } from "virtual:pwa-register";
import App from "./App";
import { AuthProvider } from "./context/AuthContext";
import { initIosAudioSession } from "./utils/iosAudioSession";
import "./index.css";

// Configure iOS audio session early so Web Audio bypasses the hardware silent switch
initIosAudioSession();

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
    <AuthProvider>
      <App />
    </AuthProvider>
  </StrictMode>,
);
