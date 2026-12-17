import { identifier, objectName } from "./sqlName";

type Field = string | { label: string; kind?: "sql" | "text" | "public"; optional?: boolean };
type Action = {
  label: string;
  fields: Field[];
  statement: (table: string, owner: string, ...values: string[]) => string;
};
const action = (label: string, fields: Field[], statement: Action["statement"]): Action => ({ label, fields, statement });
const sql = (label: string): Field => ({ label, kind: "sql" });
const optionalSql = (label: string): Field => ({ label, kind: "sql", optional: true });
const comment = { label: "Comentario", kind: "text", optional: true } as const;
const grantee = { label: "Destinatario", kind: "public" } as const;
const constraintActions = [
  action("Habilitar", ["Nombre"], (table, _, name) => `ALTER TABLE ${table} ENABLE CONSTRAINT ${name}`),
  action("Deshabilitar", ["Nombre"], (table, _, name) => `ALTER TABLE ${table} DISABLE CONSTRAINT ${name}`),
  action("Renombrar", ["Nombre", "Nuevo nombre"], (table, _, name, next) => `ALTER TABLE ${table} RENAME CONSTRAINT ${name} TO ${next}`),
  action("Eliminar", ["Nombre"], (table, _, name) => `ALTER TABLE ${table} DROP CONSTRAINT ${name}`),
  action("Validar", ["Nombre"], (table, _, name) => `ALTER TABLE ${table} ENABLE VALIDATE CONSTRAINT ${name}`),
  action("Habilitar sin validar", ["Nombre"], (table, _, name) => `ALTER TABLE ${table} ENABLE NOVALIDATE CONSTRAINT ${name}`),
];
export const tableSections = {
  General: {
    actions: [
      action("Renombrar tabla", ["Nuevo nombre"], (table, _, name) => `ALTER TABLE ${table} RENAME TO ${name}`),
      action("Editar comentario", [comment], (table, _, value) => `COMMENT ON TABLE ${table} IS ${value}`),
      action("Activar logging", [], (table) => `ALTER TABLE ${table} LOGGING`),
      action("Desactivar logging", [], (table) => `ALTER TABLE ${table} NOLOGGING`),
      action("Cambiar propiedades", [sql("Cláusula ALTER TABLE")], (table, _, clause) => `ALTER TABLE ${table} ${clause}`),
    ],
  },
  Columnas: {
    actions: [
      action("Agregar", ["Nombre", sql("Definición SQL")], (table, _, name, definition) => `ALTER TABLE ${table} ADD (${name} ${definition})`),
      action("Renombrar", ["Nombre", "Nuevo nombre"], (table, _, name, next) => `ALTER TABLE ${table} RENAME COLUMN ${name} TO ${next}`),
      action("Cambiar tipo", ["Nombre", sql("Tipo de dato")], (table, _, name, type) => `ALTER TABLE ${table} MODIFY (${name} ${type})`),
      action("Cambiar valor por defecto", ["Nombre", sql("Valor por defecto")], (table, _, name, value) => `ALTER TABLE ${table} MODIFY (${name} DEFAULT ${value})`),
      action("Permitir NULL", ["Nombre"], (table, _, name) => `ALTER TABLE ${table} MODIFY (${name} NULL)`),
      action("Requerir valor", ["Nombre"], (table, _, name) => `ALTER TABLE ${table} MODIFY (${name} NOT NULL)`),
      action("Editar comentario", ["Nombre", comment], (table, _, name, value) => `COMMENT ON COLUMN ${table}.${name} IS ${value}`),
      action("Eliminar", ["Nombre"], (table, _, name) => `ALTER TABLE ${table} DROP COLUMN ${name}`),
    ],
  },
  Claves: {
    actions: [
      action("Agregar", ["Nombre", sql("Definición de clave SQL")], (table, _, name, definition) => `ALTER TABLE ${table} ADD CONSTRAINT ${name} ${definition}`),
      ...constraintActions,
      action("Editar clave", ["Nombre", sql("Definición de clave SQL")], (table, _, name, definition) =>
        `ALTER TABLE ${table} DROP CONSTRAINT ${name};\nALTER TABLE ${table} ADD CONSTRAINT ${name} ${definition}`),
    ],
  },
  Restricciones: {
    actions: [
      action("Agregar CHECK", ["Nombre", sql("Condición SQL")], (table, _, name, condition) => `ALTER TABLE ${table} ADD CONSTRAINT ${name} CHECK (${condition})`),
      ...constraintActions,
      action("Editar condición", ["Nombre", sql("Condición SQL"), optionalSql("Estado")], (table, _, name, condition, state) =>
        `ALTER TABLE ${table} DROP CONSTRAINT ${name};\nALTER TABLE ${table} ADD CONSTRAINT ${name} CHECK (${condition})${state ? ` ${state}` : ""}`),
    ],
  },
  Índices: {
    actions: [
      action("Agregar", ["Nombre", sql("Columnas"), optionalSql("Propiedades")], (table, owner, name, columns, options) =>
        `CREATE INDEX ${owner ? `${owner}.` : ""}${name} ON ${table} (${columns})${options ? ` ${options}` : ""}`),
      action("Agregar único", ["Nombre", sql("Columnas"), optionalSql("Propiedades")], (table, owner, name, columns, options) =>
        `CREATE UNIQUE INDEX ${owner ? `${owner}.` : ""}${name} ON ${table} (${columns})${options ? ` ${options}` : ""}`),
      action("Renombrar", ["Nombre", "Esquema", "Nuevo nombre"], (_, __, name, schema, next) => `ALTER INDEX ${schema}.${name} RENAME TO ${next}`),
      action("Reconstruir", ["Nombre", "Esquema"], (_, __, name, schema) => `ALTER INDEX ${schema}.${name} REBUILD`),
      action("Eliminar", ["Nombre", "Esquema"], (_, __, name, schema) => `DROP INDEX ${schema}.${name}`),
      action("Mostrar índice", ["Nombre", "Esquema"], (_, __, name, schema) => `ALTER INDEX ${schema}.${name} VISIBLE`),
      action("Ocultar índice", ["Nombre", "Esquema"], (_, __, name, schema) => `ALTER INDEX ${schema}.${name} INVISIBLE`),
      action("Activar registro", ["Nombre", "Esquema"], (_, __, name, schema) => `ALTER INDEX ${schema}.${name} LOGGING`),
      action("Desactivar registro", ["Nombre", "Esquema"], (_, __, name, schema) => `ALTER INDEX ${schema}.${name} NOLOGGING`),
    ],
  },
  Privilegios: {
    actions: [
      action("Otorgar", [grantee, sql("Privilegio SQL")], (table, _, name, privilege) => `GRANT ${privilege} ON ${table} TO ${name}`),
      action("Revocar", [grantee, sql("Privilegio SQL")], (table, _, name, privilege) => `REVOKE ${privilege} ON ${table} FROM ${name}`),
      action("Otorgar con delegación", [grantee, sql("Privilegio SQL")], (table, _, name, privilege) => `GRANT ${privilege} ON ${table} TO ${name} WITH GRANT OPTION`),
      action("Quitar delegación", [grantee, sql("Privilegio SQL")], (table, _, name, privilege) =>
        `REVOKE ${privilege} ON ${table} FROM ${name};\nGRANT ${privilege} ON ${table} TO ${name}`),
    ],
  },
  Triggers: {
    actions: [
      action("Crear o modificar", [sql("CREATE OR REPLACE TRIGGER")], (_, __, source) => `${source.trimEnd()}\n/`),
      action("Habilitar", ["Nombre", "Esquema"], (_, __, name, schema) => `ALTER TRIGGER ${schema}.${name} ENABLE`),
      action("Deshabilitar", ["Nombre", "Esquema"], (_, __, name, schema) => `ALTER TRIGGER ${schema}.${name} DISABLE`),
      action("Renombrar", ["Nombre", "Esquema", "Nuevo nombre"], (_, __, name, schema, next) => `ALTER TRIGGER ${schema}.${name} RENAME TO ${next}`),
      action("Eliminar", ["Nombre", "Esquema"], (_, __, name, schema) => `DROP TRIGGER ${schema}.${name}`),
    ],
  },
} satisfies Record<string, { actions: Action[] }>;

export type TableSection = keyof typeof tableSections;

export function tableStatement(table: { owner: string; name: string }, section: TableSection, index: number, values: string[]) {
  const operation = tableSections[section].actions[index];
  if (!operation) return "";
  const normalized: string[] = [];
  for (const [i, field] of operation.fields.entries()) {
    const options = typeof field === "string" ? undefined : field;
    const value = values[i] ?? "";
    if (!value.trim() && !options?.optional) return "";
    switch (options?.kind) {
      case "text": normalized.push(`'${value.replace(/'/g, "''")}'`); break;
      case "sql": normalized.push(value.trim()); break;
      case "public": normalized.push(value === "PUBLIC" ? value : identifier(value)); break;
      default: normalized.push(identifier(value)); break;
    }
  }
  const statement = operation.statement(table.owner ? objectName(table.owner, table.name) : identifier(table.name), table.owner ? identifier(table.owner) : "", ...normalized);
  return /[;/]$/.test(statement) ? statement : `${statement};`;
}

export interface TableColumnDraft {
  id: number;
  name: string;
  type: string;
  nullable: boolean;
  expression: string;
  comment: string;
  virtual?: boolean;
  invisible?: boolean;
  onNull?: boolean;
  identity?: boolean;
}

export function catalogColumn(row: (string | null)[], id: number): TableColumnDraft {
  const [name, type, length, precision, scale, nullable, expression, comment, virtual, invisible, onNull, identity, charUsed, dataLength, typeOwner] = row;
  const units = type === "VARCHAR2" || type === "CHAR"
    ? charUsed === "C" ? " CHAR" : charUsed === "B" ? " BYTE" : ""
    : "";
  const formattedType = typeOwner && type ? objectName(typeOwner, type)
    : type === "NUMBER" && (precision || scale && scale !== "0")
    ? `NUMBER(${precision ?? "*"}${scale && scale !== "0" ? `,${scale}` : ""})`
    : /^(N?VARCHAR2|N?CHAR)$/.test(type ?? "") && length ? `${type}(${length}${units})`
    : type === "RAW" && dataLength ? `RAW(${dataLength})` : type ?? "";
  return { id, name: name ?? "", type: formattedType, nullable: nullable === "Y", expression: expression?.trim() ?? "", comment: comment ?? "",
    virtual: virtual === "YES", invisible: invisible === "YES", onNull: onNull === "YES", identity: identity === "YES" };
}

export const invalidColumn = (row: TableColumnDraft) =>
  !row.name.trim() || !row.type.trim() || /^(?:N?VARCHAR2|RAW)(?:\(0(?: CHAR| BYTE)?\))?$/i.test(row.type.trim()) ||
  !!(row.virtual || row.onNull && !row.identity) && !row.expression.trim();

export function columnDraftSql(
  table: { owner: string; name: string },
  rows: TableColumnDraft[],
  original: TableColumnDraft[],
  create: boolean,
  options: { temporary?: boolean; properties?: string[] } = {},
) {
  const target = table.owner ? objectName(table.owner, table.name) : identifier(table.name);
  const alter = `ALTER TABLE ${target}`;
  const definition = (row: TableColumnDraft) => {
    const value = row.virtual ? `GENERATED ALWAYS AS (${row.expression}) VIRTUAL`
      : row.identity ? `GENERATED BY DEFAULT ${row.onNull ? "ON NULL " : ""}AS IDENTITY`
      : row.expression ? `DEFAULT ${row.onNull ? "ON NULL " : ""}${row.expression}` : "";
    return [identifier(row.name), row.type, row.invisible ? "INVISIBLE" : "", value,
      row.nullable || row.onNull || row.identity ? "" : "NOT NULL"].filter(Boolean).join(" ");
  };
  const comment = (row: TableColumnDraft) =>
    tableStatement(table, "Columnas", 6, [row.name, row.comment]);
  const names = new Set(rows.map((row) => row.name));
  if (!table.name.trim() || rows.some(invalidColumn) || names.size !== rows.length || create && !rows.length) return [];
  if (rows.some((row) => original.some((before) => before.id !== row.id && before.name === row.name))) return [];
  const start = options.temporary ? "CREATE GLOBAL TEMPORARY TABLE" : "CREATE TABLE";
  const properties = options.properties?.length ? `\n${options.properties.join("\n")}` : "";
  const statements = create ? [`${start} ${target} (\n  ${rows.map(definition).join(",\n  ")}\n)${properties};`] : [];
  for (const row of rows) {
    const before = original.find((column) => column.id === row.id);
    const name = identifier(row.name);
    if (!create && !before) statements.push(`${alter} ADD (${definition(row)});`);
    if (!create && before) {
      if (row.name !== before.name) statements.push(`${alter} RENAME COLUMN ${identifier(before.name)} TO ${name};`);
      const changes = [
        row.type !== before.type ? row.type : "",
        row.expression !== before.expression ? `DEFAULT ${row.onNull ? "ON NULL " : ""}${row.expression || "NULL"}` : "",
        row.nullable !== before.nullable ? (row.nullable ? "NULL" : "NOT NULL") : "",
      ].filter(Boolean);
      if (changes.length) statements.push(`${alter} MODIFY (${name} ${changes.join(" ")});`);
      if (row.invisible !== before.invisible) statements.push(`${alter} MODIFY (${name} ${row.invisible ? "INVISIBLE" : "VISIBLE"});`);
    }
    if (row.comment !== (before?.comment ?? "")) statements.push(comment(row));
  }
  for (const before of original) {
    if (!rows.some((row) => row.id === before.id)) statements.push(`${alter} DROP COLUMN ${identifier(before.name)};`);
  }
  return statements;
}
