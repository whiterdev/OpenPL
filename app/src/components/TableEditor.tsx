import { useEffect, useRef, useState } from "react";
import { api, clipboard } from "../api";
import { tableSections, tableStatement, type TableSection } from "../tableEditor";
import { describeError, type ObjectInfo } from "../types";
import "./ObjectInspector.css";

const tabs = ["Datos", ...Object.keys(tableSections) as TableSection[], "Ver SQL"] as const;
type Tab = typeof tabs[number];

export function TableEditor({ object, sessionId, onData, onClose }: {
  object: ObjectInfo;
  sessionId: string;
  onData: () => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState<Tab>("Datos");
  const [index, setIndex] = useState(0);
  const [fields, setFields] = useState<string[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [metadata, setMetadata] = useState<Awaited<ReturnType<typeof api.tableMetadata>> | null>(null);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState<string[]>([]);
  const [copyStatus, setCopyStatus] = useState("");
  const section = tab === "Datos" || tab === "Ver SQL" ? null : tab;
  const operation = section ? tableSections[section].actions[index] : null;
  const statement = section ? tableStatement(object, section, index, fields) : "";
  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => {
    if (!section) return;
    let current = true;
    void api.tableMetadata(sessionId, object.owner, object.name, section).then(
      (value) => { if (current) setMetadata(value); },
      (reason: unknown) => { if (current) setError(describeError(reason).message); },
    );
    return () => { current = false; };
  }, [object, section, sessionId]);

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

  return <dialog ref={dialog} className="object-inspector table-editor" aria-labelledby="table-editor-title" onCancel={onClose}>
    <header>
      <h2 id="table-editor-title">Editar tabla · {object.owner}.{object.name}</h2>
      <button type="button" className="btn" onClick={onClose}>Cerrar</button>
    </header>
    <div role="tablist" aria-label="Editor de tabla" className="table-editor-tabs" onKeyDown={(event) => {
      const current = tabs.indexOf(tab);
      const next = { ArrowLeft: (current + tabs.length - 1) % tabs.length, ArrowRight: (current + 1) % tabs.length, Home: 0, End: tabs.length - 1 }[event.key as string];
      if (next === undefined) return;
      event.preventDefault();
      changeTab(tabs[next]);
      event.currentTarget.querySelectorAll("button")[next]?.focus();
    }}>
      {tabs.map((name, i) => <button key={name} id={`table-editor-tab-${i}`} role="tab" type="button"
        aria-controls="table-editor-panel" aria-selected={tab === name} tabIndex={tab === name ? 0 : -1}
        className="btn" onClick={() => changeTab(name)}>{name}{name === "Ver SQL" && draft.length > 0 ? ` (${draft.length})` : ""}</button>)}
    </div>
    <div role="tabpanel" id="table-editor-panel" aria-labelledby={`table-editor-tab-${tabs.indexOf(tab)}`}>
      {tab === "Datos" && <button className="btn" onClick={onData}>Editar filas</button>}
      {section && operation && <>
        {error ? <p role="alert">{error}</p> : !metadata ? <p role="status">Cargando…</p> : metadata.rows.length === 0
          ? <p>Sin resultados</p> : <div className="table-editor-grid">
            <table><thead><tr>{metadata.columns.map((column) => <th key={column.name} scope="col">{column.name}</th>)}</tr></thead>
              <tbody>{metadata.rows.map((row, rowIndex) => <tr key={rowIndex}>
                <td><button type="button" className="btn" aria-pressed={selected === rowIndex} onClick={() => {
                  setSelected(rowIndex);
                  selectFields(index, row);
                }}>{row[0]}</button></td>
                {row.slice(1).map((cell, columnIndex) => <td key={columnIndex}>{cell ?? "—"}</td>)}
              </tr>)}</tbody>
            </table>
          </div>}
        <form onSubmit={(event) => {
          event.preventDefault();
          if (statement) {
            setDraft((previous) => [...previous, statement]);
            changeTab("Ver SQL");
            dialog.current?.querySelector<HTMLButtonElement>(`#table-editor-tab-${tabs.indexOf("Ver SQL")}`)?.focus();
          }
        }}>
          <label>Acción<select value={index} onChange={(event) => selectFields(Number(event.target.value), selected === null ? undefined : metadata?.rows[selected])}>
            {tableSections[section].actions.map((action, i) => <option key={action.label} value={i}>{action.label}</option>)}
          </select></label>
          {operation.fields.map((field, i) => {
            const label = typeof field === "string" ? field : field.label;
            const update = (value: string) => setFields((previous) => operation.fields.map((_, j) => j === i ? value : previous[j] ?? ""));
            return <label key={label}>{label}{typeof field !== "string" && field.kind === "sql"
              ? <textarea value={fields[i] ?? ""} onChange={(event) => update(event.target.value)} rows={2} />
              : <input value={fields[i] ?? ""} onChange={(event) => update(event.target.value)} />}</label>;
          })}
          <button className="btn" disabled={!statement}>Agregar al SQL</button>
        </form>
      </>}
      {tab === "Ver SQL" && (draft.length === 0 ? <p>Sin cambios</p> : <>
        <button type="button" className="btn" onClick={() => {
          void clipboard.writeText(draft.join("\n\n")).then(
            () => setCopyStatus("SQL copiado"), () => setCopyStatus("Error al copiar"),
          );
        }}>Copiar SQL</button>
        <span role="status">{copyStatus}</span>
        <ol>{draft.map((sql, i) => <li key={i}>
          <pre>{sql}</pre>
          <button type="button" className="btn" onClick={() => setDraft((previous) => previous.filter((_, j) => i !== j))}>Quitar sentencia {i + 1}</button>
        </li>)}</ol>
      </>)}
    </div>
  </dialog>;
}
