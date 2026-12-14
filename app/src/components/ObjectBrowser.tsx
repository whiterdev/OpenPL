import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type KeyboardEvent } from "react";
import { defaultRangeExtractor, useVirtualizer } from "@tanstack/react-virtual";
import {
  ArrowsClockwise,
  CaretDown,
  CaretRight,
  ClockCounterClockwise,
  Cube,
  Eye,
  Function as FunctionIcon,
  Funnel,
  Lightning,
  LinkSimple,
  ListNumbers,
  MagnifyingGlass,
  Package,
  Table,
  TreeStructure,
  AppWindow,
  Binoculars,
  Books,
  CalendarBlank,
  CirclesThree,
  Clock,
  Coffee,
  FolderSimple,
  Globe,
  HardDrives,
  Hash,
  IdentificationCard,
  Key,
  Link,
  Password,
  Rows,
  SquaresFour,
  Stack,
  Tag,
  TerminalWindow,
  Timer,
  Trash,
  User,
  UsersThree,
  type IconProps,
} from "@phosphor-icons/react";
import { api } from "../api";
import { commands, formatKeys } from "../keymap";
import { objectMenuItems, type InspectMode } from "../objectMenu";
import { createDraft, dropDraft, type DraftAction, type JobAction } from "../objectDraft";
import { describeError, type ActiveConnection, type ObjectInfo, type ObjectType, type Scope } from "../types";
import { ContextMenu, type ContextItem } from "./ContextMenu";
import { ToolsDialog } from "./ToolsDialog";
import "./ObjectBrowser.css";

const CODE = "var(--fn)";
const DATA = "var(--st)";
const SCHED = "var(--env-qa)";
const SEC = "var(--kw)";
const STORE = "var(--muted)";

const TYPES: { t: ObjectType; label: string; Icon: ComponentType<IconProps>; tint: string }[] = [
  { t: "Package", label: "Paquetes", Icon: Package, tint: "var(--accent)" },
  { t: "Procedure", label: "Procedimientos", Icon: FunctionIcon, tint: CODE },
  { t: "Function", label: "Funciones", Icon: FunctionIcon, tint: CODE },
  { t: "Trigger", label: "Triggers", Icon: Lightning, tint: SCHED },
  { t: "Type", label: "Tipos", Icon: Cube, tint: "var(--ty)" },
  { t: "JavaSource", label: "Fuentes Java", Icon: Coffee, tint: CODE },
  { t: "JavaClass", label: "Clases Java", Icon: Coffee, tint: CODE },
  { t: "DbmsJob", label: "DBMS_Jobs", Icon: Clock, tint: SCHED },
  { t: "Queue", label: "Colas", Icon: Rows, tint: DATA },
  { t: "QueueTable", label: "Tablas de cola", Icon: Rows, tint: DATA },
  { t: "Library", label: "Librerías", Icon: Books, tint: CODE },
  { t: "Directory", label: "Directorios", Icon: FolderSimple, tint: STORE },
  { t: "Table", label: "Tablas", Icon: Table, tint: DATA },
  { t: "Index", label: "Índices", Icon: Hash, tint: DATA },
  { t: "Constraint", label: "Restricciones", Icon: Key, tint: DATA },
  { t: "View", label: "Vistas", Icon: Eye, tint: DATA },
  { t: "MaterializedView", label: "Vistas materializadas", Icon: Stack, tint: DATA },
  { t: "Sequence", label: "Secuencias", Icon: ListNumbers, tint: STORE },
  { t: "User", label: "Usuarios", Icon: User, tint: SEC },
  { t: "Profile", label: "Perfiles", Icon: IdentificationCard, tint: SEC },
  { t: "Role", label: "Roles", Icon: UsersThree, tint: SEC },
  { t: "Synonym", label: "Sinónimos", Icon: LinkSimple, tint: STORE },
  { t: "DatabaseLink", label: "Database links", Icon: Globe, tint: STORE },
  { t: "Tablespace", label: "Tablespaces", Icon: HardDrives, tint: STORE },
  { t: "Cluster", label: "Clusters", Icon: CirclesThree, tint: DATA },
  { t: "WindowGroup", label: "Grupos de ventanas", Icon: SquaresFour, tint: SCHED },
  { t: "Window", label: "Ventanas", Icon: AppWindow, tint: SCHED },
  { t: "Schedule", label: "Calendarios", Icon: CalendarBlank, tint: SCHED },
  { t: "Program", label: "Programas", Icon: TerminalWindow, tint: SCHED },
  { t: "Chain", label: "Cadenas", Icon: Link, tint: SCHED },
  { t: "Job", label: "Jobs", Icon: Timer, tint: SCHED },
  { t: "JobClass", label: "Clases de job", Icon: Tag, tint: SCHED },
  { t: "Credential", label: "Credenciales", Icon: Password, tint: SEC },
  { t: "FileWatcher", label: "Vigilantes de archivos", Icon: Binoculars, tint: SCHED },
  { t: "RecycleBin", label: "Papelera", Icon: Trash, tint: STORE },
];

const ROW = 24;
/** jsdom y listas cortas: sin virtualizar. Con más filas, solo se dibujan las visibles. */
const VIRTUALIZE_ABOVE = 200;

type Row =
  | { kind: "type"; i: number }
  | { kind: "obj"; i: number; o: ObjectInfo }
  | { kind: "note"; i: number; state: "loading" | "empty" | "error"; text: string };

interface Props {
  connection: ActiveConnection;
  onOpenObject: (o: ObjectInfo, mode?: "view" | "edit") => void;
  onConnectionLost: () => void;
  refreshKey: number;
  onNotice?: (message: string) => void;
  onQueryData?: (o: ObjectInfo) => void;
  onEditData?: (o: ObjectInfo) => void;
  onExportData?: (o: ObjectInfo) => void;
  onInspect?: (object: ObjectInfo, mode: InspectMode) => void;
  onDraft?: (action: DraftAction, type: ObjectType, object?: ObjectInfo) => void;
  onJob?: (object: ObjectInfo, action: JobAction) => void;
  onTest?: (o: ObjectInfo, x: number, y: number) => void;
  onSearchSchema?: () => void;
  onStatementHistory?: () => void;
}

export function SchemaSearch({ connection, close, open, onConnectionLost }: {
  connection: ActiveConnection;
  close: () => void;
  open: (object: ObjectInfo) => void;
  onConnectionLost: () => void;
}) {
  const [name, setName] = useState("");
  const [type, setType] = useState<ObjectType>("Table");
  const [scope, setScope] = useState<Scope>("Mine");
  const [results, setResults] = useState<ObjectInfo[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const revision = useRef(0);

  function reset() {
    revision.current += 1;
    setResults(null);
    setError("");
  }

  async function search() {
    if (!name.trim() || loading) return;
    reset();
    const current = revision.current;
    setLoading(true);
    try {
      const objects = await api.listObjects(connection.sessionId, scope, type, name.trim());
      if (revision.current === current) setResults(objects);
    } catch (cause) {
      const detail = describeError(cause);
      if (detail.kind === "ConnectionLost") onConnectionLost();
      if (revision.current === current) setError([detail.code, detail.message].filter(Boolean).join(" "));
    } finally {
      setLoading(false);
    }
  }

  return (
    <ToolsDialog title={commands.searchSchema.label} close={close}>
      <form onSubmit={(event) => { event.preventDefault(); void search(); }}>
        <label>Nombre
          <input value={name} onChange={(event) => { setName(event.target.value); reset(); }} spellCheck={false} />
        </label>
        <label>Tipo
          <select value={type} onChange={(event) => { setType(event.target.value as ObjectType); reset(); }}>
            {TYPES.map(({ t, label }) => <option key={t} value={t}>{label}</option>)}
          </select>
        </label>
        <label>Alcance
          <select value={scope} onChange={(event) => { setScope(event.target.value as Scope); reset(); }}>
            <option value="Mine">Mis objetos</option>
            <option value="All">Objetos accesibles</option>
          </select>
        </label>
        <div role="status">{loading ? "Buscando…" : results?.length === 0 ? "Sin coincidencias" : ""}</div>
        {error && <p role="alert">{error}</p>}
        {!!results?.length && <ul className="tool-list" aria-label="Resultados">
          {results.map((object) => (
            <li key={JSON.stringify([object.owner, object.name, object.object_type])}>
              <button type="button" className="btn" onClick={() => open(object)}>
                {object.owner ? `${object.owner}.${object.name}` : object.name}
              </button>
            </li>
          ))}
        </ul>}
        <div className="dialog-actions">
          <button type="submit" className="btn primary" disabled={!name.trim() || loading}>Buscar</button>
          <button type="button" className="btn" onClick={close}>Cerrar</button>
        </div>
      </form>
    </ToolsDialog>
  );
}

export function ObjectBrowser({ connection, onOpenObject, onConnectionLost, refreshKey, onNotice, onQueryData, onEditData, onExportData, onInspect, onDraft, onJob, onTest, onSearchSchema, onStatementHistory }: Props) {
  const [scope, setScope] = useState<Scope>("Mine");
  const [filter, setFilter] = useState("");
  const [query, setQuery] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Set<ObjectType>>(new Set());
  const [cache, setCache] = useState<Record<string, ObjectInfo[]>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const inflight = useRef(new Set<string>());
  const generation = useRef(0);
  const [localRefresh, setLocalRefresh] = useState(0);
  const [menu, setMenu] = useState<{ x: number; y: number; label: string; items: (ContextItem | "sep")[] } | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);

  const copy = (text: string) => void navigator.clipboard?.writeText(text);
  const refresh = () => setLocalRefresh((n) => n + 1);

  function objectMenu(e: React.MouseEvent, o: ObjectInfo) {
    e.preventDefault();
    const full = o.owner ? `${o.owner}.${o.name}` : o.name;
    const items = objectMenuItems(o.object_type, {
      open: () => onOpenObject(o),
      view: () => onOpenObject(o, "view"),
      edit: () => onOpenObject(o, "edit"),
      recompile: () => void recompile(o),
      copyDdl: () => void copyDdl(o),
      copyName: () => copy(o.name),
      copyFullName: () => copy(full),
      refresh,
      queryData: onQueryData && (() => onQueryData(o)),
      editData: onEditData && (() => onEditData(o)),
      exportData: onExportData && (() => onExportData(o)),
      inspect: onInspect && ((mode) => onInspect(o, mode)),
      draft: onDraft && ((action) => onDraft(action, o.object_type, o)),
      job: onJob && ((action) => onJob(o, action)),
      canDrop: !!dropDraft(o),
      test: onTest && (() => onTest(o, e.clientX, e.clientY)),
    });
    setMenu({ x: e.clientX, y: e.clientY, label: full, items });
  }

  async function copyDdl(o: ObjectInfo) {
    try {
      const ddl = await api.objectDdl(connection.sessionId, o.object_type, o.owner, o.name);
      copy(ddl);
      onNotice?.("DDL copiado");
    } catch (err) {
      const d = describeError(err);
      if (d.kind === "ConnectionLost") onConnectionLost();
      onNotice?.(d.code ? `${d.code} ${d.message}` : d.message);
    }
  }

  async function recompile(o: ObjectInfo) {
    if (connection.environment === "prod" && !window.confirm(`¿Recompilar ${o.name} en producción?`)) return;
    try {
      const r = await api.recompile(connection.sessionId, o.object_type, o.owner, o.name);
      onNotice?.(r.with_errors ? `${o.name} compilado con errores` : `${o.name} compilado`);
      refresh();
    } catch (err) {
      const d = describeError(err);
      if (d.kind === "ConnectionLost") onConnectionLost();
      onNotice?.(d.code ? `${d.code} ${d.message}` : d.message);
    }
  }

  function typeMenu(e: React.MouseEvent, t: ObjectType, label: string) {
    e.preventDefault();
    const open = expanded.has(t);
    const loaded = cache[keyOf(t)];
    setMenu({
      x: e.clientX,
      y: e.clientY,
      label,
      items: [
        { label: open ? "Contraer" : "Expandir", run: () => toggle(t) },
        ...(createDraft(t) ? [{ label: "Nuevo…", run: () => onDraft?.("create", t) }] : []),
        "sep",
        {
          label: "Copiar nombres separados por coma",
          run: loaded && loaded.length ? () => copy(loaded.map((o) => o.name).join(", ")) : undefined,
        },
        { label: "Refrescar", keys: commands.refreshExplorer.keys, run: refresh },
      ],
    });
  }

  const keyOf = (t: ObjectType) => `${scope}|${t}|${query ?? ""}`;

  // Debounce del filtro.
  useEffect(() => {
    const h = window.setTimeout(() => setQuery(filter.trim() || null), 300);
    return () => window.clearTimeout(h);
  }, [filter]);

  // Refrescar: vacía la caché; el efecto de carga vuelve a pedir lo expandido.
  const firstRefresh = useRef(true);
  useEffect(() => {
    if (firstRefresh.current) {
      firstRefresh.current = false;
      return;
    }
    // Respuestas en vuelo de antes del refresco se descartan al llegar.
    generation.current += 1;
    inflight.current = new Set();
    setCache({});
    setErrors({});
  }, [refreshKey, localRefresh]);

  useEffect(() => {
    for (const t of expanded) {
      const key = keyOf(t);
      // Un tipo con error no se reintenta solo: se reintenta al refrescar.
      if (cache[key] || errors[key] || inflight.current.has(key)) continue;
      const gen = generation.current;
      const pending = inflight.current;
      pending.add(key);
      api
        .listObjects(connection.sessionId, scope, t, query)
        .then((v) => {
          if (gen !== generation.current) return;
          setCache((c) => ({ ...c, [key]: v }));
          setErrors(({ [key]: _old, ...rest }) => rest);
        })
        .catch((e) => {
          if (gen !== generation.current) return;
          const d = describeError(e);
          if (d.kind === "ConnectionLost") onConnectionLost();
          setErrors((er) => ({ ...er, [key]: d.code ? `${d.code} ${d.message}` : d.message }));
        })
        .finally(() => pending.delete(key));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expanded, scope, query, cache, connection.sessionId]);

  const rows: Row[] = useMemo(() => {
    const out: Row[] = [];
    TYPES.forEach((ty, i) => {
      out.push({ kind: "type", i });
      if (!expanded.has(ty.t)) return;
      const key = keyOf(ty.t);
      const list = cache[key];
      if (errors[key]) out.push({ kind: "note", i, state: "error", text: errors[key] });
      else if (!list) out.push({ kind: "note", i, state: "loading", text: "Cargando…" });
      else if (!list.length) out.push({ kind: "note", i, state: "empty", text: query ? `Sin coincidencias para «${query}»` : "Sin objetos" });
      else for (const o of list) out.push({ kind: "obj", i, o });
    });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expanded, cache, errors, scope, query]);

  const scrollRef = useRef<HTMLDivElement>(null);
  const [focusedRow, setFocusedRow] = useState<string | null>(null);
  const requestedFocus = useRef<string | null>(null);
  const rowKey = (row: Row) => row.kind === "obj"
    ? JSON.stringify([row.i, row.o.owner, row.o.name, row.o.object_type])
    : `${row.kind}-${row.i}`;
  const tabIndex = Math.max(0, rows.findIndex((row) => rowKey(row) === focusedRow));
  const tabKey = rowKey(rows[tabIndex]);
  const virtual = rows.length > VIRTUALIZE_ABOVE;
  const virtualizer = useVirtualizer({
    count: virtual ? rows.length : 0,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW,
    overscan: 12,
    rangeExtractor: (range) => {
      const visible = defaultRangeExtractor(range);
      return visible.includes(tabIndex) ? visible : [...visible, tabIndex].sort((a, b) => a - b);
    },
  });

  function navigate(event: KeyboardEvent, row: Row) {
    const index = rows.indexOf(row);
    const type = TYPES[row.i].t;
    let target: Row | undefined;
    const previous = (from: number) => {
      for (let i = from; i >= 0; i--) {
        if (rows[i].kind !== "note") return rows[i];
      }
    };
    switch (event.key) {
      case "ArrowDown": target = rows.slice(index + 1).find((item) => item.kind !== "note"); break;
      case "ArrowUp": target = previous(index - 1); break;
      case "Home": target = rows[0]; break;
      case "End": target = previous(rows.length - 1); break;
      case "ArrowRight":
        if (row.kind === "type" && !expanded.has(type)) toggle(type);
        else if (row.kind === "type" && rows[index + 1]?.kind === "obj") target = rows[index + 1];
        break;
      case "ArrowLeft":
        if (row.kind === "type" && expanded.has(type)) toggle(type);
        else if (row.kind === "obj") target = rows.find((item) => item.i === row.i && item.kind === "type");
        break;
      default: return;
    }
    event.preventDefault();
    if (!target || target === row) return;
    requestedFocus.current = rowKey(target);
    setFocusedRow(requestedFocus.current);
    if (virtual) virtualizer.scrollToIndex(rows.indexOf(target), { align: "auto" });
  }

  function toggle(t: ObjectType) {
    setExpanded((s) => {
      const n = new Set(s);
      if (n.has(t)) n.delete(t);
      else n.add(t);
      return n;
    });
  }

  function retry(t: ObjectType) {
    const key = keyOf(t);
    setErrors(({ [key]: _failed, ...rest }) => rest);
    setCache((c) => ({ ...c }));
  }

  function onObjKey(e: KeyboardEvent, o: ObjectInfo) {
    if (e.key === "Enter") onOpenObject(o);
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "c") copy(o.name);
  }

  function renderRow(r: Row, style?: React.CSSProperties) {
    const ty = TYPES[r.i];
    const key = rowKey(r);
    const focusProps = {
      tabIndex: key === tabKey ? 0 : -1,
      onFocus: () => setFocusedRow(key),
      ref: (node: HTMLDivElement | null) => {
        if (node && requestedFocus.current === key) {
          requestedFocus.current = null;
          node.focus({ preventScroll: virtual });
        }
      },
    };
    if (r.kind === "type") {
      const list = cache[keyOf(ty.t)];
      const open = expanded.has(ty.t);
      return (
        <div
          key={`t-${ty.t}`}
          role="treeitem"
          aria-level={1}
          aria-label={ty.label}
          aria-expanded={open}
          {...focusProps}
          className="ob-row ob-type"
          style={style}
          onClick={() => toggle(ty.t)}
          onContextMenu={(e) => typeMenu(e, ty.t, ty.label)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              toggle(ty.t);
            } else navigate(e, r);
          }}
        >
          {open ? <CaretDown size={10} className="ob-caret" aria-hidden /> : <CaretRight size={10} className="ob-caret" aria-hidden />}
          <ty.Icon size={15} color={ty.tint} aria-hidden />
          <span className="ob-label">{ty.label}</span>
          {open && list && <span className="ob-count">{list.length}</span>}
        </div>
      );
    }
    if (r.kind === "note") {
      return (
        <div key={`n-${ty.t}`} role="treeitem" aria-level={2} aria-label={r.text} tabIndex={-1}
          className={`ob-row ob-note ob-note-${r.state}`} style={style}>
          <span className="ob-label" title={r.text}>{r.text}</span>
          {r.state === "error" && (
            <button className="btn ghost ob-retry" aria-label={`Reintentar ${ty.label}`} onClick={() => retry(ty.t)}>
              Reintentar
            </button>
          )}
        </div>
      );
    }
    const o = r.o;
    const shown = scope === "All" && o.owner ? `${o.owner}.${o.name}` : o.name;
    const invalid = o.status === "Invalid";
    return (
      <div
        key={key}
        role="treeitem"
        aria-level={2}
        aria-label={invalid ? `${shown}, inválido` : shown}
        {...focusProps}
        className="ob-row ob-obj"
        style={style}
        onDoubleClick={() => onOpenObject(o)}
        onContextMenu={(e) => objectMenu(e, o)}
        onKeyDown={(e) => { navigate(e, r); onObjKey(e, o); }}
      >
        <ty.Icon size={15} color={ty.tint} aria-hidden />
        <span className="ob-label">{shown}</span>
        {invalid && <span className="ob-invalid">inválido</span>}
      </div>
    );
  }

  return (
    <aside className="ob" aria-label="Explorador de objetos">
      <div className="ob-head">
        <button className="ib active" aria-label="Objetos" aria-pressed="true">
          <TreeStructure size={16} />
        </button>
        <button className="ib" aria-label={commands.searchSchema.label}
          title={`${commands.searchSchema.label} (${formatKeys(commands.searchSchema.keys!)})`}
          onClick={onSearchSchema} disabled={!onSearchSchema}>
          <MagnifyingGlass size={16} />
        </button>
        <button className="ib" aria-label={commands.statementHistory.label}
          title={`${commands.statementHistory.label} (${formatKeys(commands.statementHistory.keys!)})`}
          onClick={onStatementHistory} disabled={!onStatementHistory}>
          <ClockCounterClockwise size={16} />
        </button>
        <span style={{ flex: 1 }} />
        <button
          className="ib"
          aria-label={`Refrescar (${formatKeys(commands.refreshExplorer.keys!)})`}
          title={`Refrescar  ${formatKeys(commands.refreshExplorer.keys!)}`}
          onClick={() => setLocalRefresh((n) => n + 1)}
        >
          <ArrowsClockwise size={15} />
        </button>
        <div role="radiogroup" aria-label="Alcance" className="ob-scope">
          {(["Mine", "All"] as Scope[]).map((s) => (
            <button key={s} role="radio" aria-checked={scope === s} onClick={() => setScope(s)}>
              {s === "Mine" ? "Míos" : "Todos"}
            </button>
          ))}
        </div>
      </div>
      <label className="ob-filter">
        <Funnel size={13} aria-hidden />
        <input aria-label="Filtrar objetos" value={filter} onChange={(e) => setFilter(e.target.value)} spellCheck={false} />
      </label>
      <div role="tree" aria-label={`Objetos de ${connection.label}`} className="ob-tree" ref={scrollRef}>
        {virtual ? (
          <div style={{ height: virtualizer.getTotalSize(), position: "relative" }}>
            {virtualizer.getVirtualItems().map((vi) =>
              renderRow(rows[vi.index], { position: "absolute", top: 0, left: 0, right: 0, transform: `translateY(${vi.start}px)` }),
            )}
          </div>
        ) : (
          rows.map((r) => renderRow(r))
        )}
      </div>
      {menu && <ContextMenu x={menu.x} y={menu.y} label={menu.label} items={menu.items} onClose={closeMenu} />}
    </aside>
  );
}
