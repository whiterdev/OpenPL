import { skipOpaque } from "./sqlScript";
import type { ObjectInfo } from "./types";

export type CompilationTarget = Pick<ObjectInfo, "owner" | "name">;

const identifier = '(?:"[^"\\r\\n]+"|[\\p{L}][\\p{L}\\p{N}_$#]*)';
const header = new RegExp(
  `^(\\s*CREATE\\s+OR\\s+REPLACE\\s+(?:(?:NON)?EDITIONABLE\\s+)?((?:PACKAGE|TYPE)(?:\\s+BODY)?|PROCEDURE|FUNCTION|TRIGGER)\\s+)(${identifier})(?:\\s*\\.\\s*(${identifier}))?(?=\\s|\\(|;|$)`,
  "iu",
);

const dictionaryName = (name: string) =>
  name.startsWith('"') ? name.slice(1, -1) : name.toUpperCase();
const quoted = (name: string) => `"${name.replace(/"/g, '""')}"`;

/** Califica el encabezado para que la ejecución manual apunte al objeto abierto. */
export function prepareProgramScript(
  source: string,
  kind: string,
  target: CompilationTarget,
): string {
  const { statement, qualified } = qualify(source, kind, target);
  return `SET DEFINE OFF\nSET SQLBLANKLINES ON\n${statement}\n/\nSHOW ERRORS ${kind} ${qualified}\n`;
}

/** Sentencia DDL Oracle: sin "/" ni comandos de SQL*Plus, conserva el ";" final del bloque. */
export function compileStatement(
  source: string,
  kind: string,
  target: CompilationTarget,
): string {
  return qualify(source, kind, target).statement;
}

function qualify(source: string, kind: string, target: CompilationTarget) {
  const text = source
    .replace(/\r\n?/g, "\n")
    .trimEnd()
    .replace(/\n[ \t]*\/$/, "");
  const slash = /^[ \t]*\/[ \t]*$/my;
  let headerText = text;
  const comments: { from: number; to: number }[] = [];
  for (let i = 0; i < text.length;) {
    slash.lastIndex = i;
    if (slash.test(text)) throw new Error("Hay m\u00e1s de un bloque en el borrador.");
    const end = skipOpaque(text, i);
    if (end > i && (text.startsWith("--", i) || text.startsWith("/*", i))) {
      comments.push({ from: i, to: end });
    }
    i = end > i ? end : i + 1;
  }
  if (comments.length) {
    const pieces: string[] = [];
    let from = 0;
    for (const comment of comments) {
      pieces.push(text.slice(from, comment.from), text.slice(comment.from, comment.to).replace(/[^\r\n]/g, " "));
      from = comment.to;
    }
    pieces.push(text.slice(from));
    headerText = pieces.join("");
  }
  const match = header.exec(headerText);
  if (!match) throw new Error("Encabezado CREATE OR REPLACE inválido.");

  const [, prefix, declaredKind, first, second] = match;
  const owner = second ? dictionaryName(first) : target.owner;
  const name = dictionaryName(second ?? first);
  const remainder = text.slice(match[0].length);
  if (
    declaredKind.toUpperCase().replace(/\s+/g, " ") !== kind ||
    owner !== target.owner ||
    name !== target.name ||
    /^[.@]/.test(remainder.trimStart())
  ) {
    throw new Error("El encabezado no coincide con el objeto abierto.");
  }

  const qualified = `${quoted(owner)}.${quoted(name)}`;
  return { statement: `${text.slice(0, prefix.length).trimStart()}${qualified}${remainder}`, qualified };
}
