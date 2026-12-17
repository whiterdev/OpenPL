import type { EditorView } from "@codemirror/view";
import { insertNewlineKeepIndent } from "@codemirror/commands";
import { syntaxTree } from "@codemirror/language";
import { format } from "sql-formatter";

export function formatCode(view: EditorView): boolean {
  const { state } = view;
  if (state.readOnly || state.selection.ranges.length !== 1) return false;
  const selection = state.selection.main;
  const from = selection.empty ? 0 : selection.from;
  const to = selection.empty ? state.doc.length : selection.to;
  const source = state.sliceDoc(from, to);
  if (!source.trim()) return true;
  try {
    const insert = format(source, { language: "plsql", tabWidth: 2 });
    if (insert !== source) {
      view.dispatch({ changes: { from, to, insert }, userEvent: "input.format" });
    }
  } catch {
    // Una sentencia incompleta puede no ser formateable.
    return false;
  }
  return true;
}

export function newlineWithBlockIndent(view: EditorView): boolean {
  const { state } = view;
  const { main, ranges } = state.selection;
  const line = state.doc.lineAt(main.head);
  const node = syntaxTree(state).resolveInner(main.head, -1);
  if (ranges.length !== 1 || !main.empty || main.head !== line.to ||
      /string|comment/i.test(node.name) ||
      !/(?:^\s*(?:begin|declare|else|exception)\s*$|\b(?:then|loop)\s*$)/i.test(line.text)) {
    return insertNewlineKeepIndent(view);
  }
  view.dispatch(state.update(state.replaceSelection(
    state.lineBreak + (line.text.match(/^\s*/)?.[0] ?? "") + "  ",
  ), { userEvent: "input", scrollIntoView: true }));
  return true;
}
