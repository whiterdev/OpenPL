import { identifier, objectName } from "./sqlName";

type Field = string | { label: string; kind?: "sql" | "text" | "public"; optional?: boolean };
type Action = {
  label: string;
  fields: Field[];
  statement: (table: string, owner: string, ...values: string[]) => string;
};
const action = (label: string, fields: Field[], statement: Action["statement"]): Action => ({ label, fields, statement });
const sql = (label: string): Field => ({ label, kind: "sql" });
const comment = { label: "Comentario", kind: "text", optional: true } as const;
const grantee = { label: "Destinatario", kind: "public" } as const;
const constraintActions = [
  action("Habilitar", ["Nombre"], (table, _, name) => `ALTER TABLE ${table} ENABLE CONSTRAINT ${name}`),
  action("Deshabilitar", ["Nombre"], (table, _, name) => `ALTER TABLE ${table} DISABLE CONSTRAINT ${name}`),
  action("Renombrar", ["Nombre", "Nuevo nombre"], (table, _, name, next) => `ALTER TABLE ${table} RENAME CONSTRAINT ${name} TO ${next}`),
  action("Eliminar", ["Nombre"], (table, _, name) => `ALTER TABLE ${table} DROP CONSTRAINT ${name}`),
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
    ],
  },
  Restricciones: {
    actions: [
      action("Agregar CHECK", ["Nombre", sql("Condición SQL")], (table, _, name, condition) => `ALTER TABLE ${table} ADD CONSTRAINT ${name} CHECK (${condition})`),
      ...constraintActions,
    ],
  },
  Índices: {
    actions: [
      action("Agregar", ["Nombre", sql("Columnas o expresiones SQL")], (table, owner, name, columns) => `CREATE INDEX ${owner}.${name} ON ${table} (${columns})`),
      action("Agregar único", ["Nombre", sql("Columnas o expresiones SQL")], (table, owner, name, columns) => `CREATE UNIQUE INDEX ${owner}.${name} ON ${table} (${columns})`),
      action("Renombrar", ["Nombre", "Esquema", "Nuevo nombre"], (_, __, name, schema, next) => `ALTER INDEX ${schema}.${name} RENAME TO ${next}`),
      action("Reconstruir", ["Nombre", "Esquema"], (_, __, name, schema) => `ALTER INDEX ${schema}.${name} REBUILD`),
      action("Eliminar", ["Nombre", "Esquema"], (_, __, name, schema) => `DROP INDEX ${schema}.${name}`),
    ],
  },
  Privilegios: {
    actions: [
      action("Otorgar", [grantee, sql("Privilegio SQL")], (table, _, name, privilege) => `GRANT ${privilege} ON ${table} TO ${name}`),
      action("Revocar", [grantee, sql("Privilegio SQL")], (table, _, name, privilege) => `REVOKE ${privilege} ON ${table} FROM ${name}`),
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
  const statement = operation.statement(objectName(table.owner, table.name), identifier(table.owner), ...normalized);
  return /[;/]$/.test(statement) ? statement : `${statement};`;
}
