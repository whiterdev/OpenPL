import { useEffect, useState } from "react";
import { api } from "../api";
import { identifier, objectName } from "../sqlName";
import { describeError } from "../types";
import { CatalogSelect, useTableCatalog } from "./TableCatalogSelect";

export const tablePrivileges = ["SELECT", "INSERT", "UPDATE", "DELETE", "REFERENCES", "ALTER", "INDEX", "READ", "DEBUG"];
const events = ["INSERT", "UPDATE", "DELETE"];
const comparisons = ["=", "<>", ">", ">=", "<", "<=", "IS NULL", "IS NOT NULL"];
const columnList = (columns: string[]) => columns.map(identifier).join(", ");
const oracleTypes = [
  "VARCHAR2", "NVARCHAR2", "CHAR", "NCHAR", "NUMBER", "FLOAT", "BINARY_FLOAT", "BINARY_DOUBLE",
  "DATE", "TIMESTAMP", "TIMESTAMP WITH TIME ZONE", "TIMESTAMP WITH LOCAL TIME ZONE",
  "INTERVAL YEAR TO MONTH", "INTERVAL DAY TO SECOND", "RAW", "LONG", "LONG RAW",
  "BLOB", "CLOB", "NCLOB", "BFILE", "ROWID", "UROWID",
];
const lengths = new Map([["VARCHAR2", "100"], ["NVARCHAR2", "100"], ["CHAR", "1"], ["NCHAR", "1"], ["RAW", "16"]]);

export function ColumnTypeFields({ value, number, namedTypes, disabled, onChange }: {
  value: string;
  number: number;
  namedTypes: string[];
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  const parsed = /^([A-Z0-9 ]+?)(?:\((\*|\d+)(?:,\s*(-?\d+))?(?: (CHAR|BYTE))?\))?$/.exec(value);
  const kind = parsed?.[1];
  const known = kind && oracleTypes.includes(kind);
  const [showCatalog, setShowCatalog] = useState(false);
  const first = parsed?.[2] ?? "";
  const scale = parsed?.[3] ?? "";
  const units = parsed?.[4] ?? "";
  const length = known && lengths.has(kind);
  const selectableUnits = kind === "VARCHAR2" || kind === "CHAR";
  const numeric = kind === "NUMBER" || kind === "FLOAT";
  function parameters(a: string, b: string, u: string) {
    onChange(a || b ? `${kind}(${a || "*"}${b ? `,${b}` : ""}${u ? ` ${u}` : ""})` : kind ?? "");
  }
  return <div className="table-type-fields">
    <select aria-label={`Tipo de columna ${number}`} disabled={disabled}
      onFocus={() => setShowCatalog(true)} onBlur={() => setShowCatalog(false)}
      value={known ? kind : value} onChange={(event) => {
        const selected = event.target.value;
        const initial = lengths.get(selected);
        onChange(initial ? `${selected}(${initial})` : selected);
      }}>
      {oracleTypes.map((type) => <option key={type}>{type}</option>)}
      {!known && (!showCatalog || !namedTypes.includes(value)) && <option value={value}>{value}</option>}
      {showCatalog && namedTypes.length > 0 && <optgroup label="Tipos del catálogo">
        {namedTypes.map((type) => <option key={type}>{type}</option>)}
      </optgroup>}
    </select>
    {known && <>
      {(length || numeric) && <input type="number" min={1} value={first === "*" ? "" : first} disabled={disabled}
        aria-label={`${length ? "Longitud" : "Precisión"} ${number}`}
        onChange={(event) => parameters(event.target.value, scale, units)} />}
      {kind === "NUMBER" && <input type="number" value={scale} disabled={disabled} aria-label={`Escala ${number}`}
        onChange={(event) => parameters(first, event.target.value, "")} />}
      {selectableUnits && <select value={units} disabled={disabled} aria-label={`Unidad de longitud ${number}`}
        onChange={(event) => parameters(first, "", event.target.value)}>
        <option value="">Predeterminada</option><option value="BYTE">Bytes</option><option value="CHAR">Caracteres</option>
      </select>}
    </>}
  </div>;
}

const defaultFunctions = ["SYSDATE", "SYSTIMESTAMP", "CURRENT_DATE", "CURRENT_TIMESTAMP", "SYS_GUID()"];

export function ColumnDefaultFields({ value, number, virtual, disabled, onChange }: {
  value: string;
  number: number;
  virtual?: boolean;
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  const [mode, setMode] = useState<string>();
  const inferred = value === "" ? "none" : defaultFunctions.includes(value) ? "function"
    : /^'(?:[^']|'')*'$/.test(value) ? "text" : /^-?\d+(?:\.\d+)?$/.test(value) ? "number" : "expression";
  const selected = mode ?? inferred;
  if (virtual) return <input aria-label={`Expresión virtual ${number}`} value={value} disabled={disabled}
    onChange={(event) => onChange(event.target.value)} />;
  return <div className="table-type-fields">
    <select aria-label={`Clase de valor por defecto ${number}`} disabled={disabled} value={selected}
      onChange={(event) => {
        const kind = event.target.value;
        setMode(kind);
        onChange(kind === "function" ? defaultFunctions[0] : kind === "text" ? "''" : kind === "number" ? "0" : "");
      }}>
      <option value="none">Sin valor</option><option value="text">Texto</option><option value="number">Número</option>
      <option value="function">Función</option><option value="expression">Expresión avanzada</option>
    </select>
    {selected === "function" ? <select aria-label={`Función por defecto ${number}`} disabled={disabled}
      value={value} onChange={(event) => onChange(event.target.value)}>
      {defaultFunctions.map((item) => <option key={item}>{item}</option>)}
    </select> : selected !== "none" && <input aria-label={`Valor por defecto ${number}`} disabled={disabled}
      type={selected === "number" ? "number" : "text"} step={selected === "number" ? "any" : undefined}
      value={selected === "text" ? value.slice(1, -1).replace(/''/g, "'") : value}
      onChange={(event) => onChange(selected === "text" ? `'${event.target.value.replace(/'/g, "''")}'` : event.target.value)} />}
  </div>;
}

function ColumnChoices({ label, columns, selected, onChange }: {
  label: string;
  columns: string[];
  selected: string[];
  onChange: (selected: string[]) => void;
}) {
  return <fieldset className="table-definition-choices">
    <legend>{label}</legend>
    {columns.length === 0 && <span>Sin columnas disponibles</span>}
    {columns.map((column) => <label key={column}>
      <input type="checkbox" checked={selected.includes(column)} onChange={(event) =>
        onChange(event.target.checked ? [...selected, column] : selected.filter((item) => item !== column))} />
      {column}{selected.includes(column) && <small> · {selected.indexOf(column) + 1}</small>}
    </label>)}
  </fieldset>;
}

interface DefinitionProps {
  columns: string[];
  value: string;
  onChange: (value: string) => void;
}

function useDefinition(definition: string, { value, onChange }: Pick<DefinitionProps, "value" | "onChange">) {
  useEffect(() => {
    if (definition !== value) onChange(definition);
  }, [definition, value, onChange]);
}

export function KeyFields({ columns, owner, table, sessionId, ...output }: DefinitionProps & { owner: string; table: string; sessionId: string }) {
  const [kind, setKind] = useState("PRIMARY KEY");
  const [selected, setSelected] = useState<string[]>([]);
  const [targetOwner, setTargetOwner] = useState(owner);
  const [targetTable, setTargetTable] = useState("");
  const [lookup, setLookup] = useState<{ owner: string; table: string; columns: string[]; error?: string }>();
  const [reference, setReference] = useState<string[]>([]);
  const [onDelete, setOnDelete] = useState("");
  const [deferred, setDeferred] = useState("");
  const foreign = kind === "FOREIGN KEY";
  const catalog = useTableCatalog(sessionId, "Table", foreign);
  const owners = [...catalog.objects.map((entry) => entry.owner), owner].filter(Boolean);
  const tables = catalog.objects.filter((entry) => entry.owner === targetOwner).map((entry) => entry.name);
  if (targetOwner === owner && table) tables.push(table);
  const selfReference = targetOwner === owner && targetTable === table;
  const match = lookup?.owner === targetOwner && lookup?.table === targetTable ? lookup : undefined;
  const targetColumns = selfReference ? columns : match?.columns ?? [];
  const valid = selected.length > 0 && selected.every((column) => columns.includes(column)) &&
    (!foreign || (targetTable && reference.length === selected.length && reference.every((column) => targetColumns.includes(column))));
  const qualified = targetOwner.trim() ? objectName(targetOwner.trim(), targetTable.trim()) : identifier(targetTable.trim());
  const referenceSql = foreign ? ` REFERENCES ${qualified} (${columnList(reference)})${onDelete}` : "";
  useDefinition(valid ? `${kind} (${columnList(selected)})${referenceSql}${deferred}` : "", output);

  useEffect(() => {
    if (!foreign || !targetTable || selfReference) return;
    let current = true;
    void api.describeColumns(sessionId, targetOwner, targetTable).then(
      (result) => { if (current) setLookup({ owner: targetOwner, table: targetTable, columns: result.map((column) => column.name) }); },
      (error: unknown) => { if (current) setLookup({ owner: targetOwner, table: targetTable, columns: [], error: describeError(error).message }); },
    );
    return () => { current = false; };
  }, [foreign, selfReference, sessionId, targetOwner, targetTable]);

  return <>
    <label>Tipo de clave<select value={kind} onChange={(event) => setKind(event.target.value)}>
      <option value="PRIMARY KEY">Primaria</option><option value="UNIQUE">Única</option><option value="FOREIGN KEY">Foránea</option>
    </select></label>
    <ColumnChoices label="Columnas de la clave" columns={columns} selected={selected} onChange={setSelected} />
    {foreign && <>
      <CatalogSelect label="Esquema referenciado" value={targetOwner} options={owners} loading={catalog.loading} onChange={(value) => {
        setTargetOwner(value); setTargetTable(""); setReference([]); setLookup(undefined);
      }} />
      <CatalogSelect label="Tabla referenciada" value={targetTable} options={tables} loading={catalog.loading} disabled={!targetOwner}
        onChange={(value) => { setTargetTable(value); setReference([]); setLookup(undefined); }} />
      {catalog.error && <span role="alert">{catalog.error} <button type="button" className="btn" onClick={catalog.reload}>Reintentar</button></span>}
      {targetTable && !selfReference && !match && <span role="status">Cargando columnas…</span>}
      {match?.error && <span role="alert">{match.error}</span>}
      <ColumnChoices label="Columnas referenciadas" columns={targetColumns} selected={reference} onChange={setReference} />
      <label>Al borrar<select value={onDelete} onChange={(event) => setOnDelete(event.target.value)}>
        <option value="">Impedir</option><option value=" ON DELETE CASCADE">Borrar en cascada</option><option value=" ON DELETE SET NULL">Poner en NULL</option>
      </select></label>
    </>}
    <label>Validación<select value={deferred} onChange={(event) => setDeferred(event.target.value)}>
      <option value="">Inmediata</option>
      <option value=" DEFERRABLE INITIALLY IMMEDIATE">Aplazable, inicialmente inmediata</option>
      <option value=" DEFERRABLE INITIALLY DEFERRED">Aplazable, inicialmente diferida</option>
    </select></label>
  </>;
}

export function IndexFields({ columns, ...output }: DefinitionProps) {
  const [selected, setSelected] = useState<string[]>([]);
  const [desc, setDesc] = useState<Record<string, boolean>>({});
  const [functions, setFunctions] = useState<Record<string, string>>({});
  const [expression, setExpression] = useState("");
  const [advanced, setAdvanced] = useState(false);
  const entries = selected.map((column) => {
    const name = identifier(column);
    const functionName = functions[column];
    return (functionName ? `${functionName}(${name})` : name) + (desc[column] ? " DESC" : "");
  });
  const definition = selected.every((column) => columns.includes(column)) ? entries.join(", ") : "";
  useDefinition(advanced ? expression : definition, output);
  return <>
    <label><input type="checkbox" checked={advanced} onChange={(event) => setAdvanced(event.target.checked)} />Índice por expresión</label>
    {advanced ? <label>Expresión del índice<input value={expression} onChange={(event) => setExpression(event.target.value)} /></label> : <>
      <ColumnChoices label="Columnas del índice" columns={columns} selected={selected} onChange={setSelected} />
      {selected.map((column) => <div key={column} className="table-type-fields">
        <label>Función de {column}<select value={functions[column] ?? ""} onChange={(event) => setFunctions({ ...functions, [column]: event.target.value })}>
          <option value="">Ninguna</option>{["UPPER", "LOWER", "TRIM", "TRUNC", "ABS"].map((fn) => <option key={fn}>{fn}</option>)}
        </select></label>
        <label>Orden de {column}<select value={desc[column] ? "DESC" : "ASC"}
          onChange={(event) => setDesc({ ...desc, [column]: event.target.value === "DESC" })}>
          <option value="ASC">Ascendente</option><option value="DESC">Descendente</option>
        </select></label>
      </div>)}
    </>}
  </>;
}

export function IndexOptions({ tablespaces, loading, ...output }: Pick<DefinitionProps, "value" | "onChange"> & {
  tablespaces: string[];
  loading: boolean;
}) {
  const [tablespace, setTablespace] = useState("");
  const [logging, setLogging] = useState("");
  const [invisible, setInvisible] = useState(false);
  useDefinition([
    tablespace.trim() ? `TABLESPACE ${identifier(tablespace.trim())}` : "",
    logging,
    invisible ? "INVISIBLE" : "",
  ].filter(Boolean).join(" "), output);
  return <>
    <CatalogSelect label="Tablespace del índice" value={tablespace} options={tablespaces} loading={loading}
      onChange={setTablespace} placeholder="Predeterminado" />
    <label>Registro del índice<select value={logging} onChange={(event) => setLogging(event.target.value)}>
      <option value="">Predeterminado</option><option value="LOGGING">Activado</option><option value="NOLOGGING">Desactivado</option>
    </select></label>
    <label><input type="checkbox" checked={invisible} onChange={(event) => setInvisible(event.target.checked)} />Índice invisible</label>
  </>;
}

export function CheckFields({ columns, ...output }: DefinitionProps) {
  const [column, setColumn] = useState("");
  const [operator, setOperator] = useState("=");
  const [kind, setKind] = useState("text");
  const [operand, setOperand] = useState("");
  const [custom, setCustom] = useState(false);
  const [expression, setExpression] = useState("");
  const unary = operator.startsWith("IS ");
  const literal = kind === "number" ? (/^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(operand.trim()) ? operand.trim() : "")
    : `'${operand.replace(/'/g, "''")}'`;
  const condition = columns.includes(column) && (unary || literal) ? `${identifier(column)} ${operator}${unary ? "" : ` ${literal}`}` : "";
  useDefinition(custom ? expression : condition, output);
  return <>
    <label><input type="checkbox" checked={custom} onChange={(event) => setCustom(event.target.checked)} />Condición avanzada</label>
    {custom ? <label>Condición<textarea value={expression} onChange={(event) => setExpression(event.target.value)} /></label> : <>
      <label>Columna<select value={column} onChange={(event) => setColumn(event.target.value)}>
        <option value="">Seleccionar</option>{columns.map((item) => <option key={item}>{item}</option>)}
      </select></label>
      <label>Operador<select value={operator} onChange={(event) => setOperator(event.target.value)}>
        {comparisons.map((item) => <option key={item}>{item}</option>)}
      </select></label>
      {!unary && <>
        <label>Tipo de valor<select value={kind} onChange={(event) => setKind(event.target.value)}>
          <option value="text">Texto</option><option value="number">Número</option>
        </select></label>
        <label>Valor<input value={operand} inputMode={kind === "number" ? "decimal" : "text"} onChange={(event) => setOperand(event.target.value)} /></label>
      </>}
    </>}
  </>;
}

export function TriggerFields({ owner, table, value, onChange }: { owner: string; table: string; value: string; onChange: (value: string) => void }) {
  const [name, setName] = useState("");
  const [timing, setTiming] = useState("BEFORE");
  const [chosen, setChosen] = useState<string[]>([]);
  const [eachRow, setEachRow] = useState(true);
  const [body, setBody] = useState("");
  const target = owner ? objectName(owner, table) : identifier(table);
  const trigger = owner ? objectName(owner, name.trim()) : identifier(name.trim());
  const definition = name.trim() && table.trim() && chosen.length && body.trim()
    ? `CREATE OR REPLACE TRIGGER ${trigger}\n${timing} ${chosen.join(" OR ")} ON ${target}${eachRow ? "\nFOR EACH ROW" : ""}\nBEGIN\n${body.trim()}\nEND;`
    : "";
  useDefinition(definition, { value, onChange });
  return <>
    <label>Nombre del trigger<input value={name} onChange={(event) => setName(event.target.value)} /></label>
    <label>Momento<select value={timing} onChange={(event) => setTiming(event.target.value)}>
      <option value="BEFORE">Antes</option><option value="AFTER">Después</option>
    </select></label>
    <ColumnChoices label="Eventos" columns={events} selected={chosen} onChange={setChosen} />
    <label><input type="checkbox" checked={eachRow} onChange={(event) => setEachRow(event.target.checked)} />Por cada fila</label>
    <label>Cuerpo PL/SQL<textarea value={body} onChange={(event) => setBody(event.target.value)} rows={4} /></label>
  </>;
}
