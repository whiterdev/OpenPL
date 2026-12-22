// Registro central de comandos y atajos (diseño §7.7). Menús, tooltips y teclado leen de aquí.

export type CommandId =
  | "fetchAllRows"
  | "exportData"
  | "selectGridRows"
  | "copyGrid"
  | "execute"
  | "executeStatement"
  | "executeScript"
  | "cancel"
  | "commit"
  | "rollback"
  | "explainPlan"
  | "toggleSqlResults"
  | "palette"
  | "newSql"
  | "newTest"
  | "test"
  | "newCommand"
  | "newProgram"
  | "openProgram"
  | "undo"
  | "redo"
  | "indent"
  | "outdent"
  | "save"
  | "closeTab"
  | "closeAllTabs"
  | "spec"
  | "body"
  | "sideBySide"
  | "goToDefinition"
  | "goToDeclaration"
  | "goToImplementation"
  | "showSymbolCard"
  | "foldBlock"
  | "unfoldBlock"
  | "objectActions"
  | "complete"
  | "compareProgram"
  | "goToLine"
  | "find"
  | "replace"
  | "comment"
  | "duplicateLine"
  | "deleteLine"
  | "upperCase"
  | "lowerCase"
  | "formatCode"
  | "editData"
  | "rowForm"
  | "applyChanges"
  | "connect"
  | "disconnect"
  | "reconnect"
  | "checkConnection"
  | "checkAllSessions"
  | "toggleExplorer"
  | "refreshExplorer"
  | "searchSchema"
  | "statementHistory"
  | "autoReplace"
  | "expandScript"
  | "customizeUi"
  | "findNext"
  | "findPrev"
  | "nextTab"
  | "prevTab"
  | "moveTabLeft"
  | "moveTabRight"
  | "clearConsole"
  | "viewCell"
  | "checkUpdates"
  | "zoomIn"
  | "zoomOut"
  | "zoomReset"
  | "changelog";

export interface Command {
  id: CommandId;
  label: string;
  keys?: string;
  /** Teclas alternativas: funcionan igual pero los menús muestran solo `keys`. */
  alt?: string[];
  /** La ventana o función todavía no existe: se muestra deshabilitado con "Próximamente". */
  pending?: true;
}

const list: Command[] = [
  { id: "execute", label: "Ejecutar", keys: "F8" },
  { id: "executeStatement", label: "Ejecutar sentencia", keys: "Ctrl+Enter" },
  { id: "fetchAllRows", label: "Traer todas", keys: "Ctrl+Shift+End" },
  { id: "exportData", label: "Exportar CSV", keys: "Ctrl+Shift+X" },
  { id: "selectGridRows", label: "Seleccionar filas cargadas", keys: "Ctrl+A" },
  { id: "copyGrid", label: "Copiar", keys: "Ctrl+C" },
  { id: "executeScript", label: "Ejecutar script", keys: "Shift+F8" },
  { id: "cancel", label: "Cancelar ejecución", keys: "Shift+Escape" },
  { id: "commit", label: "Commit", keys: "F10" },
  { id: "rollback", label: "Rollback", keys: "Shift+F10" },
  { id: "explainPlan", label: "Plan de ejecución", keys: "F5" },
  { id: "toggleSqlResults", label: "Plegar o mostrar resultados", keys: "Ctrl+Shift+B" },
  { id: "palette", label: "Buscar comando", keys: "Ctrl+K" },
  { id: "newSql", label: "Nueva ventana SQL", keys: "Ctrl+N" },
  { id: "newTest", label: "Nueva ventana de prueba", keys: "Ctrl+Alt+T" },
  { id: "test", label: "Probar", keys: "Ctrl+T" },
  {
    id: "newCommand",
    label: "Nueva ventana de comando",
    keys: "Ctrl+Shift+N",
  },
  { id: "newProgram", label: "Nuevo programa", keys: "Ctrl+Alt+N" },
  { id: "openProgram", label: "Abrir programa", keys: "Ctrl+O" },
  { id: "undo", label: "Deshacer", keys: "Ctrl+Z" },
  { id: "redo", label: "Rehacer", keys: "Ctrl+Shift+Z", alt: ["Ctrl+Y"] },
  { id: "indent", label: "Aumentar sangría", keys: "Ctrl+]" },
  { id: "outdent", label: "Reducir sangría", keys: "Ctrl+[" },
  { id: "save", label: "Guardar", keys: "Ctrl+S" },
  { id: "closeTab", label: "Cerrar pestaña", keys: "Ctrl+W" },
  { id: "closeAllTabs", label: "Cerrar todas" },
  { id: "zoomIn", label: "Acercar", keys: "Ctrl+Plus" },
  { id: "zoomOut", label: "Alejar", keys: "Ctrl+-" },
  { id: "zoomReset", label: "Zoom al 100 %", keys: "Ctrl+0" },
  { id: "changelog", label: "Novedades" },
  { id: "spec", label: "Spec", keys: "Alt+S" },
  { id: "body", label: "Body", keys: "Alt+B" },
  { id: "sideBySide", label: "Spec y Body lado a lado", keys: "Ctrl+\\" },
  { id: "goToDefinition", label: "Ir a la definición", keys: "F12" },
  { id: "goToDeclaration", label: "Ir a la declaración", keys: "Ctrl+F12" },
  { id: "goToImplementation", label: "Ir a la implementación", keys: "Ctrl+Shift+F12" },
  { id: "showSymbolCard", label: "Mostrar ficha", keys: "Ctrl+Shift+Space" },
  { id: "foldBlock", label: "Plegar bloque", keys: "Alt+Shift+P" },
  { id: "unfoldBlock", label: "Desplegar bloque", keys: "Alt+Shift+A" },
  { id: "objectActions", label: "Acciones del objeto", keys: "Alt+Enter" },
  { id: "complete", label: "Completar", keys: "Ctrl+Space" },
  { id: "compareProgram", label: "Comparar con Oracle", keys: "Alt+Shift+D" },
  { id: "goToLine", label: "Ir a línea", keys: "Ctrl+G" },
  { id: "find", label: "Buscar", keys: "Ctrl+F" },
  { id: "replace", label: "Reemplazar", keys: "Ctrl+R", alt: ["Ctrl+H"] },
  { id: "findNext", label: "Buscar siguiente", keys: "F3" },
  { id: "findPrev", label: "Buscar anterior", keys: "Shift+F3" },
  { id: "comment", label: "Comentar líneas", keys: "Ctrl+/" },
  { id: "duplicateLine", label: "Duplicar línea", keys: "Ctrl+D" },
  { id: "deleteLine", label: "Borrar línea", keys: "Ctrl+Shift+K" },
  { id: "upperCase", label: "Mayúsculas", keys: "Ctrl+Shift+U" },
  { id: "lowerCase", label: "Minúsculas", keys: "Ctrl+Alt+U" },
  { id: "formatCode", label: "Formatear", keys: "Ctrl+Alt+L" },
  { id: "editData", label: "Editar datos", keys: "Ctrl+E" },
  { id: "rowForm", label: "Vista de formulario", keys: "Alt+Shift+F" },
  { id: "applyChanges", label: "Aplicar cambios", keys: "Ctrl+Shift+Enter" },
  { id: "connect", label: "Conectar", keys: "Ctrl+Shift+L" },
  { id: "disconnect", label: "Desconectar" },
  { id: "reconnect", label: "Reconectar" },
  { id: "checkConnection", label: "Comprobar conexión" },
  { id: "checkAllSessions", label: "Comprobar todas las sesiones" },
  {
    id: "toggleExplorer",
    label: "Mostrar u ocultar explorador",
    keys: "Ctrl+B",
  },
  {
    id: "refreshExplorer",
    label: "Refrescar explorador",
    keys: "Ctrl+Shift+R",
  },
  { id: "customizeUi", label: "Personalizar interfaz", keys: "Ctrl+," },
  { id: "searchSchema", label: "Buscar en el esquema", keys: "Ctrl+Shift+F" },
  { id: "statementHistory", label: "Historial de sentencias", keys: "Ctrl+Alt+H" },
  { id: "autoReplace", label: "Auto Replace", keys: "Ctrl+Alt+R" },
  { id: "expandScript", label: "Expandir script", keys: "Tab" },
  { id: "nextTab", label: "Pestaña siguiente", keys: "Ctrl+Tab" },
  { id: "prevTab", label: "Pestaña anterior", keys: "Ctrl+Shift+Tab" },
  {
    id: "moveTabLeft",
    label: "Mover pestaña a la izquierda",
    keys: "Ctrl+Shift+PageUp",
  },
  {
    id: "moveTabRight",
    label: "Mover pestaña a la derecha",
    keys: "Ctrl+Shift+PageDown",
  },
  { id: "clearConsole", label: "Limpiar consola", keys: "Ctrl+L" },
  { id: "viewCell", label: "Ver celda", keys: "Shift+Space" },
  { id: "checkUpdates", label: "Buscar actualizaciones" },
];

export const commands = Object.fromEntries(
  list.map((c) => [c.id, c]),
) as Record<CommandId, Command>;

/** "Ctrl+Shift+L" → "Ctrl Shift L"; "Shift+Escape" → "Shift Esc". */
export function formatKeys(keys: string): string {
  return keys
    .split("+")
    .map((k) => (k === "Escape" ? "Esc" : k === "Plus" ? "+" : k))
    .join(" ");
}

export interface KeyLike {
  key: string;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  metaKey: boolean;
  getModifierState?: (key: "AltGraph") => boolean;
}

/** Coincidencia exacta de modificadores y tecla. AltGr (Ctrl+Alt en Windows) escribe, no es atajo. */
export function matches(e: KeyLike, keys: string): boolean {
  if (e.getModifierState?.("AltGraph")) return false;
  const parts = keys.split("+");
  const last = parts[parts.length - 1];
  const key = last === "Space" ? " " : last;
  const mods = new Set(parts.slice(0, -1));
  if (mods.has("Ctrl") !== (e.ctrlKey || e.metaKey)) return false;
  if (mods.has("Shift") !== e.shiftKey) return false;
  if (mods.has("Alt") !== e.altKey) return false;
  return e.key.toLowerCase() === key.toLowerCase();
}

const WEBVIEW_KEYS = [
  "F5",
  "Ctrl+F5",
  "Ctrl+R",
  "Ctrl+Shift+R",
  "Ctrl+P",
  "Ctrl+U",
  "Ctrl+Shift+I",
  "Ctrl+Shift+J",
  "Ctrl+Shift+C",
  "F12",
  "F7",
  "Ctrl+F",
  "Ctrl+G",
  "Ctrl+Shift+G",
  "F3",
  "Shift+F3",
  "Ctrl+J",
  "Alt+ArrowLeft",
  "Alt+ArrowRight",
  "BrowserBack",
  "BrowserForward",
  "BrowserRefresh",
];

/**
 * Teclas que el webview usa para recargar, navegar, imprimir, ver fuente, devtools, buscar,
 * descargas, navegación con cursor o zoom.
 */
export function isWebviewKey(e: KeyLike): boolean {
  const ctrl = e.ctrlKey || e.metaKey;
  // El zoom va con o sin Shift según la distribución del teclado.
  if (ctrl && !e.altKey && ["+", "=", "-", "0"].includes(e.key)) {
    return !e.getModifierState?.("AltGraph");
  }
  return WEBVIEW_KEYS.some((k) => matches(e, k));
}

/**
 * Maneja una tecla contra el registro y devuelve true si una acción la manejó.
 * Solo se bloquea la tecla si la acción la manejó (no devolvió false) o si es del webview.
 */
/**
 * Zoom de letra. Va aparte de `matches` porque + y = dependen de la distribución del teclado,
 * con o sin Shift. Ctrl + rueda hace lo mismo.
 */
export function zoomCommand(e: KeyLike): "zoomIn" | "zoomOut" | "zoomReset" | null {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.getModifierState?.("AltGraph")) return null;
  if (e.key === "+" || e.key === "=") return "zoomIn";
  if (e.key === "-") return "zoomOut";
  if (e.key === "0" && !e.shiftKey) return "zoomReset";
  return null;
}

export function handleShortcut(
  e: KeyLike & { preventDefault: () => void },
  actions: Partial<Record<CommandId, () => void | boolean>>,
): boolean {
  const zoom = zoomCommand(e);
  if (zoom) {
    e.preventDefault();
    actions[zoom]?.();
    return true;
  }
  for (const c of list) {
    const bound = [c.keys, ...(c.alt ?? [])];
    if (!bound.some((k) => k && matches(e, k))) continue;
    const run = actions[c.id];
    if (run && run() !== false) {
      e.preventDefault();
      return true;
    }
    break;
  }
  if (isWebviewKey(e)) e.preventDefault();
  return false;
}
