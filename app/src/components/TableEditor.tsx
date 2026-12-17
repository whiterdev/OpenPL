import { useEffect, useId, useRef, useState } from "react";
import { api, clipboard } from "../api";
import { identifier, objectName } from "../sqlName";
import { catalogColumn, columnDraftSql, invalidColumn, tableSections, tableStatement, type TableColumnDraft, type TableSection } from "../tableEditor";
import { describeError, type ObjectInfo } from "../types";
import { CheckFields, ColumnDefaultFields, ColumnTypeFields, IndexFields, IndexOptions, KeyFields, TriggerFields, tablePrivileges, type KeyDefinition } from "./TableDefinitionFields";
import { CatalogSelect, useTableCatalog } from "./TableCatalogSelect";
import { DefinitionCell, TableDialog } from "./TableCellDialog";
import "./ObjectInspector.css";

const tabs = ["Datos", ...Object.keys(tableSections) as TableSection[], "Ver SQL"] as const;
type Tab = typeof tabs[number];

const enabledControls = {
  Claves: { status: 3, enable: 1, disable: 2 },
  Restricciones: { status: 1, enable: 1, disable: 2 },
  Triggers: { status: 2, enable: 1, disable: 2 },
};
const newColumn = (id: number): TableColumnDraft => ({ id, name: "", type: "VARCHAR2(100)", nullable: true, expression: "", comment: "" });
const sectionHeaders = {
  Claves: ["Nombre", "Tipo", "Columnas", "Habilitada", "Tabla referenciada", "Columnas referenciadas", "Al borrar", "Validación", "Acciones"],
  Restricciones: ["Nombre", "Condición", "Habilitada", "Acciones"],
  Índices: ["Nombre", "Tipo", "Columnas", "Propiedades", "Esquema", "Acciones"],
  Triggers: ["Nombre", "Tipo", "Eventos", "Habilitado", "Acciones"],
};
const keyLabel = (type: string | null) => type === "P" ? "Primaria" : type === "R" ? "Foránea" : "Única";
const editConstraint = 7;

function checkState(row: (string | null)[], enabled: boolean) {
  const timing = row[3] === "DEFERRABLE" ? `DEFERRABLE INITIALLY ${row[4] === "DEFERRED" ? "DEFERRED" : "IMMEDIATE"}` : "";
  return [timing, enabled ? "ENABLE" : "DISABLE", row[5] === "VALIDATED" ? "VALIDATE" : "NOVALIDATE"].filter(Boolean).join(" ");
}

const indexOptions = [
  { column: 7, value: "INVISIBLE", on: 6, off: 5, label: "Invisible" },
  { column: 8, value: "YES", on: 7, off: 8, label: "Registro" },
] as const;

function groupDefinitions(section: TableSection | null, rows: (string | null)[][]) {
  if (section !== "Claves" && section !== "Índices") return rows;
  const groups = new Map<string, (string | null)[]>();
  const column = section === "Claves" ? 2 : 4;
  for (const row of rows) {
    const key = JSON.stringify([row[0], section === "Índices" ? row[1] : null]);
    const existing = groups.get(key);
    const value = [row[column], section === "Índices" && row[5] === "DESC" ? "DESC" : ""].filter(Boolean).join(" ");
    if (existing) {
      existing[column] = [existing[column], value].filter(Boolean).join(", ");
      if (section === "Claves") existing[7] = [existing[7], row[7]].filter(Boolean).join(", ");
    } else groups.set(key, row.map((cell, i) => i === column ? value : cell));
  }
  return Array.from(groups.values());
}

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
  const [temporary, setTemporary] = useState(false);
  const [preserve, setPreserve] = useState(false);
  const [compression, setCompression] = useState<string>();
  const [originalCompression, setOriginalCompression] = useState("");
  const [storage, setStorage] = useState<Record<string, string>>({});
  const [originalStorage, setOriginalStorage] = useState<Record<string, string>>({});
  const [original, setOriginal] = useState<TableColumnDraft[]>([]);
  const [rows, setRows] = useState<TableColumnDraft[] | null>(create ? [newColumn(0)] : null);
  const nextColumn = useRef(1);
  const [index, setIndex] = useState(0);
  const [formRevision, setFormRevision] = useState(0);
  const [grantees, setGrantees] = useState<string[]>([]);
  const [fields, setFields] = useState<string[]>([]);
  const [newFields, setNewFields] = useState<string[]>([]);
  const [newIndexType, setNewIndexType] = useState(0);
  const [editingKey, setEditingKey] = useState<{ name: string; initial: KeyDefinition }>();
  const [keyDraft, setKeyDraft] = useState("");
  const [metadata, setMetadata] = useState<Awaited<ReturnType<typeof api.tableMetadata>> | null>(null);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState<{ section: TableSection; index: number; fields: string[] }[]>([]);
  const [copyStatus, setCopyStatus] = useState("");
  const section = tab === "Datos" || tab === "Ver SQL" ? null : tab;
  const userCatalog = useTableCatalog(sessionId, "User", section === "Privilegios" || create && section === "General");
  const roleCatalog = useTableCatalog(sessionId, "Role", section === "Privilegios");
  const spaceCatalog = useTableCatalog(sessionId, "Tablespace", section === "General" || section === "Índices");
  const typeCatalog = useTableCatalog(sessionId, "Type", section === "Columnas");
  const tablespaces = spaceCatalog.objects.filter((entry) => entry.status === "Valid").map((entry) => entry.name);
  const namedTypes = [...new Set(typeCatalog.objects.map((entry) => objectName(entry.owner, entry.name)))];
  const operation = section ? tableSections[section].actions[index] : null;
  const toggle = section === "Claves" || section === "Restricciones" || section === "Triggers"
    ? enabledControls[section]
    : undefined;
  const target = create ? { ...object, owner, name } : object;
  const isTemporary = create ? temporary : metadata?.rows[0]?.[6] === "Y";
  const columns = (rows ?? []).map((row) => row.name).filter(Boolean);
  const privilegeRows = section === "Privilegios" ? metadata?.rows ?? [] : [];
  const definitionRows = groupDefinitions(section, metadata?.rows ?? []);
  const privilegeGrantees = [...new Set([...privilegeRows.map(([name]) => name ?? ""), ...grantees])].filter(Boolean);
  const availableGrantees = ["PUBLIC", ...userCatalog.objects.map((entry) => entry.name), ...roleCatalog.objects.map((entry) => entry.name)]
    .filter((entry) => !privilegeGrantees.includes(entry));
  const statement = section && target.name.trim() ? tableStatement(target, section, index, fields) : "";
  const storageChanges = ["PCTFREE", "INITRANS", "Tablespace"]
    .filter((key) => storage[key] && storage[key] !== originalStorage[key])
    .map((key) => [key, storage[key]]);
  const loggingChange = logging && logging !== originalLogging ? (logging === "YES" ? "LOGGING" : "NOLOGGING") : "";
  const compressionChange = compression && compression !== originalCompression ? compression : "";
  const properties = temporary
    ? [preserve ? "ON COMMIT PRESERVE ROWS" : "ON COMMIT DELETE ROWS"]
    : [...storageChanges.map(([key, value]) => `${key.toUpperCase()} ${key === "Tablespace" ? identifier(value) : value}`),
      loggingChange, compressionChange].filter(Boolean);
  const columnSql = rows ? columnDraftSql(target, rows, original, create, { temporary, properties }) : [];
  const invalidStorage = Object.entries(storage).some(([key, value]) => key !== "Tablespace" &&
    value !== "" && (!/^\d+$/.test(value) || (key === "PCTFREE" ? Number(value) > 99 : Number(value) < 1 || Number(value) > 255)));
  const invalid = invalidStorage && !temporary || !name.trim() || rows?.length === 0 || !!rows?.some((row) => invalidColumn(row) ||
    rows.some((other) => other.id !== row.id && other.name === row.name) ||
    original.some((before) => before.id !== row.id && before.name === row.name)) || create && !rows?.length;
  const queuedSql = draft.map((item) => tableStatement(target, item.section, item.index, item.fields));
  const script = invalid ? "" : [
    ...columnSql, ...queuedSql,
    comment !== undefined && comment !== originalComment ? tableStatement(target, "General", 1, [comment]) : "",
    !create && loggingChange ? tableStatement(target, "General", logging === "YES" ? 2 : 3, []) : "",
    !create && compressionChange ? tableStatement(target, "General", 4, [compressionChange]) : "",
    ...(!create ? storageChanges : []).map(([key, value]) =>
      tableStatement(target, "General", 4, [key === "Tablespace" ? `MOVE TABLESPACE ${identifier(value)}` : `${key} ${value}`])),
    !create && name !== object.name ? tableStatement(object, "General", 0, [name]) : "",
  ].filter(Boolean).join("\n\n");
  const dirty = draft.length > 0 || owner !== object.owner || name !== object.name || comment !== undefined && comment !== originalComment ||
    logging !== undefined && logging !== originalLogging || temporary || compression !== undefined && compression !== originalCompression || Object.keys(storage).length > 0 ||
    !!rows && !create && rows !== original || create && !!rows?.some((row) => row.name.trim());
  useEffect(() => { onDirty?.(dirty); }, [dirty, onDirty]);
  const needsColumns = section === "Columnas" || section === "Claves" || section === "Restricciones" || section === "Índices";
  useEffect(() => {
    if (create || !needsColumns || rows !== null) return;
    let current = true;
    void api.tableMetadata(sessionId, object.owner, object.name, "Columnas").then(
      (value) => {
        if (!current) return;
        const columns = value.rows.map(catalogColumn);
        nextColumn.current = columns.length;
        setOriginal(columns);
        setRows(columns);
      },
      (reason: unknown) => { if (current) setError(describeError(reason).message); },
    );
    return () => { current = false; };
  }, [create, object.owner, object.name, rows, needsColumns, sessionId]);
  useEffect(() => {
    if (!section || create || section === "Columnas") return;
    let current = true;
    void api.tableMetadata(sessionId, object.owner, object.name, section).then(
      (value) => {
        if (!current) return;
        setMetadata(value);
        if (section === "General") {
          setOriginalComment(value.rows[0]?.[1] ?? "");
          setOriginalLogging(value.rows[0]?.[3] ?? "");
          const [, , , , , , , , enabled, mode] = value.rows[0] ?? [];
          setOriginalCompression(enabled === "ENABLED" ? (mode && mode !== "BASIC" ? "OTHER" : "COMPRESS") : "NOCOMPRESS");
          setOriginalStorage({ Tablespace: value.rows[0]?.[2] ?? "", PCTFREE: value.rows[0]?.[4] ?? "", INITRANS: value.rows[0]?.[5] ?? "" });
        }
      },
      (reason: unknown) => { if (current) setError(describeError(reason).message); },
    );
    return () => { current = false; };
  }, [create, object.owner, object.name, section, sessionId]);

  function changeTab(next: Tab) {
    if (next === tab) return;
    setTab(next);
    setIndex(0);
    setFields([]);
    setNewFields([]);
    setNewIndexType(0);
    setEditingKey(undefined);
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

  function updateField(index: number, value: string) {
    if (!operation) return;
    setFields((previous) => operation.fields.map((_, field) => field === index ? value : previous[field] ?? ""));
  }

  function updateNewField(index: number, value: string) {
    setNewFields((previous) => {
      if ((previous[index] ?? "") === value) return previous;
      const next = [...previous];
      next[index] = value;
      return next;
    });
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
        {create ? <CatalogSelect label="Esquema" value={owner} options={userCatalog.objects.map((entry) => entry.name)}
          loading={userCatalog.loading} onChange={setOwner} placeholder="Esquema actual" />
          : <label>Esquema<input value={owner} readOnly /></label>}
        <label>Nombre de tabla<input value={name} onChange={(event) => setName(event.target.value)} /></label>
        <label>Comentario<textarea value={comment ?? originalComment} onChange={(event) => setComment(event.target.value)} disabled={!create && !metadata} /></label>
        <label><input type="checkbox" checked={isTemporary}
          disabled={!create} onChange={(event) => setTemporary(event.target.checked)} />Tabla temporal</label>
        {isTemporary && <label>
          <input type="checkbox" checked={create ? preserve : metadata?.rows[0]?.[7] === "SYS$SESSION"}
            disabled={!create} onChange={(event) => setPreserve(event.target.checked)} />Conservar filas al confirmar
        </label>}
        <label>Registro<select value={logging ?? originalLogging} onChange={(event) => setLogging(event.target.value)} disabled={isTemporary || !create && !metadata}>
          <option value="">Predeterminado</option><option value="YES">LOGGING</option><option value="NO">NOLOGGING</option>
        </select></label>
        <label>Compresión<select value={compression ?? originalCompression}
          onChange={(event) => setCompression(event.target.value)} disabled={isTemporary || !create && !metadata}>
          {create && <option value="">Predeterminada</option>}
          {originalCompression === "OTHER" && <option value="OTHER">{metadata?.rows[0]?.[9] ?? "Actual"}</option>}
          <option value="NOCOMPRESS">Sin compresión</option><option value="COMPRESS">Básica</option>
        </select></label>
        <CatalogSelect label="Tablespace" options={tablespaces} value={storage.Tablespace ?? originalStorage.Tablespace ?? ""}
          loading={spaceCatalog.loading} disabled={isTemporary || !create && !metadata} placeholder="Predeterminado"
          onChange={(value) => setStorage({ ...storage, Tablespace: value })} />
        {["PCTFREE", "INITRANS"].map((key) => <label key={key}>{key}<input value={storage[key] ?? originalStorage[key] ?? ""}
          inputMode="numeric" disabled={isTemporary || !create && !metadata}
          onChange={(event) => setStorage({ ...storage, [key]: event.target.value })} /></label>)}
        {(error || userCatalog.error || spaceCatalog.error) && <p role="alert">{error || userCatalog.error || spaceCatalog.error}</p>}
      </div>}
      {tab === "Columnas" && (error ? <p role="alert">{error}</p> : rows === null ? <p role="status">Cargando…</p> : <>
        <div className="table-editor-grid"><table>
          <thead><tr>{["Nombre", "Tipo", "Virtual", "Admite NULL", "Valor por defecto o expresión", "Identidad", "En NULL", "Invisible", "Comentario", "Acciones"].map((label) => <th key={label} scope="col">{label}</th>)}</tr></thead>
          <tbody>{rows.map((row, i) => {
            const existing = original.some((column) => column.id === row.id);
            return <tr key={row.id}>
            <td><input aria-label={`Nombre de columna ${i + 1}`} value={row.name} onChange={(event) => updateColumn(row.id, { name: event.target.value })} /></td>
            <td><ColumnTypeFields number={i + 1} value={row.type} namedTypes={namedTypes}
              disabled={existing && (row.virtual || row.identity)} onChange={(type) => updateColumn(row.id, { type })} /></td>
            <td><input type="checkbox" aria-label={`Virtual ${i + 1}`} checked={!!row.virtual} disabled={existing || row.identity} onChange={(event) => updateColumn(row.id, { virtual: event.target.checked, onNull: false, nullable: true })} /></td>
            <td><input type="checkbox" aria-label={`Admite NULL ${i + 1}`} checked={row.nullable && !row.identity && !row.onNull} disabled={row.identity || row.onNull || existing && row.virtual} onChange={(event) => updateColumn(row.id, { nullable: event.target.checked })} /></td>
            <td><ColumnDefaultFields number={i + 1} value={row.identity ? "" : row.expression} virtual={row.virtual} disabled={row.identity || existing && row.virtual}
              onChange={(expression) => updateColumn(row.id, { expression })} /></td>
            <td><input type="checkbox" aria-label={`Identidad ${i + 1}`} checked={!!row.identity} disabled={existing || row.virtual} onChange={(event) => updateColumn(row.id, { identity: event.target.checked, expression: "", type: event.target.checked ? "NUMBER" : row.type })} /></td>
            <td><input type="checkbox" aria-label={`En NULL ${i + 1}`} checked={!!row.onNull} disabled={existing || row.virtual} onChange={(event) => updateColumn(row.id, { onNull: event.target.checked })} /></td>
            <td><input type="checkbox" aria-label={`Invisible ${i + 1}`} checked={!!row.invisible} onChange={(event) => updateColumn(row.id, { invisible: event.target.checked })} /></td>
            <td><input aria-label={`Comentario ${i + 1}`} value={row.comment} onChange={(event) => updateColumn(row.id, { comment: event.target.value })} /></td>
            <td><button className="btn" aria-label={`Quitar columna ${i + 1}`} onClick={() => setRows(rows.filter((item) => item.id !== row.id))}>Quitar</button></td>
          </tr>;
          })}</tbody>
        </table></div>
        <button className="btn" onClick={() => setRows([...rows, newColumn(nextColumn.current++)])}>Agregar columna</button>
        {!create && rows !== original && <button className="btn" onClick={() => setRows(original)}>Restaurar columnas</button>}
        {typeCatalog.loading && <span role="status">Cargando tipos del catálogo…</span>}
        {typeCatalog.error && <p role="alert">{typeCatalog.error}</p>}
      </>)}
      {section === "Privilegios" && <>
        {error ? <p role="alert">{error}</p> : !create && !metadata ? <p role="status">Cargando…</p> : <>
          <div className="table-editor-grid">
            <table aria-label="Permisos de tabla">
              <thead><tr><th scope="col">Destinatario</th>{tablePrivileges.map((privilege) => <th scope="col" key={privilege}>{privilege}</th>)}</tr></thead>
              <tbody>{privilegeGrantees.map((grantee) => <tr key={grantee}>
                <th scope="row">{grantee}</th>
                {tablePrivileges.map((privilege) => {
                  const grants = privilegeRows.filter(([name, permission]) => name === grantee && permission === privilege);
                  const original = grants.some((row) => row[2] === "YES") ? "grantable" : grants.length ? "yes" : "none";
                  const matches = (item: typeof draft[number]) => item.section === "Privilegios" &&
                    item.fields[0] === grantee && item.fields[1] === privilege;
                  const pending = draft.find(matches);
                  const value = pending ? ["yes", "none", "grantable", "yes"][pending.index] : original;
                  const canDelegate = original === "grantable" || userCatalog.objects.some((entry) => entry.name === grantee);
                  return <td key={privilege}><select aria-label={`${privilege} para ${grantee}`} value={value}
                    onChange={(event) => {
                      const next = event.target.value;
                      setDraft((previous) => {
                        const remaining = previous.filter((item) => !matches(item));
                        return next === original ? remaining : [...remaining, {
                          section: "Privilegios", index: next === "none" ? 1 : next === "grantable" ? 2 : original === "grantable" ? 3 : 0,
                          fields: [grantee, privilege],
                        }];
                      });
                    }}>
                    <option value="none">—</option><option value="yes">Sí</option>
                    {canDelegate && <option value="grantable">Delegable</option>}
                  </select></td>;
                })}
              </tr>)}<tr aria-label="Nuevo destinatario">
                <td><CatalogSelect label="Destinatario" value="" options={availableGrantees}
                  onChange={(value) => { if (value) setGrantees((current) => [...current, value]); }}
                  loading={userCatalog.loading || roleCatalog.loading} /></td>
                <td colSpan={tablePrivileges.length} />
              </tr></tbody>
            </table>
          </div>
          {(userCatalog.error || roleCatalog.error) && <p role="alert">{userCatalog.error || roleCatalog.error}</p>}
        </>}
      </>}
      {section && section !== "Columnas" && section !== "General" && section !== "Privilegios" && operation && (
        error ? <p role="alert">{error}</p> : !create && !metadata ? <p role="status">Cargando…</p> :
        <div className="table-editor-grid">
          <table aria-label={section}>
            <thead><tr>{sectionHeaders[section].map((label) => <th key={label} scope="col">{label}</th>)}</tr></thead>
            <tbody>{definitionRows.map((row, rowIndex) => {
              const label = row[0] ?? "";
              const enabled = toggle && row[toggle.status] === "ENABLED";
              const args = section === "Triggers" ? [label, row[1] ?? object.owner] : [label];
              const matches = (item: typeof draft[number]) => item.section === section && toggle &&
                (item.index === toggle.enable || item.index === toggle.disable) &&
                args.every((value, i) => item.fields[i] === value);
              const pending = draft.find(matches);
              const replacement = draft.find((item) => item.section === section && item.index === editConstraint && item.fields[0] === label);
              const checked = pending ? pending.index === toggle?.enable : !!enabled;
              if (section === "Claves" && editingKey?.name === label) return <tr key={rowIndex} aria-label={`Editar clave ${label}`}>
                <th scope="row">{label}</th>
                <KeyFields columns={columns} owner={target.owner} table={target.name} sessionId={sessionId}
                  initial={editingKey.initial} value={keyDraft} onChange={setKeyDraft} />
                <td className="table-row-actions"><button type="button" className="btn" onClick={() => setEditingKey(undefined)}>Cancelar</button>
                  <button type="button" className="btn primary" disabled={!keyDraft} onClick={() => {
                    setDraft((previous) => [...previous.filter((item) => !matches(item)),
                      { section, index: editConstraint, fields: [label, keyDraft] }]);
                    setEditingKey(undefined);
                  }}>Preparar cambio</button></td>
              </tr>;
              const statusCell = toggle ? <input type="checkbox" aria-label={`Habilitar ${label}`}
                disabled={!!replacement} checked={checked}
                onChange={(event) => {
                  const checked = event.target.checked;
                  setDraft((previous) => {
                    const remaining = previous.filter((item) => !matches(item));
                    return checked === enabled ? remaining : [...remaining, {
                      section, index: checked ? toggle.enable : toggle.disable, fields: args,
                    }];
                  });
                }} /> : null;
              return <tr key={rowIndex}>
                <th scope="row">{label}</th>
                {section === "Claves" && <>
                  <td>{keyLabel(row[1])}</td><td>{row[2]}</td><td>{statusCell}</td>
                  <td>{row[6] ? row[4] ? objectName(row[4], row[6]) : row[6] : row[4]}</td><td>{row[7] ?? row[5]}</td>
                  <td>{row[8]}</td><td>{[row[9], row[10], row[11]].filter(Boolean).join(" · ")}</td>
                </>}
                {section === "Restricciones" && <><td><DefinitionCell label={`Condición de ${label}`}
                  key={`${label}-${replacement?.fields[1] ?? ""}`} value={replacement?.fields[1] ?? row[2] ?? ""} onChange={(value) => {
                    if (!value.trim()) return;
                    setDraft((previous) => {
                      const rest = previous.filter((item) => item !== replacement);
                      if (value.trim() === row[2]?.trim()) return rest;
                      return [...rest.filter((item) => !matches(item)),
                        { section, index: editConstraint, fields: [label, value, checkState(row, checked)] }];
                    });
                  }}>
                  {(control) => <label>Condición<textarea rows={5} value={control.value}
                    onChange={(event) => control.onChange(event.target.value)} /></label>}
                </DefinitionCell></td><td>{statusCell}</td></>}
                {section === "Índices" && <><td>{row[2]}</td><td>{row[4]}</td><td>
                  {row[3]}{row[9] && ` · ${row[9]}`}
                  {indexOptions.map((option) => {
                    const active = row[option.column] === option.value;
                    const belongs = (item: typeof draft[number]) => item.section === section && item.fields[0] === label &&
                      item.fields[1] === row[1] && (item.index === option.on || item.index === option.off);
                    const pendingOption = draft.find(belongs);
                    return <label className="table-index-option" key={option.label}>
                      <input type="checkbox" aria-label={`${option.label} para ${label}`} disabled={!row[option.column] || !row[1]}
                        checked={pendingOption ? pendingOption.index === option.on : active} onChange={(event) => {
                          const checked = event.target.checked;
                          setDraft((current) => {
                            const remaining = current.filter((item) => !belongs(item));
                            return checked === active ? remaining : [...remaining,
                              { section, index: checked ? option.on : option.off, fields: [label, row[1] ?? ""] }];
                          });
                        }} />{option.label}
                    </label>;
                  })}
                </td><td>{row[1]}</td></>}
                {section === "Triggers" && <><td>{row[3]}</td><td>{row[4]}</td><td>{statusCell}</td></>}
                <td className="table-row-actions">
                  {section === "Claves" && <button type="button" className="btn" aria-label={`Editar clave ${label}`}
                    disabled={!!replacement || !!editingKey || row[1] === "R" && !row[6] || rows === null}
                    onClick={() => {
                      const parts = metadata?.rows.filter(([name]) => name === label) ?? [];
                      setKeyDraft("");
                      setEditingKey({ name: label, initial: {
                        kind: row[1] === "R" ? "FOREIGN KEY" : row[1] === "P" ? "PRIMARY KEY" : "UNIQUE",
                        columns: parts.flatMap((part) => part[2] ? [part[2]] : []),
                        targetOwner: row[4] ?? target.owner, targetTable: row[6] ?? "",
                        reference: parts.flatMap((part) => part[7] ? [part[7]] : []),
                        onDelete: row[8] === "CASCADE" || row[8] === "SET NULL" ? ` ON DELETE ${row[8]}` : "",
                        deferred: row[9] === "DEFERRABLE" ? ` DEFERRABLE INITIALLY ${row[10] === "DEFERRED" ? "DEFERRED" : "IMMEDIATE"}` : "",
                        enabled: checked, validated: row[11] === "VALIDATED",
                      } });
                    }}>Editar</button>}
                  <select aria-label={`Acciones para ${label}`} value="" onChange={(event) => {
                    if (event.target.value) selectFields(Number(event.target.value), row);
                  }}>
                    <option value="">Acciones</option>
                    {tableSections[section].actions.map((action, i) =>
                      i >= (section === "Índices" ? 2 : 1) && i !== toggle?.enable && i !== toggle?.disable &&
                      !(section === "Índices" && i >= 5) &&
                      !((section === "Claves" || section === "Restricciones") && i === editConstraint) &&
                        <option key={i} value={i}>{action.label}</option>)}
                  </select>
                  {section === "Triggers" && onSql && <button type="button" className="btn" onClick={() => {
                    void api.objectDdl(sessionId, "Trigger", args[1], label)
                      .then(onSql, (reason: unknown) => setError(describeError(reason).message));
                  }}>Abrir código</button>}
                </td>
              </tr>;
            })}
            {draft.map((item, i) => item.section === section && <tr key={`draft-${i}`} className="table-draft-row">
              <td colSpan={sectionHeaders[section].length - 1}>
                {tableSections[section].actions[item.index].label}{item.fields[0] && section !== "Triggers" ? ` · ${item.fields[0]}` : ""}
                <small> · Pendiente</small>
              </td>
              <td><button type="button" className="btn" onClick={() => setDraft((previous) => previous.filter((_, j) => j !== i))}>Deshacer</button></td>
            </tr>)}
            <tr key={formRevision} aria-label={`Nueva fila de ${section}`}>
              <td>{section !== "Triggers" && <input aria-label="Nombre" placeholder="Nombre nuevo" value={newFields[0] ?? ""}
                onChange={(event) => updateNewField(0, event.target.value)} />}</td>
              {section === "Claves" && <KeyFields columns={columns} owner={target.owner} table={target.name} sessionId={sessionId}
                value={newFields[1] ?? ""} onChange={(value) => updateNewField(1, value)} />}
              {section === "Restricciones" && <><td><DefinitionCell label="Condición" value={newFields[1] ?? ""} onChange={(value) => updateNewField(1, value)}>
                {(control) => <CheckFields columns={columns} {...control} />}
              </DefinitionCell></td><td /></>}
              {section === "Índices" && <>
                <td><select aria-label="Tipo de índice" value={newIndexType} onChange={(event) => setNewIndexType(Number(event.target.value))}>
                  <option value={0}>Normal</option><option value={1}>Único</option>
                </select></td>
                <td><DefinitionCell label="Columnas del índice" value={newFields[1] ?? ""} onChange={(value) => updateNewField(1, value)}>
                  {(control) => <IndexFields columns={columns} {...control} />}
                </DefinitionCell></td>
                <td><DefinitionCell label="Propiedades del índice" value={newFields[2] ?? ""} onChange={(value) => updateNewField(2, value)}>
                  {(control) => <><IndexOptions tablespaces={tablespaces} loading={spaceCatalog.loading} {...control} />
                    {spaceCatalog.error && <span role="alert">{spaceCatalog.error}</span>}</>}
                </DefinitionCell></td><td>{target.owner}</td>
              </>}
              {section === "Triggers" && <td colSpan={3}><DefinitionCell label="Definir trigger" value={newFields[0] ?? ""}
                onChange={(value) => updateNewField(0, value)}>
                {(control) => <TriggerFields owner={target.owner} table={target.name} {...control} />}
              </DefinitionCell></td>}
              <td><button type="button" className="btn" disabled={!target.name.trim() || !tableStatement(target, section, newIndexType, newFields)}
                onClick={() => {
                  setDraft((previous) => [...previous, { section, index: newIndexType, fields: newFields }]);
                  setNewFields([]);
                  setNewIndexType(0);
                  setFormRevision((revision) => revision + 1);
                  setCopyStatus("Cambio agregado");
                }}>Agregar cambio</button></td>
            </tr></tbody>
          </table>
          <span role="status">{copyStatus}</span>
          {index > 0 && <TableDialog label={operation.label} onClose={() => setIndex(0)}>
            <form onSubmit={(event) => {
              event.preventDefault();
              if (!statement) return;
              setDraft((previous) => [...previous, { section, index, fields }]);
              setIndex(0);
              setCopyStatus("Cambio agregado");
            }}>
              {operation.fields.map((field, i) => {
                const label = typeof field === "string" ? field : field.label;
                return <label key={label}>{label}<input value={fields[i] ?? ""} readOnly={label !== "Nuevo nombre"}
                  onChange={(event) => updateField(i, event.target.value)} /></label>;
              })}
              <footer><button type="button" className="btn" onClick={() => setIndex(0)}>Cancelar</button>
                <button className="btn primary" disabled={!statement}>Preparar cambio</button></footer>
            </form>
          </TableDialog>}
        </div>
      )}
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
