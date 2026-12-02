// Nombres de Oracle como los escribe una persona: comillas solo cuando hacen falta.

// Palabras reservadas de SQL y PL/SQL en Oracle 12c.
const reserved = new Set(`ACCESS ADD ALL ALTER AND ANY AS ASC AT AUDIT BEGIN BETWEEN BY CASE CHAR CHECK
  CLUSTER CLUSTERS COLAUTH COLUMN COLUMNS COMMENT COMPRESS CONNECT CRASH CREATE CURRENT CURSOR DATE
  DECIMAL DECLARE DEFAULT DELETE DESC DISTINCT DROP ELSE END EXCEPTION EXCLUSIVE EXISTS FETCH FILE FLOAT
  FOR FROM FUNCTION GOTO GRANT GROUP HAVING IDENTIFIED IF IMMEDIATE IN INCREMENT INDEX INDEXES INITIAL
  INSERT INTEGER INTERSECT INTO IS LEVEL LIKE LOCK LONG MAXEXTENTS MINUS MODE MODIFY NOAUDIT NOCOMPRESS
  NOT NOWAIT NULL NUMBER OF OFFLINE ON ONLINE OPTION OR ORDER OVERLAPS PCTFREE PRIOR PRIVILEGES PROCEDURE
  PUBLIC RAW RENAME RESOURCE REVOKE ROW ROWID ROWNUM ROWS SELECT SESSION SET SHARE SIZE SMALLINT SQL START
  SUBTYPE SUCCESSFUL SYNC TABAUTH TABLE THEN TO TRIGGER TYPE UID UNION UNIQUE UPDATE USER VALIDATE VALUES
  VARCHAR VARCHAR2 VIEW VIEWS WHEN WHENEVER WHERE WITH`.split(/\s+/));

/** Nombre que Oracle acepta sin comillas y que significa lo mismo con ellas. */
export const ordinary = (name: string) => /^[A-Z][A-Z0-9_$#]*$/.test(name) && !reserved.has(name);

export const identifier = (name: string) => ordinary(name) ? name : `"${name.replace(/"/g, '""')}"`;

/** `TABLA` si es del usuario conectado; `ESQUEMA.TABLA` si es de otro esquema. */
export function objectName(owner: string, name: string, user?: string): string {
  return user && owner === user.toUpperCase() ? identifier(name) : `${identifier(owner)}.${identifier(name)}`;
}

const part = String.raw`(?:"[^"]+"|[A-Za-z][\w$#]*)`;
const header = new RegExp(
  String.raw`^(\s*CREATE\s+OR\s+REPLACE\s+(?:(?:NON)?EDITIONABLE\s+)?(?:PACKAGE\s+BODY|TYPE\s+BODY|PACKAGE|PROCEDURE|FUNCTION|TYPE|TRIGGER))\s+(${part}(?:\s*\.\s*${part})?)`,
  "i",
);
const unquote = (name: string) => {
  const inner = name.startsWith('"') ? name.slice(1, -1) : null;
  return inner !== null && ordinary(inner) ? inner : name;
};

/**
 * Encabezado como lo muestra PL/SQL Developer: sin comillas innecesarias en el nombre y con un
 * solo espacio antes. Solo toca la primera línea, así los errores siguen en su línea.
 */
export function cleanProgramHeader(source: string): string {
  return source.replace(header, (_, start: string, name: string) =>
    `${start} ${name.split(/\s*\.\s*/).map(unquote).join(".")}`);
}
