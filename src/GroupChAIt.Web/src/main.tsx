import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { api } from "./api";
import { applyAppearance, DEFAULT_APPEARANCE, parseAppearance } from "./theme";
import "./styles.css";

async function start() {
  let appearance = DEFAULT_APPEARANCE;
  let appearanceError: string | null = null;
  try {
    appearance = parseAppearance(await api.appearance(AbortSignal.timeout(5000)));
  } catch (error) {
    appearanceError = `Appearance could not be loaded; using Light for now. ${error instanceof Error ? error.message : String(error)}`;
  }
  applyAppearance(appearance, window.matchMedia("(prefers-color-scheme: dark)").matches);
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App initialAppearance={appearance} appearanceError={appearanceError} />
    </StrictMode>,
  );
}

void start();
