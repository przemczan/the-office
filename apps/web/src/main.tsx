import "./zod-without-eval.ts";
import "@the-office/ui/styles.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app.tsx";
import { installConsoleBuffer } from "./shell/page-bridge/console-buffer.ts";
import { observeNetwork } from "./shell/page-bridge/network-log.ts";

// Every tab keeps its console and requests, so a share finds what happened before it.
installConsoleBuffer();
observeNetwork();

const root = document.getElementById("root");
if (root === null) throw new Error("index.html has no #root to render The Office into.");

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
