import { useEffect, useId, useRef, useState } from "react";
import { api, clipboard } from "../api";
import { identifier } from "../sqlName";
import { catalogColumn, columnDraftSql, invalidColumn, tableSections, tableStatement, type TableColumnDraft, type TableSection } from "../tableEditor";
import { describeError, type ObjectInfo } from "../types";
import "./ObjectInspector.css";

const tabs = ["Datos", ...Object.keys(tableSections) as TableSection[], "Ver SQL"] as const;
type Tab = typeof tabs[number];

const commonTypes = [
  "VARCHAR2(100)", "NVARCHAR2(100)", "CHAR(1)", "NCHAR(1)", "NUMBER", "NUMBER(10,2)",
  "BINARY_FLOAT", "BINARY_DOUBLE", "FLOAT", "DATE", "TIMESTAMP", "TIMESTAMP WITH TIME ZONE",
  "TIMESTAMP WITH LOCAL TIME ZONE", "INTERVAL YEAR TO MONTH", "INTERVAL DAY TO SECOND",
  "RAW(16)", "LONG", "LONG RAW", "BLOB", "CLOB", "NCLOB", "BFILE", "ROWID", "UROWID",
];
const enabledControls = {
  Claves: { status: 3, enable: 1, disable: 2 },
  Restricciones: { status: 1, enable: 1, disable: 2 },
  Triggers: { status: 2, enable: 1, disable: 2 },
};
const newColumn = (id: number): TableColumnDraft => ({ id, name: "", type: "VARCHAR2(100)", nullable: true, expression: "", comment: "" });

export function TableEditor({ object, create = false, sessionId, onData, onClose, onDirty, onSql }: {
  object: ObjectInfo;
  create?: boolean;
  sessionId: string;
  onData: (edit: boolean) => void;
  onClose: () => void;
  onDirty?: (dirty: boolean) => void;
  onSql?: (sql: string) => void;
}) {
  const prefix = useId();
  const [tab, setTab] = useState<Tab>(create ? "General" : "Columnas");
  const [ddl, setDdl] = useState<{ text: string } | { error: string }>();
  const viewingSql = tab === "Ver SQL";
  useEffect(() => {
    if (create || !viewingSql) return;
    let current = true;
    setDdl(undefined);
    void api.objectDdl(sessionId, "Table", object.owner, object.name).then(
      (text) => { if (current) setDdl({ text }); },
      (error: unknown) => { if (current) setDdl({ error: describeError(error).message }); },
    );
    return () => { current = false; };
  }, [create, viewingSql, sessionId, object.owner, object.name]);
  const visibleTabs: readonly Tab[] = create ? tabs.filter((name) => name !== "Datos") : tabs;
  const [owner, setOwner] = useState(object.owner);
  const [name, setName] = useState(object.name);
  const [comment, setComment] = useState<string>();
  const [originalComment, setOriginalComment] = useState("");
  const [logging, setLogging] = useState<string>();
  const [originalLogging, setOriginalLogging] = useState("");
  const [storage, setStorage] = useState<Record<string, string>>({});
  const [originalStorage, setOriginalStorage] = useState<Record<string, string>>({});
  const [original, setOriginal] = useState<TableColumnDraft[]>([]);
  const [rows, setRows] = useState<TableColumnDraft[] | null>(create ? [newColumn(0)] : null);
  const nextColumn = useRef(1);
  const [index, setIndex] = useState(0);
  const [fields, setFields] = useState<string[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [metadata, setMetadata] = useState<Awaited<ReturnType<typeof api.tableMetadata>> | null>(null);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState<{ section: TableSection; index: number; fields: string[] }[]>([]);
  const [copyStatus, setCopyStatus] = useState("");
  const section = tab === "Datos" || tab === "Ver SQL" ? null : tab;
  const operation = section ? tableSections[section].actions[index] : null;
  const toggle = section === "Claves" || section === "Restricciones" || section === "Triggers"
    ? enabledControls[section]
    : undefined;
  const target = create ? { ...object, owner, name } : object;
  const statement = section && target.name.trim() ? tableStatement(target, section, index, fields) : "";
  const columnSql = rows ? columnDraftSql(target, rows, original, create) : [];
  const invalidStorage = Object.entries(storage).some(([key, value]) => key !== "Tablespace" &&
    value !== "" && (!/^\d+$/.test(value) || (key === "PCTFREE" ? Number(value) > 99 : Number(value) < 1 || Number(value) > 255)));
  const invalid = invalidStorage || !name.trim() || rows?.length === 0 || !!rows?.some((row) => invalidColumn(row) ||
    rows.some((other) => other.id !== row.id && other.name === row.name) ||
    original.some((before) => before.id !== row.id && before.name === row.name)) || create && !rows?.length;
  const queuedSql = draft.map((item) => tableStatement(target, item.section, item.index, item.fields));
  const script = invalid ? "" : [
    ...columnSql, ...queuedSql,
    comment !== undefined && comment !== originalComment ? tableStatement(target, "General", 1, [comment]) : "",
    logging !== undefined && logging !== originalLogging && logging ? tableStatement(target, "General", logging === "YES" ? 2 : 3, []) : "",
    ...Object.entries(storage).filter(([key, value]) => value && value !== originalStorage[key]).map(([key, value]) =>
      tableStatement(target, "General", 4, [key === "Tablespace" ? `MOVE TABLESPACE ${identifier(value)}` : `${key} ${value}`])),
    !create && name !== object.name ? tableStatement(object, "General", 0, [name]) : "",
  ].filter(Boolean).join("\n\n");
  const dirty = draft.length > 0 || owner !== object.owner || name !== object.name || comment !== undefined && comment !== originalComment ||
    logging !== undefined && logging !== originalLogging || Object.keys(storage).length > 0 ||
    !!rows && !create && rows !== original || create && !!rows?.some((row) => row.name.trim());
  useEffect(() => { onDirty?.(dirty); }, [dirty, onDirty]);
  useEffect(() => {
    if (!section || create || section === "Columnas" && rows !== null) return;
    let current = true;
    void api.tableMetadata(sessionId, object.owner, object.name, section).then(
      (value) => {
        if (!current) return;
        setMetadata(value);
        if (section === "Columnas") {
          const columns = value.rows.map(catalogColumn);
          nextColumn.current = columns.length;
          setOriginal(columns);
          setRows(columns);
        }
        if (section === "General") {
          setOriginalComment(value.rows[0]?.[1] ?? "");
          setOriginalLogging(value.rows[0]?.[3] ?? "");
          setOriginalStorage({ Tablespace: value.rows[0]?.[2] ?? "", PCTFREE: value.rows[0]?.[4] ?? "", INITRANS: value.rows[0]?.[5] ?? "" });
        }
      },
      (reason: unknown) => { if (current) setError(describeError(reason).message); },
    );
    return () => { current = false; };
  }, [create, object, rows, section, sessionId]);

  function changeTab(next: Tab) {
    if (next === tab) return;
    setTab(next);
    setIndex(0);
    setFields([]);
    setSelected(null);
    setMetadata(null);
    setError("");
    setCopyStatus("");
  }

  function selectFields(actionIndex: number, row: (string | null)[] | undefined) {
    if (!section) return;
    const action = tableSections[section].actions[actionIndex];
    setIndex(actionIndex);
    setFields(action.fields.map((field) => {
      const label = typeof field === "string" ? field : field.label;
      if (label === "Nombre" || label === "Destinatario") return row?.[0] ?? "";
      if (label === "Esquema") return row?.[1] ?? object.owner;
      if (label === "Privilegio SQL") return row?.[1] ?? "";
      if (label === "Valor por defecto") return row?.[6]?.trim() ?? "";
      if (label === "Condición SQL") return row?.[2]?.trim() ?? "";
      if (label === "Comentario") return row?.[section === "General" ? 1 : 7] ?? "";
      return "";
    }));
  }

  function updateColumn(id: number, change: Partial<TableColumnDraft>) {
    setRows((current) => current?.map((row) => row.id === id ? { ...row, ...change } : row) ?? null);
  }

  return <section className="table-editor" aria-labelledby={`${prefix}-title`}>
    <header>
      <h2 id={`${prefix}-title`}>{create ? "Nueva tabla" : `Editar tabla · ${object.owner}.${object.name}`}</h2>
      <button type="button" className="btn" onClick={onClose}>Cerrar</button>
    </header>
    <div role="tablist" aria-label="Editor de tabla" className="table-editor-tabs" onKeyDown={(event) => {
      const current = visibleTabs.indexOf(tab);
      const next = { ArrowLeft: (current + visibleTabs.length - 1) % visibleTabs.length, ArrowRight: (current + 1) % visibleTabs.length, Home: 0, End: visibleTabs.length - 1 }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      changeTab(visibleTabs[next]);
      event.currentTarget.querySelectorAll("button")[next]?.focus();
    }}>
      {visibleTabs.map((name, i) => <button key={name} id={`${prefix}-tab-${i}`} role="tab" type="button"
        aria-controls={`${prefix}-panel`} aria-selected={tab === name} tabIndex={tab === name ? 0 : -1}
        className="btn" onClick={() => changeTab(name)}>{name}</button>)}
    </div>
    <div role="tabpanel" id={`${prefix}-panel`} aria-labelledby={`${prefix}-tab-${visibleTabs.indexOf(tab)}`}>
      {tab === "Datos" && <>
        <button className="btn" onClick={() => onData(false)}>Ver datos</button>
        <button className="btn" onClick={() => onData(true)}>Editar filas</button>
      </>}
      {tab === "General" && <div className="table-editor-properties">
        <label>Esquema<input value={owner} readOnly={!create} onChange={(event) => setOwner(event.target.value)} /></label>
        <label>Nombre de tabla<input value={name} onChange={(event) => setName(event.target.value)} /></label>
        <label>Comentario<textarea value={comment ?? originalComment} onChange={(event) => setComment(event.target.value)} disabled={!create && !metadata} /></label>
        <label>Registro<select value={logging ?? originalLogging} onChange={(event) => setLogging(event.target.value)} disabled={!create && !metadata}>
          <option value="">Predeterminado</option><option value="YES">LOGGING</option><option value="NO">NOLOGGING</option>
        </select></label>
        {["Tablespace", "PCTFREE", "INITRANS"].map((key) => <label key={key}>{key}<input value={storage[key] ?? originalStorage[key] ?? ""}
          inputMode={key === "Tablespace" ? "text" : "numeric"} disabled={!create && !metadata}
          onChange={(event) => setStorage({ ...storage, [key]: event.target.value })} /></label>)}
        {error && <p role="alert">{error}</p>}
      </div>}
      {tab === "Columnas" && (error ? <p role="alert">{error}</p> : rows === null ? <p role="status">Cargando…</p> : <>
        <div className="table-editor-grid"><table>
          <thead><tr>{["Nombre", "Tipo", "Virtual", "Admite NULL", "Valor por defecto o expresión", "Identidad", "En NULL", "Invisible", "Comentario", "Acciones"].map((label) => <th key={label} scope="col">{label}</th>)}</tr></thead>
          <tbody>{rows.map((row, i) => {
            const existing = original.some((column) => column.id === row.id);
            return <tr key={row.id}>
            <td><input aria-label={`Nombre de columna ${i + 1}`} value={row.name} onChange={(event) => updateColumn(row.id, { name: event.target.value })} /></td>
            <td><input aria-label={`Tipo de columna ${i + 1}`} list={`${prefix}-types`} value={row.type} readOnly={existing && (row.virtual || row.identity)} onChange={(event) => updateColumn(row.id, { type: event.target.value })} /></td>
            <td><input type="checkbox" aria-label={`Virtual ${i + 1}`} checked={!!row.virtual} disabled={existing || row.identity} onChange={(event) => updateColumn(row.id, { virtual: event.target.checked, onNull: false, nullable: true })} /></td>
            <td><input type="checkbox" aria-label={`Admite NULL ${i + 1}`} checked={row.nullable && !row.identity && !row.onNull} disabled={row.identity || row.onNull || existing && row.virtual} onChange={(event) => updateColumn(row.id, { nullable: event.target.checked })} /></td>
            <td><input aria-label={`Valor por defecto ${i + 1}`} value={row.identity ? "" : row.expression} readOnly={row.identity || existing && row.virtual} onChange={(event) => updateColumn(row.id, { expression: event.target.value })} /></td>
            <td><input type="checkbox" aria-label={`Identidad ${i + 1}`} checked={!!row.identity} disabled={existing || row.virtual} onChange={(event) => updateColumn(row.id, { identity: event.target.checked, expression: "", type: event.target.checked ? "NUMBER" : row.type })} /></td>
            <td><input type="checkbox" aria-label={`En NULL ${i + 1}`} checked={!!row.onNull} disabled={existing || row.virtual} onChange={(event) => updateColumn(row.id, { onNull: event.target.checked })} /></td>
            <td><input type="checkbox" aria-label={`Invisible ${i + 1}`} checked={!!row.invisible} onChange={(event) => updateColumn(row.id, { invisible: event.target.checked })} /></td>
            <td><input aria-label={`Comentario ${i + 1}`} value={row.comment} onChange={(event) => updateColumn(row.id, { comment: event.target.value })} /></td>
            <td><button className="btn" aria-label={`Quitar columna ${i + 1}`} onClick={() => setRows(rows.filter((item) => item.id !== row.id))}>Quitar</button></td>
          </tr>;
          })}</tbody>
        </table></div>
        <datalist id={`${prefix}-types`}>{commonTypes.map((type) => <option value={type} key={type} />)}</datalist>
        <button className="btn" onClick={() => setRows([...rows, newColumn(nextColumn.current++)])}>Agregar columna</button>
        {!create && rows !== original && <button className="btn" onClick={() => setRows(original)}>Restaurar columnas</button>}
      </>)}
      {section && section !== "Columnas" && section !== "General" && operation && <>
        {create ? null : error ? <p role="alert">{error}</p> : !metadata ? <p role="status">Cargando…</p> : metadata.rows.length === 0
          ? <p>Sin resultados</p> : <div className="table-editor-grid">
            <table><thead><tr>{metadata.columns.map((column) => <th key={column.name} scope="col">{column.name}</th>)}</tr></thead>
              <tbody>{metadata.rows.map((row, rowIndex) => <tr key={rowIndex}>
                <td><button type="button" className="btn" aria-pressed={selected === rowIndex} onClick={() => {
                  setSelected(rowIndex);
                  selectFields(index, row);
                }}>{row[0]}</button></td>
                {row.slice(1).map((cell, columnIndex) => {
                  if (!toggle || columnIndex + 1 !== toggle.status || !row[0]) return <td key={columnIndex}>{cell ?? "—"}</td>;
                  const args = section === "Triggers" ? [row[0], row[1] ?? object.owner] : [row[0]];
                  const matches = (item: typeof draft[number]) => item.section === section &&
                    (item.index === toggle.enable || item.index === toggle.disable) &&
                    args.every((value, i) => item.fields[i] === value);
                  const pending = draft.find(matches);
                  const enabled = cell === "ENABLED";
                  return <td key={columnIndex}><input type="checkbox" aria-label={`Habilitar ${row[0]}`}
                    checked={pending ? pending.index === toggle.enable : enabled}
                    onChange={(event) => {
                      const checked = event.target.checked;
                      setDraft((previous) => {
                        const remaining = previous.filter((item) => !matches(item));
                        return checked === enabled ? remaining : [...remaining, {
                          section, index: checked ? toggle.enable : toggle.disable, fields: args,
                        }];
                      });
                    }} /></td>;
                })}
              </tr>)}</tbody>
            </table>
          </div>}
        <div className="table-editor-actions" aria-label={`Acciones de ${section}`}>
          {tableSections[section].actions.map((action, i) => <button type="button" className="btn" key={action.label}
            aria-pressed={index === i} onClick={() => selectFields(i, selected === null ? undefined : metadata?.rows[selected])}>{action.label}</button>)}
        </div>
        <form onSubmit={(event) => {
          event.preventDefault();
          if (statement) {
            setDraft((previous) => [...previous, { section, index, fields }]);
            setCopyStatus("Cambio agregado");
          }
        }}>
          {operation.fields.map((field, i) => {
            const label = typeof field === "string" ? field : field.label;
            const update = (value: string) => setFields((previous) => operation.fields.map((_, j) => j === i ? value : previous[j] ?? ""));
            return <label key={label}>{label}{typeof field !== "string" && field.kind === "sql"
              ? <textarea value={fields[i] ?? ""} onChange={(event) => update(event.target.value)} rows={2} />
              : <input value={fields[i] ?? ""} onChange={(event) => update(event.target.value)} />}</label>;
          })}
          <button className="btn" disabled={!statement}>Agregar al SQL</button>
          <span role="status">{copyStatus}</span>
        </form>
      </>}
      {viewingSql && !create && <section aria-label="DDL actual">
        <h3>DDL actual</h3>
        {!ddl ? <p role="status">Cargando DDL…</p> : "error" in ddl ? <p role="alert">{ddl.error}</p> : <>
          <button className="btn" onClick={() => onSql?.(ddl.text)} disabled={!onSql}>Abrir DDL</button>
          <pre>{ddl.text}</pre>
        </>}
      </section>}
      {viewingSql && !create && <h3>Cambios pendientes</h3>}
      {viewingSql && (invalid ? <p role="status">Revisá el nombre, las columnas y las propiedades de la tabla.</p> : !script ? <p>Sin cambios</p> : <>
        {onSql && <button type="button" className="btn" onClick={() => onSql(script)}>Abrir SQL</button>}
        <button type="button" className="btn" onClick={() => {
          void clipboard.writeText(script).then(
            () => setCopyStatus("SQL copiado"), () => setCopyStatus("Error al copiar"),
          );
        }}>Copiar SQL</button>
        <span role="status">{copyStatus}</span>
        <pre>{script}</pre>
        {draft.length > 0 && <ol>{queuedSql.map((sql, i) => <li key={i}>
          <code>{sql}</code>
          <button type="button" className="btn" onClick={() => setDraft((previous) => previous.filter((_, j) => i !== j))}>Quitar sentencia {i + 1}</button>
        </li>)}</ol>}
      </>)}
    </div>
  </section>;
}
