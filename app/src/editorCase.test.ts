import { describe, expect, it } from "vitest";
import { EditorSelection, EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { lowerCase, upperCase } from "./editorCase";

function editor(doc: string, selection: EditorSelection) {
  return new EditorView({ state: EditorState.create({ doc, selection, extensions: EditorState.allowMultipleSelections.of(true) }) });
}

describe("upperCase / lowerCase", () => {
  it("cambia el texto seleccionado y lo deja seleccionado", () => {
    const view = editor("select x from dual", EditorSelection.create([EditorSelection.range(0, 6)]));
    expect(upperCase(view)).toBe(true);
    expect(view.state.doc.toString()).toBe("SELECT x from dual");
    expect(view.state.selection.main.from).toBe(0);
    expect(view.state.selection.main.to).toBe(6);
  });

  it("sin selección cambia la palabra del cursor", () => {
    const view = editor("SELECT X FROM DUAL", EditorSelection.create([EditorSelection.cursor(10)]));
    lowerCase(view);
    expect(view.state.doc.toString()).toBe("SELECT X from DUAL");
    expect(view.state.selection.main.head).toBe(10);
  });

  it("cambia varias selecciones", () => {
    const view = editor("a b c", EditorSelection.create([EditorSelection.range(0, 1), EditorSelection.range(4, 5)]));
    upperCase(view);
    expect(view.state.doc.toString()).toBe("A b C");
  });

  it("sin selección ni palabra no hace nada", () => {
    const view = editor("a  b", EditorSelection.create([EditorSelection.cursor(2)]));
    expect(upperCase(view)).toBe(false);
    expect(view.state.doc.toString()).toBe("a  b");
  });
});
