import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  CaretDown,
  CheckCircle,
  ClockCounterClockwise,
  GithubLogo,
  WarningCircle,
  MagnifyingGlass,
  Moon,
  Plus,
  SidebarSimple,
  Sun,
  X,
} from "@phosphor-icons/react";
import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { api } from "./api";
import { loadLegacyBackground, loadWorkspaceBackground } from "./workspaceBackground";
import { StartupCheck } from "./components/StartupCheck";
import { WindowControls } from "./components/WindowControls";
import { LoginDialog } from "./components/LoginDialog";
import { ConnectionBar } from "./components/ConnectionBar";
import { MenuBar, type MenuDef } from "./components/MenuBar";
import { ObjectBrowser, SchemaSearch } from "./components/ObjectBrowser";
import { AutoReplaceDialog } from "./components/AutoReplaceDialog";
import { ToolsDialog } from "./components/ToolsDialog";
import { ChangelogDialog } from "./components/ChangelogDialog";
import { markSeen, unseenRelease } from "./changelog";
import { version as appVersion } from "../package.json";
import { ObjectInspector, type Inspection } from "./components/ObjectInspector";
import { ObjectDraftDialog } from "./components/ObjectDraftDialog";
import { TableEditor } from "./components/TableEditor";
import { createDraft, dropDraft, jobActions, jobDraft, privilegesQuery } from "./objectDraft";
import { hasObjectDdl } from "./objectMenu";
import type { CompileSession, ProgramActions } from "./components/ProgramWindow";
import { pendingDiscardMessage } from "./gridEdits";
import { neighbor, reorder } from "./tabs";
import { captureWorkspace, validateWorkspace } from "./workspace";
import { Logo } from "./components/Logo";
import { ContextMenu, type ContextItem } from "./components/ContextMenu";
import { EditorView } from "@codemirror/view";
import { selectAll } from "@codemirror/commands";
import { closeNotice, closeScopes, discardMessage, planClose } from "./closeTabs";
import { ZoomContext, loadZoom, saveZoom, stepZoom, zoomLabel } from "./zoom";
import { cleanProgramHeader, objectName } from "./sqlName";
import { CommandPalette } from "./components/CommandPalette";
import { routineDraft, type RoutineOverload } from "./routineTest";
import { parseTestFile, type TestSettings } from "./testFile";
import { newWindowTemplates } from "./newWindows";
import { TransactionDialog } from "./components/TransactionDialog";
import { UpdateDialog } from "./components/UpdateDialog";
import { UpdateBadge } from "./components/UpdateBadge";
import { createSymbolSources } from "./symbolSources";
import { runCheck, tauriUpdater, type AvailableUpdate } from "./updater";
import { ThemeDialog, toggleThemeMode } from "./components/ThemeDialog";
import { activeTheme } from "./themes";
import { completionCatalog } from "./useCompletionCatalog";
import type { CompletionCatalog } from "./programCompletion";
import {
  commands,
  formatKeys,
  handleShortcut,
  isWebviewKey,
  matches,
  type CommandId,
} from "./keymap";
import {
  describeError,
  type ActiveConnection,
  type ClientInfo,
  type ObjectInfo,
  type ProgramPart,
  type SessionState,
  type Workspace,
} from "./types";
import "./App.css";
import "./components/ProgramWindow.css";

const ProgramWindow = lazy(() =>
  import("./components/ProgramWindow").then((module) => ({
    default: module.ProgramWindow,
  })),
);
const SqlWindow = lazy(() =>
  import("./components/SqlWindow").then((module) => ({
    default: module.SqlWindow,
  })),
);

const TAB_DRAG_TYPE = "application/x-openpl-tab";
const sqlTabActions = [
  "executeStatement",
  "execute",
  "showSymbolCard",
  "goToDefinition",
  "goToDeclaration",
  "goToImplementation",
  "executeScript",
  "explainPlan",
  "toggleSqlResults",
  "fetchAllRows",
  "exportData",
  "cancel",
  "commit",
  "rollback",
  "editData",
  "rowForm",
  "applyChanges",
  "save",
  "complete",
  "foldBlock",
  "unfoldBlock",
  "goToLine",
  "find",
  "replace",
  "findNext",
  "findPrev",
  "comment",
  "duplicateLine",
  "deleteLine",
  "upperCase",
  "lowerCase",
  "undo",
  "redo",
  "indent",
  "outdent",
] as const;

interface ProgramTab {
  id: string;
  label: string;
  connection?: ActiveConnection;
  object?: Pick<ObjectInfo, "owner" | "name" | "object_type">;
  table?: { object: ObjectInfo; create?: boolean };
  readOnly: boolean;
  dirty: boolean;
  parts?: ProgramPart[];
  error?: string;
  fileName?: string;
  workspaceProfileId?: string;
  load?: symbol;
  /** Posición pedida por "Ir a la definición" desde otra ventana. */
  target?: { partKind: string; line: number; column: number };
  /** Ventana SQL: sesión propia, texto inicial y estado de su transacción. */
  sql?: {
    sessionId: string;
    initial: string;
    run: boolean;
    exportOnOpen?: boolean;
    edit?: boolean;
    test?: TestSettings;
    command?: boolean;
    transaction: boolean;
    busy?: boolean;
  };
}

const supportsProgram = new Set([
  "Package",
  "Type",
  "Procedure",
  "Function",
  "Trigger",
]);
const commandObjectTypes = {
  TABLE: "Table", VIEW: "View", "MATERIALIZED VIEW": "MaterializedView",
  PACKAGE: "Package", PROCEDURE: "Procedure", FUNCTION: "Function", TRIGGER: "Trigger",
  TYPE: "Type", SEQUENCE: "Sequence", SYNONYM: "Synonym", INDEX: "Index",
  "JAVA SOURCE": "JavaSource", LIBRARY: "Library", CLUSTER: "Cluster",
} satisfies Record<string, ObjectInfo["object_type"]>;
const UPDATE_CHECK_INTERVAL_MS = 5 * 60 * 1000;
// En inputs y textareas estas teclas editan o seleccionan el texto del campo, no la ventana activa.
const fieldKeys = [
  "comment",
  "duplicateLine",
  "deleteLine",
  "upperCase",
  "lowerCase",
  "undo",
  "redo",
  "indent",
  "outdent",
  "fetchAllRows",
] as const;
const isFieldKey = (e: KeyboardEvent) =>
  fieldKeys.some((id) =>
    [commands[id].keys, ...(commands[id].alt ?? [])].some((k) => k && matches(e, k)),
  );

export default function App() {
  const [client, setClient] = useState<ClientInfo | null>(null);
  const [inspection, setInspection] = useState<Inspection | null>(null);
  const [draft, setDraft] = useState<{ object: ObjectInfo; connection: ActiveConnection; action: "rename" | "account" } | null>(null);
  const [connections, setConnections] = useState<ActiveConnection[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [states, setStates] = useState<Record<string, SessionState>>({});
  const [showLogin, setShowLogin] = useState(false);
  const [showTheme, setShowTheme] = useState(false);
  const [tool, setTool] = useState<"search" | "history" | "scripts" | "changelog" | null>(null);
  // Después de actualizar, Novedades se abre una vez al cerrar el diálogo de conexión.
  const [changelogPending, setChangelogPending] = useState(() => unseenRelease(appVersion) !== null);
  const [statementHistory, setStatementHistory] = useState<{ id: number; connectionId: string; sql: string; ok: boolean }[]>([]);
  const statementId = useRef(0);
  const [showPalette, setShowPalette] = useState(false);
  const [themeMode, setThemeMode] = useState(() => activeTheme().mode);
  const [background, setBackground] = useState(loadLegacyBackground);
  useEffect(() => {
    let active = true;
    void loadWorkspaceBackground().then((saved) => { if (active) setBackground(saved); });
    return () => { active = false; };
  }, []);
  const [newMenu, setNewMenu] = useState<{ x: number; y: number } | null>(null);
  const [routineOptions, setRoutineOptions] = useState<{
    x: number; y: number; name: string; items: ContextItem[];
  } | null>(null);
  const closeRoutineOptions = useCallback(() => setRoutineOptions(null), []);
  const [tabMenu, setTabMenu] = useState<{ x: number; y: number; tab: ProgramTab } | null>(null);
  const closeTabMenu = useCallback(() => setTabMenu(null), []);
  const [zoom, setZoom] = useState(loadZoom);
  useLayoutEffect(() => {
    document.documentElement.style.setProperty("--code-zoom", String(zoom));
    saveZoom(zoom);
    // CodeMirror mide el alto de línea una vez: con otra letra hay que volver a medir.
    for (const editor of document.querySelectorAll<HTMLElement>(".cm-editor")) EditorView.findFromDOM(editor)?.requestMeasure();
  }, [zoom]);
  const closeNewMenu = useCallback(() => setNewMenu(null), []);
  const newButton = useRef<HTMLButtonElement>(null);
  const pick = (run: () => void) => () => {
    setNewMenu(null);
    run();
  };
  const [explorerVisible, setExplorerVisible] = useState(true);
  const [refreshTick, setRefreshTick] = useState(0);
  const symbolSources = useMemo(() => createSymbolSources(api), []);
  const [notice, setNotice] = useState<{ message: string; kind: "info" | "error" } | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const errorVisible = useRef(false);
  const [reconnectErrors, setReconnectErrors] = useState<
    Record<string, string>
  >({});
  const [programs, setPrograms] = useState<ProgramTab[]>([]);
  const [programId, setProgramId] = useState<string | null>(null);
  const programActions = useRef<ProgramActions>(null);
  const reconnectSqlButton = useRef<HTMLButtonElement>(null);
  const lastPing = useRef(-Infinity);
  const checkingSessions = useRef(false);
  const [checkConnection, setCheckConnection] = useState(() =>
    localStorage.getItem("openpl.checkConnection") !== "false",
  );
  const [checkAllSessions, setCheckAllSessions] = useState(() =>
    localStorage.getItem("openpl.checkAllSessions") !== "false",
  );
  useEffect(() => {
    localStorage.setItem("openpl.checkConnection", String(checkConnection));
    localStorage.setItem("openpl.checkAllSessions", String(checkAllSessions));
  }, [checkConnection, checkAllSessions]);
  const compileSession = useRef<string | null>(null);
  const [closing, setClosing] = useState<ProgramTab | null>(null);
  const sqlCount = useRef(0);
  const dirtyPrograms = useRef(false);
  dirtyPrograms.current = programs.some((tab) => tab.dirty);
  const openTransactions = useRef(false);
  const gridPending = useRef<Record<string, number>>({});
  const [workspaceOffers, setWorkspaceOffers] = useState<Record<string, Workspace>>({});
  const workspaceReady = useRef(new Set<string>());
  const workspaceLoading = useRef(new Set<string>());
  const workspaceTexts = useRef(new Map<string, { toString(): string }>());
  const workspaceTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const lastWorkspace = useRef(new Map<string, string>());
  const workspaceWrites = useRef<Promise<void>>(Promise.resolve());
  const latestWorkspace = useRef({ programs, connections });
  latestWorkspace.current = { programs, connections };
  const saveBeforeClose = useRef<() => boolean>(() => false);
  const [updateOffer, setUpdateOffer] = useState<AvailableUpdate | null>(null);
  const [pendingUpdate, setPendingUpdate] = useState<AvailableUpdate | null>(null);
  const [updateProgress, setUpdateProgress] = useState<number | null | undefined>(undefined);
  // Un catálogo estable por sesión de ventana SQL: completado contra su propia sesión.
  const sqlCatalogs = useRef(new Map<string, CompletionCatalog>());
  const sqlCatalog = (sessionId: string) => {
    let catalog = sqlCatalogs.current.get(sessionId);
    if (!catalog) {
      catalog = completionCatalog(sessionId, null);
      sqlCatalogs.current.set(sessionId, catalog);
    }
    return catalog;
  };
  openTransactions.current = programs.some((tab) => tab.sql?.transaction);

  const active = connections.find((c) => c.sessionId === activeId) ?? null;
  const workspaceOffer = active?.profileId ? workspaceOffers[active.profileId] : undefined;
  const program = programs.find((tab) => tab.id === programId);
  const tabIndex = programs.findIndex((tab) => tab.id === programId);
  const programObject = program?.object;
  const editorSessionExists = (tab: ProgramTab) =>
    connections.some((connection) => connection.sessionId === tab.connection?.sessionId);
  const editorConnection = program?.connection
    ? connections.find(
        (connection) => connection.sessionId === program.connection?.sessionId,
      )
    : active;
  const sqlActions = program?.sql
    ? Object.fromEntries(
        sqlTabActions
          .filter((id) => !program.sql!.command || ["cancel", "commit", "rollback"].includes(id))
          .filter(
            (id) =>
              (id !== "commit" && id !== "rollback") ||
              (program.sql!.transaction && !program.sql!.busy),
          )
          .map((id) => [id, () => {
            if ((id === "execute" || id === "executeStatement") && states[program.sql!.sessionId] === "Disconnected") {
              reconnectSqlButton.current?.focus();
              showNotice(reconnectErrors[program.sql!.sessionId] ?? "Sesión desconectada");
              return;
            }
            programActions.current?.[id]?.();
          }]),
      )
    : {};
  const currentProgramActions = Object.fromEntries(
    (
      [
        "save",
        "spec",
        "body",
        "sideBySide",
        "goToDefinition",
        "goToDeclaration",
        "goToImplementation",
        "showSymbolCard",
        "foldBlock",
        "unfoldBlock",
        "objectActions",
        "complete",
        "compareProgram",
        "test",
        "execute",
        "executeStatement",
        "cancel",
        "goToLine",
        "find",
        "findNext",
        "findPrev",
        "replace",
        "comment",
        "duplicateLine",
        "deleteLine",
        "upperCase",
        "lowerCase",
        "undo",
        "redo",
        "indent",
        "outdent",
      ] as const
    )
      .filter((id) => {
        if (!program?.parts) return false;
        if (id === "objectActions") return !!editorConnection;
        if (id === "test") return !!program.object && !!editorConnection;
        if (id === "compareProgram")
          return !!program.object && !!editorConnection;
        if (id === "execute" || id === "executeStatement" || id === "cancel")
          return !!program.object && !!editorConnection && !program.readOnly;
        if (id === "spec" || id === "body" || id === "sideBySide")
          return program.parts.length === 2;
        return (
          !program.readOnly ||
          [
            "save",
            "goToDefinition",
            "goToDeclaration",
            "goToImplementation",
            "showSymbolCard",
            "foldBlock",
            "unfoldBlock",
            "goToLine",
            "find",
            "findNext",
            "findPrev",
          ].includes(id)
        );
      })
      .map((id) => [id, () => programActions.current?.[id]?.()]),
  );

  const actions: Partial<Record<CommandId, () => void | boolean>> = {
    ...currentProgramActions,
    ...sqlActions,
    newSql: active ? () => void openSql(active) : undefined,
    newTest: active ? () => void openSql(active, "", false, false, { bindKinds: {}, outputs: [] }) : undefined,
    newCommand: active ? () => void openSql(active, "", false, false, undefined, true) : undefined,
    newProgram: () => newProgram(),
    openProgram: () => void openProgram(),
    closeTab: program ? () => closeProgram(program) : undefined,
    closeAllTabs: programs.length ? () => closePrograms(programs) : undefined,
    nextTab: programs.length > 1 ? () => setProgramId(neighbor(programs, tabIndex, 1)?.id ?? null) : undefined,
    prevTab: programs.length > 1 ? () => setProgramId(neighbor(programs, tabIndex, -1)?.id ?? null) : undefined,
    moveTabLeft: tabIndex > 0 ? () => setPrograms((current) => reorder(current, tabIndex, tabIndex - 1)) : undefined,
    moveTabRight: tabIndex >= 0 && tabIndex < programs.length - 1
      ? () => setPrograms((current) => reorder(current, tabIndex, tabIndex + 1)) : undefined,
    connect: () => setShowLogin(true),
    toggleExplorer: active ? () => setExplorerVisible((v) => !v) : undefined,
    refreshExplorer: active ? () => {
      symbolSources.invalidate(active.sessionId);
      setRefreshTick((t) => t + 1);
    } : undefined,
    disconnect: active ? () => void disconnect(active.sessionId) : undefined,
    reconnect: active ? () => void reconnectConnection(active.sessionId) : undefined,
    customizeUi: () => setShowTheme(true),
    searchSchema: active ? () => setTool("search") : undefined,
    statementHistory: active ? () => setTool("history") : undefined,
    autoReplace: () => setTool("scripts"),
    palette: () => setShowPalette(true),
    checkUpdates: () => void checkUpdates("manual"),
    zoomIn: () => setZoom((current) => stepZoom(current, 1)),
    zoomOut: () => setZoom((current) => stepZoom(current, -1)),
    zoomReset: () => setZoom(1),
    changelog: () => setTool("changelog"),
  };

  useEffect(() => {
    if (!changelogPending || !client || showLogin || tool || updateOffer) return;
    setChangelogPending(false);
    markSeen(appVersion);
    setTool("changelog");
  }, [changelogPending, client, showLogin, tool, updateOffer]);

  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      // La grilla maneja su copia localmente. El editor y los campos usan la copia nativa.
      if (matches(e, commands.copyGrid.keys!)) return;
      if (showLogin || showTheme || showPalette || inspection || draft || updateOffer || tool) {
        if (isWebviewKey(e)) e.preventDefault();
        return;
      }
      const target = e.target;
      if (
        target instanceof HTMLElement &&
        target.closest("input, textarea") &&
        isFieldKey(e)
      )
        return;
      // Ctrl+A fuera de un campo seleccionaría toda la interfaz: va al editor de la pestaña activa.
      if (matches(e, "Ctrl+A") && !(target instanceof HTMLElement && target.closest("input, textarea, [contenteditable=\"true\"], .cm-editor"))) {
        e.preventDefault();
        const editor = [...document.querySelectorAll<HTMLElement>(".program-document .cm-editor")]
          .find((element) => !element.closest("[hidden]"));
        const view = editor && EditorView.findFromDOM(editor);
        if (view) {
          view.focus();
          selectAll(view);
        }
        return;
      }
      handleShortcut(e, actions);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  useEffect(() => {
    // Sin menú del navegador: los campos de texto conservan el nativo y el editor muestra el suyo.
    const onContext = (e: MouseEvent) => {
      if (
        e.target instanceof Element &&
        e.target.closest("input, textarea, .cm-editor")
      )
        return;
      e.preventDefault();
    };
    // Ctrl + rueda cambia el zoom de la letra en lugar del zoom del webview.
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      if (e.deltaY) setZoom((current) => stepZoom(current, e.deltaY < 0 ? 1 : -1));
    };
    // Los botones laterales del mouse (3 y 4) navegan atrás y adelante.
    const onSideButton = (e: MouseEvent) => {
      if (e.button === 3 || e.button === 4) e.preventDefault();
    };
    document.addEventListener("contextmenu", onContext);
    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("mouseup", onSideButton);
    window.addEventListener("auxclick", onSideButton);
    return () => {
      document.removeEventListener("contextmenu", onContext);
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("mouseup", onSideButton);
      window.removeEventListener("auxclick", onSideButton);
    };
  }, []);

  /** Confirmaciones antes de salir de la app: cerrar la ventana o instalar una actualización. */
  function confirmExit(): boolean {
    const pending = Object.values(gridPending.current).reduce((total, count) => total + count, 0);
    if (pending && !window.confirm(pendingDiscardMessage(pending))) return false;
    if (dirtyPrograms.current && !window.confirm("¿Descartar los cambios sin guardar?")) return false;
    // Al cerrar la conexión, Oracle descarta la transacción pendiente.
    return !openTransactions.current ||
      window.confirm("Hay transacciones abiertas en ventanas SQL. ¿Salir con rollback?");
  }

  useEffect(() => {
    if (!isTauri()) return;
    const listener = getCurrentWindow().onCloseRequested((event) => {
      if (!confirmExit()) {
        event.preventDefault();
        return;
      }
      if (saveBeforeClose.current()) event.preventDefault();
    });
    return () => {
      void listener.then((unlisten) => unlisten());
    };
  }, []);

  async function disconnect(id: string) {
    const tabs = programs.filter((tab) => tab.connection?.sessionId === id);
    const name = connections.find((connection) => connection.sessionId === id)?.label;
    const warnings = [
      tabs.length === 1 ? "Se cerrar\u00e1 1 pesta\u00f1a de esta conexi\u00f3n."
        : tabs.length > 1 ? `Se cerrar\u00e1n ${tabs.length} pesta\u00f1as de esta conexi\u00f3n.` : "",
      tabs.some((tab) => tab.dirty || tabPending(tab)) ? "Se perder\u00e1n los cambios sin guardar." : "",
      tabs.some((tab) => tab.sql?.transaction) ? "Las transacciones abiertas se revertir\u00e1n." : "",
    ].filter(Boolean);
    if (!window.confirm([`\u00bfDesconectar${name ? ` ${name}` : ""}?`, ...warnings].join("\n"))) return;
    try {
      await api.disconnect(id);
    } catch (error) {
      const detail = describeError(error);
      showNotice(detail.code ? `${detail.code} ${detail.message}` : detail.message, "error");
      return;
    }
    setStates((current) => {
      const next = { ...current, [id]: "Disconnected" as const };
      for (const tab of programs) {
        if (tab.connection?.sessionId === id && tab.sql) next[tab.sql.sessionId] = "Disconnected";
      }
      return next;
    });
    for (const tab of tabs) {
      delete gridPending.current[tab.id];
      workspaceTexts.current.delete(tab.id);
      if (tab.sql) sqlCatalogs.current.delete(tab.sql.sessionId);
    }
    setPrograms((current) => current.filter((tab) => tab.connection?.sessionId !== id));
    setProgramId((current) => tabs.some((tab) => tab.id === current)
      ? programs.find((tab) => tab.connection?.sessionId !== id)?.id ?? null
      : current);
    const rest = connections.filter((c) => c.sessionId !== id);
    setConnections((current) => current.filter((c) => c.sessionId !== id));
    setActiveId((current) => current === id ? rest[0]?.sessionId ?? null : current);
    if (rest.length === 0) setShowLogin(true);
  }

  async function reconnect(id: string): Promise<boolean> {
    try {
      await api.reconnect(id);
      setStates((s) => ({ ...s, [id]: "Connected" }));
      symbolSources.invalidate(id);
      setReconnectErrors(({ [id]: _old, ...rest }) => rest);
      setRefreshTick((t) => t + 1);
      return true;
    } catch (e) {
      const d = describeError(e);
      setStates((s) => ({ ...s, [id]: "Disconnected" }));
      setReconnectErrors((r) => ({
        ...r,
        [id]: d.code ? `${d.code} ${d.message}` : d.message,
      }));
      return false;
    }
  }

  async function reconnectConnection(id: string) {
    if (!await reconnect(id)) return;
    try {
      await Promise.all((await api.sessionSiblings(id)).map(reconnect));
    } catch (error) {
      showNotice(describeError(error).message, "error");
    }
  }

  useEffect(() => {
    let cancelled = false;
    if (!checkConnection || !connections.length) return;
    async function check() {
      if (checkingSessions.current || Date.now() - lastPing.current < 10_000) return;
      checkingSessions.current = true;
      lastPing.current = Date.now();
      try {
        await Promise.all(connections.map(async ({ sessionId }) => {
          const siblings = checkAllSessions ? await api.sessionSiblings(sessionId).catch(() => []) : [];
          await Promise.all([sessionId, ...siblings].map(async (id) => {
            let reason = "Conexión perdida";
            try {
              if (await api.sessionPing(id)) return;
            } catch (error) {
              reason = describeError(error).message;
            }
            if (cancelled) return;
            setStates((current) => ({ ...current, [id]: "Disconnected" }));
            setReconnectErrors((current) => ({ ...current, [id]: reason }));
          }));
        }));
      } finally {
        checkingSessions.current = false;
      }
    }
    const interval = window.setInterval(check, 60_000);
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [connections, checkConnection, checkAllSessions]);

  const onConnectionLost = useCallback(() => {
    if (activeId) setStates((s) => ({ ...s, [activeId]: "Disconnected" }));
  }, [activeId]);

  const clearNotice = useCallback(() => {
    clearTimeout(noticeTimer.current);
    noticeTimer.current = undefined;
    errorVisible.current = false;
    setNotice(null);
  }, []);
  useEffect(() => () => clearTimeout(noticeTimer.current), []);
  const showNotice = useCallback((message: string, kind: "info" | "error" = "info") => {
    if (kind === "info" && errorVisible.current) return;
    clearTimeout(noticeTimer.current);
    noticeTimer.current = undefined;
    errorVisible.current = kind === "error";
    setNotice({ message, kind });
    if (kind === "info") noticeTimer.current = setTimeout(clearNotice, 2500);
  }, [clearNotice]);

  const persistWorkspaces = useCallback(() => {
    const { programs, connections } = latestWorkspace.current;
    const profiles = new Set(connections.map((connection) => connection.profileId));
    const snapshots = [...profiles].flatMap((profileId) => profileId && workspaceReady.current.has(profileId)
      ? [{ profileId, workspace: captureWorkspace(programs, profileId, workspaceTexts.current) }]
      : []);
    const writes = workspaceWrites.current.catch(() => {}).then(async () => {
      for (const { profileId, workspace } of snapshots) {
        const payload = JSON.stringify(workspace);
        if (payload === lastWorkspace.current.get(profileId)) continue;
        if (workspace.tabs.length || lastWorkspace.current.has(profileId)) {
          await api.saveWorkspace(profileId, workspace);
        }
        lastWorkspace.current.set(profileId, payload);
      }
    });
    workspaceWrites.current = writes;
    return writes;
  }, []);
  const scheduleWorkspaceSave = useCallback(() => {
    if (!workspaceReady.current.size) return;
    clearTimeout(workspaceTimer.current);
    workspaceTimer.current = setTimeout(() => {
      void persistWorkspaces().catch((error) => showNotice(describeError(error).message, "error"));
    }, 2000);
  }, [persistWorkspaces, showNotice]);
  useEffect(scheduleWorkspaceSave, [programs, connections, scheduleWorkspaceSave]);
  useEffect(() => () => clearTimeout(workspaceTimer.current), []);
  saveBeforeClose.current = () => {
    if (!connections.some(({ profileId }) => profileId && workspaceReady.current.has(profileId))) return false;
    clearTimeout(workspaceTimer.current);
    void persistWorkspaces().then(() => getCurrentWindow().destroy())
      .catch((error) => showNotice(describeError(error).message, "error"));
    return true;
  };

  const updateRequest = useRef<ReturnType<typeof runCheck> | null>(null);
  const checkUpdates = useCallback(async (mode: "startup" | "background" | "manual") => {
    const request = updateRequest.current ??= runCheck(tauriUpdater, false);
    const result = await request;
    if (updateRequest.current === request) updateRequest.current = null;

    if (result.kind === "available") {
      setPendingUpdate(result.update);
      if (mode !== "background") setUpdateOffer(result.update);
    } else if (result.kind === "upToDate") {
      // La versión anunciada ya no está publicada: el ícono no debe seguir prometiéndola.
      setPendingUpdate(null);
      if (mode === "manual") showNotice("Estás al día");
    } else if (result.kind === "error" && mode === "manual") {
      showNotice(result.message, "error");
    }
  }, [showNotice]);

  const updateChecked = useRef(false);
  useEffect(() => {
    if (updateChecked.current) return;
    updateChecked.current = true;
    void checkUpdates("startup");
  }, [checkUpdates]);

  useEffect(() => {
    if (!isTauri() || pendingUpdate) return;
    const timer = window.setInterval(() => void checkUpdates("background"), UPDATE_CHECK_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [checkUpdates, pendingUpdate]);

  async function installUpdate(update: AvailableUpdate) {
    if (!confirmExit()) return;
    clearTimeout(workspaceTimer.current);
    setUpdateProgress(null);
    try {
      await persistWorkspaces();
      await update.install(setUpdateProgress);
    } catch (error) {
      setUpdateOffer(null);
      setUpdateProgress(undefined);
      showNotice(describeError(error).message, "error");
    }
  }

  async function offerWorkspace(connection: ActiveConnection) {
    const id = connection.profileId;
    if (!id || workspaceReady.current.has(id) || workspaceLoading.current.has(id) || workspaceOffers[id]) return;
    workspaceLoading.current.add(id);
    try {
      const saved = await api.loadWorkspace(id);
      const workspace = saved && validateWorkspace(saved);
      if (saved && !workspace) throw new Error("Espacio de trabajo inválido.");
      if (workspace?.tabs.length) {
        lastWorkspace.current.set(id, JSON.stringify(workspace));
        setWorkspaceOffers((all) => ({ ...all, [id]: workspace }));
      } else {
        workspaceReady.current.add(id);
        scheduleWorkspaceSave();
      }
    } catch (error) {
      showNotice(describeError(error).message, "error");
    } finally {
      workspaceLoading.current.delete(id);
    }
  }

  async function resolveWorkspace(connection: ActiveConnection, workspace: Workspace, restore: boolean) {
    const id = connection.profileId;
    if (!id || workspaceLoading.current.has(id)) return;
    workspaceLoading.current.add(id);
    try {
      if (restore) {
        const remaining: Workspace["tabs"] = [];
        for (const tab of workspace.tabs) {
          if (tab.type === "object") {
            await onOpenObject({ ...tab, status: "Valid", last_ddl_time: "" }, "view", connection);
          } else if (tab.type === "sql") {
            const test = tab.kind === "test" ? { bindKinds: {}, outputs: [] } : undefined;
            if (!await openSql(connection, tab.text, false, false, test, false, tab.title)) remaining.push(tab);
          } else await openFileContent(tab.name, tab.text, connection);
        }
        if (remaining.length) {
          setWorkspaceOffers((all) => ({ ...all, [id]: { ...workspace, tabs: remaining } }));
          return;
        }
      } else {
        await api.clearWorkspace(id);
        lastWorkspace.current.delete(id);
      }
      setWorkspaceOffers(({ [id]: _resolved, ...rest }) => rest);
      workspaceReady.current.add(id);
      scheduleWorkspaceSave();
    } catch (error) {
      showNotice(describeError(error).message, "error");
    } finally {
      workspaceLoading.current.delete(id);
    }
  }

  function rememberWorkspaceText(id: string, doc: { toString(): string }) {
    workspaceTexts.current.set(id, doc);
    scheduleWorkspaceSave();
  }

  function updateProgram(
    id: string,
    change: Partial<ProgramTab>,
    load?: symbol,
  ) {
    setPrograms((tabs) =>
      tabs.map((tab) =>
        tab.id === id && (!load || tab.load === load)
          ? { ...tab, ...change }
          : tab,
      ),
    );
  }

  // Un aviso estable por pestaña; si el estado no cambia, la app no vuelve a renderizar.
  const dirtyHandlers = useRef(new Map<string, (dirty: boolean) => void>());
  function dirtyHandler(id: string) {
    let handler = dirtyHandlers.current.get(id);
    if (!handler) {
      handler = (dirty: boolean) =>
        setPrograms((tabs) =>
          tabs.some((tab) => tab.id === id && tab.dirty !== dirty)
            ? tabs.map((tab) => (tab.id === id ? { ...tab, dirty } : tab))
            : tabs,
        );
      dirtyHandlers.current.set(id, handler);
    }
    return handler;
  }

  function addProgram(tab: ProgramTab) {
    setPrograms((tabs) =>
      tabs.some((item) => item.id === tab.id) ? tabs : [...tabs, tab],
    );
    setProgramId(tab.id);
  }

  function newProgram(template = newWindowTemplates[0]) {
    addProgram({
      id: crypto.randomUUID(),
      label: template.label,
      readOnly: false,
      dirty: false,
      parts: template.parts.map(({ kind, source }) => ({
        kind,
        source,
        last_ddl_time: null,
        diagnostics: [],
      })),
    });
  }

  async function openProgram() {
    try {
      const file = await api.openProgramFile();
      if (file) await openFileContent(file.name, file.source);
    } catch (error) {
      showNotice(describeError(error).message, "error");
    }
  }

  async function openFileContent(fileName: string, contents: string, connection = active) {
    const name = fileName.toLowerCase();
    if (name.endsWith(".tst")) {
      if (!connection) throw new Error("Conéctate para abrir la prueba.");
      const { source, bindKinds, outputs } = parseTestFile(contents);
      await openSql(connection, source, false, false, { bindKinds, outputs, fileName });
      return;
    }
    const kind = name.endsWith(".pks") ? "PACKAGE" : name.endsWith(".pkb") ? "PACKAGE BODY" : "SQL";
    addProgram({
      id: crypto.randomUUID(),
      label: fileName,
      fileName,
      workspaceProfileId: connection?.profileId,
      readOnly: false,
      dirty: false,
      parts: [{ kind, source: contents.replace(/\r\n?/g, "\n"), last_ddl_time: null, diagnostics: [] }],
    });
  }

  useLayoutEffect(() => {
    function fileDrag(event: DragEvent) {
      if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
    }
    async function openDroppedFiles(files: File[]) {
      for (const file of files) {
        if (!/\.(?:sql|pks|pkb|tst)$/i.test(file.name)) {
          showNotice(`Tipo no admitido: ${file.name}`, "error");
          continue;
        }
        try {
          await openFileContent(file.name, await file.text());
        } catch (error) {
          showNotice(describeError(error).message, "error");
        }
      }
    }
    function drop(event: DragEvent) {
      const transfer = event.dataTransfer;
      if (!transfer?.types.includes("Files")) return;
      event.preventDefault();
      void openDroppedFiles(Array.from(transfer.files));
    }
    window.addEventListener("dragover", fileDrag);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragover", fileDrag);
      window.removeEventListener("drop", drop);
    };
  });

  async function openSql(
    connection: ActiveConnection,
    initial = "",
    run: boolean | "export" = false,
    edit = false,
    test?: TestSettings,
    command = false,
    label?: string,
  ) {
    try {
      const sessionId = await api.sqlOpen(connection.sessionId);
      sqlCount.current += 1;
      addProgram({
        id: crypto.randomUUID(),
        label: label ?? test?.fileName ?? `${command ? "Comando" : test ? "Prueba" : "SQL"} ${sqlCount.current}`,
        connection,
        readOnly: false,
        dirty: false,
        sql: { sessionId, initial, run: !!run, exportOnOpen: run === "export", edit, test, command, transaction: false },
      });
      return true;
    } catch (error) {
      const detail = describeError(error);
      showNotice(
        detail.code ? `${detail.code} ${detail.message}` : detail.message,
        "error",
      );
      return false;
    }
  }

  function queryData(object: Pick<ObjectInfo, "owner" | "name">, edit = false, exportCsv = false, connection = active) {
    if (!connection) return;
    void openSql(
      connection,
      `SELECT t.* FROM ${objectName(object.owner, object.name, connection.user)} t`,
      exportCsv ? "export" : true,
      edit,
      undefined,
      false,
      edit ? `${object.owner}.${object.name}` : undefined,
    );
  }

  async function testRoutine(connection: ActiveConnection, object: Pick<ObjectInfo, "owner" | "name" | "object_type">, name: string, x: number, y: number) {
    const packageName = object.object_type === "Package" ? object.name : null;
    const path = packageName ? [object.owner, packageName, name] : [object.owner, object.name];
    function prepare(signature: RoutineOverload, overloaded = false) {
      try {
        const draft = routineDraft(path, signature, overloaded);
        void openSql(connection, draft.source, false, false, {
          bindKinds: draft.bindKinds, outputs: draft.outputs, routine: { path, signature, overloaded },
        });
      } catch (error) {
        showNotice(describeError(error).message, "error");
      }
    }
    try {
      const signatures = await api.routineOverloads(connection.sessionId, object.owner, packageName, name);
      if (signatures.length === 1) {
        prepare(signatures[0]);
      } else {
        setRoutineOptions({ x, y, name, items: signatures.map((signature) => ({
          label: `${signature.subprogram_id} · (${signature.parameters.map(({ declaration }) =>
            [declaration.name, declaration.direction, declaration.data_type].filter(Boolean).join(" ")).join(", ")})`,
          run: () => prepare(signature, true),
        })) });
      }
    } catch (error) {
      showNotice(describeError(error).message, "error");
    }
  }

  async function testObject(connection: ActiveConnection, object: ObjectInfo, x: number, y: number) {
    if (object.object_type !== "Package") {
      await testRoutine(connection, object, object.name, x, y);
      return;
    }
    try {
      const [parts, { programStructure }] = await Promise.all([
        fetchProgram(connection.sessionId, object),
        import("./programStructure"),
      ]);
      const spec = parts.find((part) => part.kind === "PACKAGE");
      const names = new Set(programStructure(spec?.source ?? "")
        .filter((entry) => entry.kind === "procedure" || entry.kind === "function").map((entry) => entry.name));
      if (!names.size) {
        showNotice("Paquete sin rutinas públicas");
        return;
      }
      setRoutineOptions({ x, y, name: object.name, items: [...names].map((name) => ({
        label: name, run: () => void testRoutine(connection, object, name, x, y),
      })) });
    } catch (error) {
      showNotice(describeError(error).message, "error");
    }
  }

  function removeTab(tab: ProgramTab) {
    delete gridPending.current[tab.id];
    workspaceTexts.current.delete(tab.id);
    if (tab.sql) sqlCatalogs.current.delete(tab.sql.sessionId);
    if (tab.sql) void api.sqlClose(tab.sql.sessionId).catch((error) => showNotice(describeError(error).message, "error"));
    setPrograms((all) => {
      const index = all.findIndex((item) => item.id === tab.id);
      const remaining = all.filter((item) => item.id !== tab.id);
      setProgramId((current) =>
        current === tab.id
          ? (remaining[Math.min(index, remaining.length - 1)]?.id ?? null)
          : current,
      );
      return remaining;
    });
  }

  function tabPending(tab: ProgramTab) {
    return gridPending.current[tab.id] ??
      (tab.id === programId && programActions.current?.hasPending?.() ? 1 : 0);
  }

  /** Cierra varias pestañas con una sola confirmación. Las de transacción abierta quedan abiertas. */
  function closePrograms(tabs: ProgramTab[]) {
    const plan = planClose(tabs, tabPending);
    if (plan.discard && !window.confirm(discardMessage(plan.discard))) return;
    const ids = new Set(plan.close.map((tab) => tab.id));
    for (const tab of plan.close) {
      delete gridPending.current[tab.id];
      workspaceTexts.current.delete(tab.id);
      if (!tab.sql) continue;
      sqlCatalogs.current.delete(tab.sql.sessionId);
      void api.sqlClose(tab.sql.sessionId).catch((error) => showNotice(describeError(error).message, "error"));
    }
    setPrograms((all) => {
      const remaining = all.filter((item) => !ids.has(item.id));
      setProgramId((current) => {
        if (current && !ids.has(current)) return current;
        const index = all.findIndex((item) => item.id === current);
        const after = all.slice(index + 1).find((item) => !ids.has(item.id));
        return after?.id ?? remaining[remaining.length - 1]?.id ?? null;
      });
      return remaining;
    });
    const notice = closeNotice(plan.kept);
    if (notice) showNotice(notice);
  }

  function tabMenuItems(tab: ProgramTab): ContextItem[] {
    const scopes = closeScopes(programs, tab.id);
    const item = (label: string, tabs: ProgramTab[]): ContextItem =>
      ({ label, run: tabs.length ? () => closePrograms(tabs) : undefined });
    return [
      { label: "Cerrar", keys: commands.closeTab.keys, run: () => closeProgram(tab) },
      item("Cerrar otras", scopes.others),
      item("Cerrar ventanas SQL", scopes.sql),
      item("Cerrar programas", scopes.programs),
      item("Cerrar todas", scopes.all),
    ];
  }

  async function finishTransaction(
    tab: ProgramTab,
    action: "commit" | "rollback",
  ) {
    try {
      if (action === "commit") await api.sqlCommit(tab.sql!.sessionId);
      else await api.sqlRollback(tab.sql!.sessionId);
      setClosing(null);
      removeTab(tab);
    } catch (error) {
      const detail = describeError(error);
      setClosing(null);
      showNotice(
        detail.code ? `${detail.code} ${detail.message}` : detail.message,
        "error",
      );
    }
  }

  function closeProgram(tab: ProgramTab) {
    const pending = gridPending.current[tab.id] ??
      (tab.id === programId && programActions.current?.hasPending?.() ? 1 : 0);
    if (pending && !window.confirm(pendingDiscardMessage(pending))) return;
    if (tab.sql?.transaction) {
      setClosing(tab);
      return;
    }
    if (
      tab.dirty &&
      !window.confirm(
        tab.sql
          ? "¿Descartar el texto sin guardar?"
          : "¿Descartar cambios del programa?",
      )
    )
      return;
    if (tab.sql) {
      removeTab(tab);
      return;
    }
    const index = programs.findIndex((item) => item.id === tab.id);
    workspaceTexts.current.delete(tab.id);
    const remaining = programs.filter((item) => item.id !== tab.id);
    setPrograms(remaining);
    if (programId === tab.id)
      setProgramId(
        remaining[Math.min(index, remaining.length - 1)]?.id ?? null,
      );
  }

  async function onOpenObject(
    object: ObjectInfo,
    mode: "view" | "edit" | "definition" = "view",
    connection = active,
    at?: { partKind: string; line: number; column: number },
  ) {
    if (!connection) return;
    const jobSql = mode === "view" ? jobDraft(object, "start") : undefined;
    if (jobSql) {
      await openSql(connection, jobSql, false, false, undefined, false, object.name);
      return;
    }
    if (object.object_type === "Table" && mode === "edit") {
      const id = JSON.stringify(["table", connection.sessionId, object.owner, object.name]);
      if (programs.some((tab) => tab.id === id)) setProgramId(id);
      else addProgram({ id, label: `${object.name} · Tabla`, connection, table: { object }, readOnly: false, dirty: false });
      return;
    }
    const opensSource = supportsProgram.has(object.object_type);
    const opensDdl = mode === "definition" && !opensSource && hasObjectDdl(object.object_type);
    if (!opensSource && !opensDdl) {
      if (mode === "edit") {
        try {
          const ddl = await api.objectDdl(connection.sessionId, object.object_type, object.owner, object.name);
          await openSql(connection, ddl);
        } catch (error) {
          showNotice(describeError(error).message, "error");
        }
      } else {
        setInspection({ object, sessionId: connection.sessionId, mode: "describe" });
      }
      return;
    }
    const id = JSON.stringify([
      connection.sessionId,
      object.object_type,
      object.owner,
      object.name,
    ]);
    const existing = programs.find((tab) => tab.id === id);
    const load = Symbol();
    if (existing) {
      setProgramId(id);
      if (at) updateProgram(id, { target: { ...at } });
      if (mode === "edit") updateProgram(id, { readOnly: false });
      if (!existing.error) return;
      updateProgram(id, { error: undefined, load });
    } else {
      addProgram({
        id,
        connection,
        object: opensDdl ? undefined : object,
        label: `${object.owner ? `${object.owner}.` : ""}${object.name} @ ${connection.label}`,
        readOnly: mode !== "edit",
        dirty: false,
        load,
        target: at,
      });
    }
    try {
      const parts: ProgramPart[] = opensDdl
        ? [{
            kind: "DDL",
            source: await api.objectDdl(connection.sessionId, object.object_type, object.owner, object.name),
            last_ddl_time: object.last_ddl_time,
            diagnostics: [],
          }]
        : [...(await fetchProgram(connection.sessionId, object))];
      if (parts.length === 0) throw new Error("Fuente no disponible.");
      if (opensDdl && !parts[0].source.trim()) throw new Error("DDL no disponible.");
      const first = parts[0]?.kind;
      if (parts.length === 1 && (first === "PACKAGE" || first === "TYPE")) {
        parts.push({
          kind: `${first} BODY`,
          source: "",
          last_ddl_time: null,
          diagnostics: [],
        });
      }
      updateProgram(id, { parts, load: undefined }, load);
    } catch (error) {
      const detail = describeError(error);
      if (opensDdl && detail.kind === "ConnectionLost") {
        setStates((all) => ({ ...all, [connection.sessionId]: "Disconnected" }));
      }
      updateProgram(
        id,
        {
          error: detail.code
            ? `${detail.code} ${detail.message}`
            : detail.message,
          load: undefined,
        },
        load,
      );
    }
  }

  async function fetchProgram(
    sessionId: string,
    object: NonNullable<ProgramTab["object"]>,
  ) {
    try {
      const parts = await api.programSource(
        sessionId,
        object.object_type,
        object.owner,
        object.name,
      );
      return parts.map((part) => ({ ...part, source: cleanProgramHeader(part.source) }));
    } catch (error) {
      if (describeError(error).kind === "ConnectionLost") {
        setStates((all) => ({ ...all, [sessionId]: "Disconnected" }));
      }
      throw error;
    }
  }

  /**
   * Sesión hermana para toda la compilación: el DDL confirma implícitamente y no debe cerrar la
   * transacción del usuario, y leer la fuente por aquí no espera a la sesión principal
   * (explorador, autocompletado), así Detener corta cualquier paso.
   */
  async function compileProgram<T>(
    sessionId: string,
    object: NonNullable<ProgramTab["object"]>,
    work: (db: CompileSession) => Promise<T>,
  ) {
    const id = await api.sqlOpen(sessionId);
    compileSession.current = id;
    try {
      return await work({
        read: async () => (await api.programSource(id, object.object_type, object.owner, object.name))
          .map((part) => ({ ...part, source: cleanProgramHeader(part.source) })),
        run: (sql) => api.sqlExecute(id, sql, []),
      });
    } finally {
      symbolSources.invalidate(sessionId);
      compileSession.current = null;
      try {
        await api.sqlClose(id);
      } catch (error) {
        showNotice(describeError(error).message, "error");
      }
    }
  }

  function cancelCompile() {
    if (compileSession.current) void api.sqlCancel(compileSession.current);
  }

  const run = (id: CommandId) =>
    actions[id] ? { command: id, run: actions[id] } : { command: id };
  const menus: MenuDef[] = [
    {
      label: "Archivo",
      items: [
        run("newProgram"),
        run("openProgram"),
        run("save"),
        run("closeTab"),
        run("closeAllTabs"),
      ],
    },
    {
      label: "Editar",
      items: [
        run("undo"),
        run("redo"),
        "sep",
        run("indent"),
        run("outdent"),
        run("comment"),
        run("duplicateLine"),
        run("deleteLine"),
        "sep",
        run("upperCase"),
        run("lowerCase"),
        "sep",
        run("goToLine"),
        run("goToDeclaration"),
        run("objectActions"),
        run("complete"),
      ],
    },
    {
      label: "Buscar",
      items: [run("find"), run("replace"), run("findNext"), run("findPrev"), "sep", run("searchSchema"), run("palette")],
    },
    {
      label: "Ver",
      items: [
        run("toggleExplorer"),
        run("refreshExplorer"),
        run("statementHistory"),
        "sep",
        run("foldBlock"),
        run("unfoldBlock"),
        run("compareProgram"),
        "sep",
        run("nextTab"),
        run("prevTab"),
        run("moveTabLeft"),
        run("moveTabRight"),
        "sep",
        run("zoomIn"),
        run("zoomOut"),
        run("zoomReset"),
        "sep",
        run("customizeUi"),
        run("autoReplace"),
      ],
    },
    {
      label: "Sesión",
      items: [
        run("connect"),
        run("disconnect"),
        run("reconnect"),
        {
          command: "checkConnection",
          checked: checkConnection,
          run: () => setCheckConnection(!checkConnection),
        },
        {
          command: "checkAllSessions",
          checked: checkAllSessions,
          run: checkConnection ? () => setCheckAllSessions(!checkAllSessions) : undefined,
        },
        "sep",
        run("execute"),
        run("executeStatement"),
        run("executeScript"),
        run("cancel"),
        "sep",
        run("commit"),
        run("rollback"),
        "sep",
        run("explainPlan"),
      ],
    },
    { label: "Herramientas", items: [run("test"), run("editData")] },
    { label: "Ayuda", items: [run("changelog"), run("checkUpdates")] },
  ];

  const shellClass = background.image ? "shell has-workspace-background" : "shell";
  const backgroundLayer = background.image && <div className="workspace-background" aria-hidden>
    <img alt="" src={background.image} style={{ opacity: background.opacity / 100, filter: `blur(${background.blur}px)` }} />
  </div>;

  if (!client)
    return <div className={shellClass}>
      {backgroundLayer}
      <header className="titlebar titlebar-startup" data-tauri-drag-region>
        <span className="titlebar-brand" data-tauri-drag-region>OpenPL</span>
        <WindowControls />
      </header>
      <StartupCheck
        onReady={(i) => {
          setClient(i);
          setShowLogin(true);
        }}
      />
    </div>;

  return (
    <ZoomContext.Provider value={zoom}>
    <div className={shellClass}>
      {backgroundLayer}
      <header className="titlebar" data-tauri-drag-region>
        <Logo size={18} />
        <MenuBar menus={menus} onOpen={closeNewMenu} />
        <button
          ref={newButton}
          className="btn"
          aria-haspopup="menu"
          aria-expanded={!!newMenu}
          onClick={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            setNewMenu((open) =>
              open ? null : { x: box.left, y: box.bottom + 2 },
            );
          }}
        >
          <Plus size={13} aria-hidden />
          Nuevo
          <CaretDown size={11} aria-hidden />
        </button>
        {pendingUpdate && (
          <UpdateBadge
            version={pendingUpdate.version}
            onOpen={() => { if (updateProgress === undefined) setUpdateOffer(pendingUpdate); }}
          />
        )}
        {newMenu && (
          <ContextMenu
            x={newMenu.x}
            y={newMenu.y}
            label="Nuevo"
            width={240}
            anchor={newButton}
            onClose={closeNewMenu}
            items={[
              ...(
                [
                  ["newSql", "Ventana SQL"],
                  ["newTest", "Ventana de prueba"],
                  ["newCommand", "Ventana de comando"],
                ] as const
              ).map(([id, label]): ContextItem => ({
                label,
                keys: commands[id].keys,
                run: actions[id] && pick(actions[id]),
                pending: commands[id].pending,
              })),
              "sep",
              ...newWindowTemplates.map((template, index): ContextItem => ({
                label: template.menu,
                keys: index === 0 ? commands.newProgram.keys : undefined,
                run: pick(() => newProgram(template)),
              })),
            ]}
          />
        )}
        {tabMenu && <ContextMenu x={tabMenu.x} y={tabMenu.y} label={tabMenu.tab.label}
          items={tabMenuItems(tabMenu.tab)} onClose={closeTabMenu} width={240} />}
        {routineOptions && <ContextMenu x={routineOptions.x} y={routineOptions.y} label={routineOptions.name}
          items={routineOptions.items} onClose={closeRoutineOptions} width={360} className="program-declaration-menu" />}
        <ConnectionBar
          connections={connections}
          activeId={activeId}
          states={states}
          onSelect={setActiveId}
          onDisconnect={(id) => void disconnect(id)}
          onReconnect={(id) => void reconnectConnection(id)}
          reconnectError={activeId ? reconnectErrors[activeId] : undefined}
          onNew={() => setShowLogin(true)}
        />
        <div className="titlebar-center" data-tauri-drag-region>
          <button
            className="search"
            title="Buscar comando"
            onClick={actions.palette}
          >
            <MagnifyingGlass size={14} aria-hidden />
            <span>Buscar</span>
            <span className="kbd">{formatKeys(commands.palette.keys!)}</span>
          </button>
        </div>
        {program?.sql?.transaction ? (
          <span className="tx tx-open">
            <WarningCircle size={14} aria-hidden />
            Transacción abierta
          </span>
        ) : (
          <span className="tx">
            <CheckCircle size={14} aria-hidden />
            Sin transacción
          </span>
        )}
        <button
          className="btn"
          disabled={!actions.commit}
          onClick={actions.commit}
          title={program?.sql ? undefined : "Commit de la ventana SQL activa"}
        >
          Commit{" "}
          <span className="kbd">{formatKeys(commands.commit.keys!)}</span>
        </button>
        <button
          className="btn"
          disabled={!actions.rollback}
          onClick={actions.rollback}
          title={program?.sql ? undefined : "Rollback de la ventana SQL activa"}
        >
          Rollback{" "}
          <span className="kbd">{formatKeys(commands.rollback.keys!)}</span>
        </button>
        <button
          className="ib"
          aria-label={themeMode === "dark" ? "Tema claro" : "Tema oscuro"}
          title={themeMode === "dark" ? "Tema claro" : "Tema oscuro"}
          onClick={() => setThemeMode(toggleThemeMode().mode)}
        >
          {themeMode === "dark" ? (
            <Sun size={16} aria-hidden />
          ) : (
            <Moon size={16} aria-hidden />
          )}
        </button>
        <button className="ib" type="button" aria-label="Repositorio en GitHub" title="Repositorio en GitHub" onClick={() => {
          if (!isTauri()) {
            window.open("https://github.com/whiterdev/OpenPL", "_blank", "noopener,noreferrer");
            return;
          }
          void api.openRepository().catch((error: unknown) => showNotice(describeError(error).message, "error"));
        }}><GithubLogo size={16} aria-hidden /></button>
        <WindowControls />
      </header>

      {showPalette && <CommandPalette actions={actions} onClose={() => setShowPalette(false)} />}
      <div className="body">
        {active && explorerVisible && (
          <ObjectBrowser
            key={active.sessionId}
            connection={active}
            refreshKey={refreshTick}
            onOpenObject={(object, mode) => void onOpenObject(object, mode)}
            onConnectionLost={onConnectionLost}
            onSearchSchema={actions.searchSchema}
            onStatementHistory={actions.statementHistory}
            onNotice={showNotice}
            onQueryData={(object) => queryData(object)}
            onEditData={(object) => queryData(object, true)}
            onExportData={(object) => queryData(object, false, true)}
            onInspect={(object, mode) => setInspection({ object, mode, sessionId: active.sessionId })}
            onJob={(object, action) => {
              const sql = jobDraft(object, action);
              const label = `${jobActions[action]} ${objectName(object.owner, object.name)}`;
              if (sql && window.confirm(`¿${label} en ${active.label}?`)) {
                void openSql(active, sql, true, false, undefined, false, label);
              }
            }}
            onDraft={(action, type, object) => {
              if (action === "create") {
                if (type === "Table") {
                  const object: ObjectInfo = { owner: active.user?.toUpperCase() ?? "", name: "", object_type: "Table", status: "Valid", last_ddl_time: "" };
                  addProgram({ id: crypto.randomUUID(), label: "Nueva tabla", connection: active, table: { object, create: true }, readOnly: false, dirty: false });
                  return;
                }
                const sql = createDraft(type);
                if (sql) void openSql(active, sql);
              } else if (object) {
                if (action === "drop") {
                  const sql = dropDraft(object);
                  if (sql) void openSql(active, sql);
                } else if (action === "privileges") {
                  void openSql(active, privilegesQuery(object.name), true);
                } else {
                  setDraft({ object, connection: active, action });
                }
              }
            }}
            onTest={(object, x, y) => void testObject(active, object, x, y)}
          />
        )}
        <main className="workspace">
          {active && workspaceOffer && <section className="workspace-restore" aria-labelledby="workspace-restore-title">
            <header className="workspace-restore-heading">
              <ClockCounterClockwise size={20} aria-hidden />
              <div>
                <h2 id="workspace-restore-title">Sesión anterior</h2>
                <p role="status">{workspaceOffer.tabs.length === 1
                  ? "1 pestaña guardada"
                  : `${workspaceOffer.tabs.length} pestañas guardadas`}</p>
              </div>
            </header>
            <footer className="workspace-restore-actions">
              <button className="btn ghost" type="button" onClick={() => void resolveWorkspace(active, workspaceOffer, false)}>Descartar</button>
              <button className="btn primary" type="button" onClick={() => void resolveWorkspace(active, workspaceOffer, true)}>Restaurar</button>
            </footer>
          </section>}
          {!active && !program && (
            <div className="empty">
              <p>Sin conexión</p>
              <div className="empty-actions">
                <button
                  className="btn primary"
                  onClick={() => setShowLogin(true)}
                >
                  Conectar{" "}
                  <span className="kbd">
                    {formatKeys(commands.connect.keys!)}
                  </span>
                </button>
                <button className="btn" onClick={() => newProgram()}>
                  Nuevo programa{" "}
                  <span className="kbd">
                    {formatKeys(commands.newProgram.keys!)}
                  </span>
                </button>
              </div>
            </div>
          )}
          {!!programs.length && (
            <div className="program-workspace">
              <div className="program-tabs" aria-label="Programas abiertos">
                {programs.map((tab) => (
                  <div
                    key={tab.id}
                    className={`program-tab ${tab.connection?.environment ? `env-${tab.connection.environment}` : ""}`}
                    draggable
                    onDragStart={(event) => {
                      event.dataTransfer.setData(TAB_DRAG_TYPE, tab.id);
                      event.dataTransfer.effectAllowed = "move";
                    }}
                    onDragOver={(event) => {
                      if (event.dataTransfer.types.includes(TAB_DRAG_TYPE)) event.preventDefault();
                    }}
                    onDrop={(event) => {
                      if (!event.dataTransfer.types.includes(TAB_DRAG_TYPE)) return;
                      event.preventDefault();
                      const from = event.dataTransfer.getData(TAB_DRAG_TYPE);
                      setPrograms((current) => reorder(current,
                        current.findIndex((item) => item.id === from),
                        current.findIndex((item) => item.id === tab.id)));
                    }}
                  >
                    <button
                      aria-pressed={tab.id === programId}
                      onClick={() => setProgramId(tab.id)}
                      onContextMenu={(event) => {
                        event.preventDefault();
                        setTabMenu({ x: event.clientX, y: event.clientY, tab });
                      }}
                    >
                      {tab.label}
                      {tab.dirty ? " *" : ""}
                    </button>
                    <button
                      className="ib"
                      onClick={() => closeProgram(tab)}
                      aria-label={`Cerrar ${tab.label}`}
                      title={formatKeys(commands.closeTab.keys!)}
                    >
                      <X size={13} aria-hidden />
                    </button>
                  </div>
                ))}
              </div>
              {programs.map((tab) => (
                <div
                  key={tab.id}
                  className="program-document"
                  hidden={tab.id !== programId}
                >
                  {tab.table && tab.connection ? (
                    <TableEditor {...tab.table} sessionId={tab.connection.sessionId}
                      onClose={() => closeProgram(tab)} onDirty={dirtyHandler(tab.id)}
                      onSql={(sql) => { void openSql(tab.connection!, sql); }}
                      onData={(edit) => queryData(tab.table!.object, edit, false, tab.connection)} />
                  ) : tab.sql ? (
                    <Suspense fallback={<p role="status">Cargando editor…</p>}>
                      {states[tab.sql.sessionId] === "Disconnected" && (
                        <div>
                          <span role="status" title={reconnectErrors[tab.sql.sessionId]}>
                            {editorSessionExists(tab) ? "Sesión caída" : "Sesión desconectada"}
                          </span>
                          {editorSessionExists(tab) && (
                            <button className="btn" aria-label="Reconectar sesión SQL"
                              ref={tab.id === programId ? reconnectSqlButton : undefined}
                              onClick={() => void reconnect(tab.sql!.sessionId)}>
                              Reconectar
                            </button>
                          )}
                        </div>
                      )}
                      <SqlWindow
                        sessionId={tab.sql.sessionId}
                        symbols={tab.connection ? symbolSources.lookup(tab.connection.sessionId, null) : null}
                        catalog={tab.id === programId && tab.connection ? {
                          sessionId: tab.connection.sessionId,
                          owner: null,
                          openData: (object, edit) => queryData(object, edit, false, tab.connection),
                          openDdl: (object) => void onOpenObject(object, "definition", tab.connection),
                          openProgram: (object) => void onOpenObject(object, "view", tab.connection),
                        } : undefined}
                        openObject={(object, at) => void onOpenObject(object, "view", tab.connection, at)}
                        completion={sqlCatalog(tab.sql.sessionId)}
                        initialSql={tab.sql.initial}
                        command={tab.sql.command}
                        active={tab.id === programId}
                        onEditObject={(object) => {
                          if (object.object_type === "TABLE") {
                            queryData(object, true, false, tab.connection);
                            return;
                          }
                          const type = commandObjectTypes[object.object_type as keyof typeof commandObjectTypes];
                          if (type) void onOpenObject({ ...object, object_type: type, status: "Valid", last_ddl_time: "" }, "edit", tab.connection);
                        }}
                        testSettings={tab.sql.test}
                        runOnOpen={tab.sql.run}
                        exportOnOpen={tab.sql.exportOnOpen}
                        editOnOpen={tab.sql.edit}
                        environment={tab.connection?.environment ?? undefined}
                        ref={tab.id === programId ? programActions : undefined}
                        onDirty={dirtyHandler(tab.id)}
                        onStatement={(sql, ok) => {
                          const connectionId = tab.connection?.sessionId;
                          if (!connectionId) return;
                          const entry = { id: ++statementId.current, connectionId, sql, ok };
                          setStatementHistory((current) => [entry, ...current.slice(0, 199)]);
                        }}
                        onWorkspaceChange={tab.connection?.profileId && !tab.sql.command
                          ? (text) => rememberWorkspaceText(tab.id, text) : undefined}
                        onPendingChange={(count) => { gridPending.current[tab.id] = count; }}
                        onBusy={(busy) => setPrograms((all) => {
                          const current = all.find((item) => item.id === tab.id);
                          if (!current?.sql || !!current.sql.busy === busy) return all;
                          return all.map((item) => item.id === tab.id && item.sql
                            ? { ...item, sql: { ...item.sql, busy } }
                            : item);
                        })}
                        onTransaction={(open) =>
                          setPrograms((all) =>
                            all.map((item) =>
                              item.id === tab.id && item.sql
                                ? {
                                    ...item,
                                    sql: { ...item.sql, transaction: open },
                                  }
                                : item,
                            ),
                          )
                        }
                      />
                    </Suspense>
                  ) : tab.parts ? (
                    <Suspense fallback={<p role="status">Cargando editor…</p>}>
                      <ProgramWindow
                        parts={tab.parts}
                        symbols={tab.id === programId && editorConnection
                          ? symbolSources.lookup(editorConnection.sessionId, tab.object?.owner ?? null)
                          : null}
                        symbolSelf={tab.object ?? null}
                        initialTarget={tab.target}
                        onNavigate={(target) => {
                          const { location } = target;
                          if (location.where !== "object" || !editorConnection) return;
                          void onOpenObject(location.object, "view", editorConnection, {
                            partKind: location.partKind,
                            line: location.line,
                            column: location.column,
                          });
                        }}
                        sourceKey={tab.object && tab.connection
                          ? JSON.stringify([tab.connection.sessionId, tab.object.owner, tab.object.name])
                          : undefined}
                        registerSource={tab.object && tab.connection
                          ? (read) => symbolSources.register({
                              connection: tab.connection!.sessionId,
                              owner: tab.object!.owner,
                              name: tab.object!.name,
                            }, read)
                          : undefined}
                        readOnly={tab.readOnly}
                        onReadOnlyChange={tab.parts[0]?.kind === "DDL"
                          ? undefined : (readOnly) => updateProgram(tab.id, { readOnly })}
                        fileName={tab.fileName}
                        active={tab.id === programId}
                        catalog={
                          tab.id === programId && editorConnection
                            ? {
                                sessionId: editorConnection.sessionId,
                                owner: tab.object?.owner ?? null,
                                openData: (object, edit) => queryData(object, edit, false, editorConnection),
                                openDdl: (object) => void onOpenObject(object, "definition", editorConnection),
                                openProgram: (object) =>
                                  void onOpenObject(
                                    object,
                                    "view",
                                    editorConnection,
                                  ),
                              }
                            : undefined
                        }
                        readCurrentProgram={
                          tab.id === programId &&
                          editorConnection &&
                          programObject
                            ? () =>
                                fetchProgram(
                                  editorConnection.sessionId,
                                  programObject,
                                )
                            : undefined
                        }
                        compilationTarget={tab.object}
                        onTestRoutine={tab.id === programId && editorConnection && programObject
                          ? (name, x, y) => void testRoutine(editorConnection, programObject, name, x, y)
                          : undefined}
                        compile={
                          tab.id === programId &&
                          editorConnection &&
                          programObject &&
                          !tab.readOnly
                            ? {
                                production:
                                  editorConnection.environment === "prod",
                                session: (work) =>
                                  compileProgram(
                                    editorConnection.sessionId,
                                    programObject,
                                    work,
                                  ),
                                cancel: cancelCompile,
                              }
                            : undefined
                        }
                        ref={tab.id === programId ? programActions : undefined}
                        onDirty={dirtyHandler(tab.id)}
                        onWorkspaceChange={tab.workspaceProfileId
                          ? (doc) => rememberWorkspaceText(tab.id, doc) : undefined}
                      />
                    </Suspense>
                  ) : tab.error ? (
                    <p role="alert">{tab.error}</p>
                  ) : (
                    <p role="status">Cargando fuente…</p>
                  )}
                </div>
              ))}
            </div>
          )}
          {closing && (
            <TransactionDialog
              label={closing.label}
              onCommit={() => void finishTransaction(closing, "commit")}
              onRollback={() => void finishTransaction(closing, "rollback")}
              onCancel={() => setClosing(null)}
            />
          )}
          {notice && (
            <div className="toast" role={notice.kind === "error" ? "alert" : "status"}>
              <span>{notice.message}</span>
              {notice.kind === "error" && <button type="button" className="ib"
                aria-label="Cerrar aviso" title="Cerrar aviso" onClick={clearNotice}><X size={14} /></button>}
            </div>
          )}
        </main>
      </div>

      <footer className="statusbar">
        <button
          className="ib"
          aria-label={`${commands.toggleExplorer.label} (${formatKeys(commands.toggleExplorer.keys!)})`}
          title={`${commands.toggleExplorer.label}  ${formatKeys(commands.toggleExplorer.keys!)}`}
          style={{ width: 22, height: 22 }}
          disabled={!active}
          onClick={() => setExplorerVisible((v) => !v)}
        >
          <SidebarSimple size={14} />
        </button>
        {active && (
          <span
            className={`status-conn ${active.environment ? `env-${active.environment}` : ""}`}
          >
            <span className="dot" />
            {states[active.sessionId] === "Disconnected"
              ? "Desconectado"
              : "Conectado"}
          </span>
        )}
        <span style={{ flex: 1 }} />
        {zoom !== 1 && (
          <button className="status-zoom" onClick={() => setZoom(1)}
            aria-label={`Zoom ${zoomLabel(zoom)}. Volver al 100 %`}
            title={`${commands.zoomReset.label}  ${formatKeys(commands.zoomReset.keys!)}`}>
            {zoomLabel(zoom)}
          </button>
        )}
        {active && <span>Oracle {active.serverVersion}</span>}
        {client.version && <span>Instant Client {client.version}</span>}
      </footer>

      {showLogin && (
        <LoginDialog
          clientVersion={client.version}
          onCancel={() => setShowLogin(false)}
          onConnected={(c) => {
            setConnections((cs) => [...cs, c]);
            setActiveId(c.sessionId);
            setStates((s) => ({ ...s, [c.sessionId]: "Connected" }));
            setShowLogin(false);
            void offerWorkspace(c);
          }}
        />
      )}
      {tool === "scripts" && <AutoReplaceDialog close={() => setTool(null)} />}
      {tool === "search" && active && <SchemaSearch key={active.sessionId} connection={active}
        close={() => setTool(null)} onConnectionLost={onConnectionLost}
        open={(object) => { setTool(null); void onOpenObject(object, "definition", active); }} />}
      {tool === "changelog" && <ChangelogDialog current={appVersion} close={() => setTool(null)} />}
      {tool === "history" && active && (() => {
        const entries = statementHistory.filter((entry) => entry.connectionId === active.sessionId);
        return <ToolsDialog title={commands.statementHistory.label} close={() => setTool(null)}>
          {entries.length === 0 ? <p>Sin sentencias ejecutadas</p> :
            <ul className="tool-list" aria-label="Sentencias">
              {entries.map((entry) => <li key={entry.id}>
                <button type="button" className="btn"
                  onClick={() => { setTool(null); void openSql(active, entry.sql); }}>
                  {entry.ok ? "" : "Error · "}{entry.sql}
                </button>
              </li>)}
            </ul>}
          <div className="dialog-actions">
            <button type="button" className="btn" onClick={() => setTool(null)}>Cerrar</button>
          </div>
        </ToolsDialog>;
      })()}
      {showTheme && (
        <ThemeDialog
          background={background}
          onBackground={setBackground}
          onClose={() => {
            setShowTheme(false);
            setThemeMode(activeTheme().mode);
          }}
        />
      )}
      {updateOffer && (
        <UpdateDialog
          update={updateOffer}
          progress={updateProgress}
          onInstall={() => void installUpdate(updateOffer)}
          onLater={() => setUpdateOffer(null)}
        />
      )}
      {inspection && <ObjectInspector {...inspection} onClose={() => setInspection(null)} />}
      {draft && <ObjectDraftDialog object={draft.object} action={draft.action} onClose={() => setDraft(null)}
        onPrepare={(sql) => { void openSql(draft.connection, sql); setDraft(null); }} />}
    </div>
    </ZoomContext.Provider>
  );
}
