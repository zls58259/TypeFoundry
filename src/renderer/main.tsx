import {installTheme} from "./theme.ts";
import React from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import "./styles/app.css";
import "./styles/components.css";
import "./styles/studio.css";
import "./styles/home.css";

import type { TypeFoundryApi } from "../shared/ipc.ts";

declare global {
  interface Window {
    typefoundry: TypeFoundryApi;
  }
}

installTheme();
const root = createRoot(document.getElementById("root")!);
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

// Give fonts/layout one paint, then tell the main process the first frame is ready.
requestAnimationFrame(() =>
  requestAnimationFrame(() => {
    setTimeout(() => window.typefoundry?.uiReady(), 120);
  }),
);
