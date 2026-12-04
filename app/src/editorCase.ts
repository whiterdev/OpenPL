import { EditorSelection } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";

/** Cambia mayúsculas de la selección; sin selección, de la palabra del cursor. Conserva la selección. */
function changeCase(transform: (value: string) => string) {
  return (view: EditorView): boolean => {
    const { state } = view;
    const targets = state.selection.ranges.map((range) =>
      range.empty ? state.wordAt(range.head) ?? range : range);
    if (targets.every((range) => range.empty)) return false;
    const changes = targets.map((range) => ({ from: range.from, to: range.to, insert: transform(state.sliceDoc(range.from, range.to)) }));
    // Si la longitud no cambia (lo normal), la selección queda igual; si no (ß → SS), se reubica sola.
    const sameLength = changes.every((change) => change.insert.length === change.to - change.from);
    view.dispatch(state.update({
      changes,
      selection: sameLength ? EditorSelection.create(state.selection.ranges, state.selection.mainIndex) : undefined,
      userEvent: "input",
    }));
    return true;
  };
}

export const upperCase = changeCase((value) => value.toUpperCase());
export const lowerCase = changeCase((value) => value.toLowerCase());
