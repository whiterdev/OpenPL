import { describe, expect, it } from "vitest";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { history, undo } from "@codemirror/commands";
import { formatCode, newlineWithBlockIndent } from "./plsqlFormat";

describe("formato PL/SQL", () => {
  it("preserva la cita alternativa y permite deshacer el formato de una vez", () => {
    const source = "begin x:=q'[a  b; -- texto]'; end;";
    const view = new EditorView({ state: EditorState.create({ doc: source, extensions: [history()] }) });
    try {
      expect(formatCode(view)).toBe(true);
      expect(view.state.doc.toString()).not.toBe(source);
      expect(view.state.doc.toString()).toContain("q'[a  b; -- texto]'");
      expect(undo(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(source);
    } finally {
      view.destroy();
    }
  });

  it("agrega sangria al abrir un bloque al pulsar Enter", () => {
    const view = new EditorView({ state: EditorState.create({ doc: "begin", selection: { anchor: 5 } }) });
    try {
      expect(newlineWithBlockIndent(view)).toBe(true);
      expect(view.state.doc.toString()).toBe("begin\n  ");
    } finally {
      view.destroy();
    }
  });
});
