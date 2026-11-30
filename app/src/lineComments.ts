export interface CommentChange {
  from: number;
  to?: number;
  insert: string;
}

const commentedLine = /^(\s*)-- ?/;

/**
 * Comenta con `-- ` cada línea no vacía que toca [from, to), después de su sangría; si todas ya
 * estaban comentadas, las descomenta. `commented` dice si el rango estaba comentado.
 */
export function toggleLineComments(text: string, from: number, to: number): { changes: CommentChange[]; commented: boolean } {
  const lines: { start: number; text: string }[] = [];
  let start = text.lastIndexOf("\n", Math.max(0, from - 1)) + 1;
  if (from === 0) start = 0;
  while (start <= to && start <= text.length) {
    const end = text.indexOf("\n", start);
    const lineEnd = end < 0 ? text.length : end;
    lines.push({ start, text: text.slice(start, lineEnd) });
    if (end < 0) break;
    start = end + 1;
    if (start >= to) break;
  }
  const filled = lines.filter((line) => line.text.trim());
  const commented = filled.length > 0 && filled.every((line) => commentedLine.test(line.text));
  const changes = filled.map((line): CommentChange => {
    const indent = /^\s*/.exec(line.text)![0].length;
    if (!commented) return { from: line.start + indent, insert: "-- " };
    const marker = commentedLine.exec(line.text)!;
    return { from: line.start + indent, to: line.start + marker[0].length, insert: "" };
  });
  return { changes, commented };
}
