import { Minus, Square, X } from "@phosphor-icons/react";
import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";

export function WindowControls() {
  if (!isTauri()) return null;
  const run = (action: "minimize" | "toggleMaximize" | "close") => {
    const window = getCurrentWindow();
    void window[action]().catch((error: unknown) => console.error(error));
  };
  return (
    <div className="window-controls" role="group" aria-label="Controles de ventana">
      <button className="window-control" type="button" aria-label="Minimizar" title="Minimizar"
        onClick={() => run("minimize")}><Minus size={15} aria-hidden /></button>
      <button className="window-control" type="button" aria-label="Maximizar o restaurar" title="Maximizar o restaurar"
        onClick={() => run("toggleMaximize")}><Square size={13} aria-hidden /></button>
      <button className="window-control window-close" type="button" aria-label="Cerrar OpenPL" title="Cerrar OpenPL"
        onClick={() => run("close")}><X size={15} aria-hidden /></button>
    </div>
  );
}
