import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../../index.css";
import { SpikeApp } from "./SpikeApp";

const rootElement = document.getElementById("root");
if (!rootElement) throw new Error("Root element #root not found in document.");

createRoot(rootElement).render(
  <StrictMode>
    <SpikeApp />
  </StrictMode>,
);
