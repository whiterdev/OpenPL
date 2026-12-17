import { useCallback, useEffect, useRef, useState } from "react";
import { Compartment, EditorState, Text } from "@codemirror/state";
import {
  Decoration, EditorView, ViewPlugin, drawSelection, highlightActiveLine, keymap, lineNumbers, rectangularSelection,
  type Command, type DecorationSet, type KeyBinding, type ViewUpdate,
} from "@codemirror/view";
import { foldGutter, HighlightStyle, indentUnit, syntaxHighlighting } from "@codemirror/language";
import { highlightSelectionMatches } from "@codemirror/search";
import {
  deleteCharBackward, deleteCharForward, deleteGroupBackward, deleteGroupForward, deleteLineBoundaryBackward,
  deleteLineBoundaryForward, deleteToLineEnd, history, indentLess, indentMore, insertNewlineAndIndent,
  insertNewlineKeepIndent, splitLine, standardKeymap, transposeChars,
} from "@codemirror/commands";
import { forEachDiagnostic, forceLinting, linter, setDiagnostics, type Diagnostic } from "@codemirror/lint";
import { autocompletion } from "@codemirror/autocomplete";
import { sql } from "@codemirror/lang-sql";
import { tags } from "@lezer/highlight";
import type { ProgramPart } from "../types";
import { editorReference, oracleDialect, type EditorReference } from "../editorReference";
import { symbolHover, type ContextFor } from "../symbolHover";
import { symbolLink } from "../symbolLink";
import { programFolding } from "../programFolding";
import { catalogCompletion, keywordCompletion, type CompletionCatalog } from "../programCompletion";
import { editorSearch } from "./EditorSearch";
import { editorMenuItems } from "../editorMenu";
import { ContextMenu, type ContextItem } from "./ContextMenu";
import { isPackageKind, packageSnippet, packageSnippetItems } from "../packageSnippets";
import { commands } from "../keymap";
import { formatCode, newlineWithBlockIndent } from "../plsqlFormat";
import { statementTables } from "../programCompletion";
import { scriptReplacement } from "../autoReplace";

export const programSyntax = HighlightStyle.define([
  { tag: tags.keyword, color: "var(--kw)" },
  // TRUE, FALSE, NULL y funciones propias de Oracle (NVL, TO_CHAR, SQLERRM) con el color de palabra clave.
  { tag: [tags.bool, tags.null, tags.standard(tags.name)], color: "var(--kw)" },
  { tag: tags.typeName, color: "var(--ty)" },
  { tag: tags.string, color: "var(--st)" },
  { tag: tags.number, color: "var(--nu)" },
  { tag: tags.comment, color: "var(--cm)" },
]);

const INDENT = "  ";

// Devuelven true siempre para que Tab no saque el foco del editor.
export const indentKeys: KeyBinding[] = [{
  key: commands.expandScript.keys!,
  run: (view) => {
    const { doc, selection } = view.state;
    const { main } = selection;
    if (selection.ranges.length === 1 && main.empty) {
      const line = doc.lineAt(main.head);
      const column = main.head - line.from;
      const replacement = scriptReplacement(line.text.slice(0, column), line.text.slice(column));
      if (replacement) {
        const from = main.head - replacement.length;
        view.dispatch({
          changes: { from, to: main.head, insert: replacement.script },
          selection: { anchor: from + replacement.script.length },
          scrollIntoView: true,
          userEvent: "input",
        });
        return true;
      }
    }
    const multiline = selection.ranges.some((r) => doc.lineAt(r.from).number !== doc.lineAt(r.to).number);
    if (multiline) indentMore(view);
    else view.dispatch(view.state.update(view.state.replaceSelection(INDENT), { scrollIntoView: true, userEvent: "input" }));
    return true;
  },
  shift: (view) => {
    indentLess(view);
    return true;
  },
}];

const editingCommands = new Set<Command>([
  insertNewlineAndIndent, deleteCharBackward, deleteCharForward, deleteGroupBackward, deleteGroupForward,
  deleteLineBoundaryBackward, deleteLineBoundaryForward, deleteToLineEnd, splitLine, transposeChars,
]);

// lang-sql calcula sangría 0 en PL/SQL (tras "x := 1;" o un IF al final), así que Enter copia la de la línea.
const enterKeepsIndent: KeyBinding[] = [{ key: "Enter", run: newlineWithBlockIndent, shift: insertNewlineKeepIndent }];

// Sin los comandos que editan, para que solo lectura no tome Enter, Backspace ni Supr.
const navigationKeymap = standardKeymap.filter((binding) => !binding.run || !editingCommands.has(binding.run));

export function positionAt(view: EditorView, row: number, column: number) {
  const line = view.state.doc.line(Math.max(1, Math.min(row, view.state.doc.lines)));
  return Math.min(line.to, line.from + Math.max(0, column - 1));
}

interface Props {
  part: ProgramPart;
  label: string;
  readOnly: boolean;
  onView: (view: EditorView | null) => void;
  /** Recibe el documento sin convertir; el texto se pide solo cuando hace falta. */
  onChange: (doc: Text) => void;
  activate: () => void;
  onObjectContext?: (reference: EditorReference, x: number, y: number, position: number) => void;
  /** Ítems de la ventana que se suman al menú contextual del editor. */
  menuExtra?: (ContextItem | "sep")[];
  /** Catálogo de la sesión del programa; se lee en cada consulta. */
  completion?: CompletionCatalog | null;
  onSelection?: (head: number) => void;
  /** Marcas con posiciones absolutas; reemplazan a los diagnósticos de la parte. */
  markers?: EditorMarker[];
  /** Contexto para la ficha de símbolos; sin él no hay ficha. */
  symbolContext?: ContextFor;
  /** Ctrl+clic sobre un nombre: ir a su definición. */
  onCtrlClick?: (position: number) => void;
}

function markerDiagnostics(markers: EditorMarker[], length: number): Diagnostic[] {
  return markers.map((m) => ({
    from: Math.min(m.from, length), to: Math.min(Math.max(m.to, m.from + 1), length),
    severity: "error", message: m.message,
  }));
}

// Como PL/SQL Developer: la línea de cada error de compilación queda resaltada.
const errorLine = Decoration.line({ class: "cm-error-line" });
function errorLines(view: EditorView): DecorationSet {
  const starts = new Set<number>();
  forEachDiagnostic(view.state, (diagnostic, from) => {
    if (diagnostic.severity === "error") starts.add(view.state.doc.lineAt(from).from);
  });
  return Decoration.set([...starts].sort((a, b) => a - b).map((at) => errorLine.range(at)));
}
const errorLineHighlight = ViewPlugin.fromClass(class {
  decorations: DecorationSet;
  constructor(view: EditorView) { this.decorations = errorLines(view); }
  update(update: ViewUpdate) { this.decorations = errorLines(update.view); }
}, { decorations: (plugin) => plugin.decorations });

// Compara con la fuente de Oracle sin convertir el documento; al coincidir guarda el doc para compartir su estructura.
function sameSource(doc: Text, source: string, cache: { source: string; doc: Text } | null) {
  const known = cache && cache.source === source ? cache : { source, doc: Text.of(source.split(/\r\n?|\n/)) };
  const same = doc.eq(known.doc);
  return { same, cache: same ? { source, doc } : known };
}

/** Ítems "Insertar" de un paquete sobre una línea vacía; reemplazan la línea en una sola transacción. */
function insertItems(view: EditorView, kind: string, lineNumber: number | null): ContextItem[] {
  if (lineNumber === null || lineNumber > view.state.doc.lines || view.state.readOnly || !isPackageKind(kind)) return [];
  const line = view.state.doc.line(lineNumber);
  if (line.text.trim()) return [];
  return packageSnippetItems.map(({ id, label }) => ({
    label: `Insertar ${label.toLowerCase()}`,
    run: () => {
      const snippet = packageSnippet(kind, id, line.text);
      view.dispatch({
        changes: { from: line.from, to: line.to, insert: snippet.text },
        selection: { anchor: line.from + snippet.name.from, head: line.from + snippet.name.to },
        scrollIntoView: true, userEvent: "input",
      });
      view.focus();
    },
  }));
}

function menuExtra(inserts: ContextItem[], extra: (ContextItem | "sep")[] = []): (ContextItem | "sep")[] {
  return inserts.length && extra.length ? [...inserts, "sep", ...extra] : [...inserts, ...extra];
}

export interface EditorMarker {
  from: number;
  to: number;
  message: string;
}

export function ProgramEditor(props: Props) {
  const host = useRef<HTMLDivElement>(null);
  const latest = useRef(props);
  const viewRef = useRef<EditorView | null>(null);
  const sourceDoc = useRef<{ source: string; doc: Text } | null>(null);
  const editing = useRef(new Compartment()).current;
  const [menu, setMenu] = useState<{ x: number; y: number; line: number | null } | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  latest.current = props;
  const { part, label, readOnly } = props;

  const editingExtensions = useCallback((locked: boolean, editorLabel: string) => [
    EditorState.readOnly.of(locked),
    EditorView.editable.of(!locked),
    EditorView.contentAttributes.of({
      role: "textbox", "aria-label": editorLabel, "aria-multiline": "true", "aria-readonly": String(locked),
      tabindex: "0",
    }),
    locked ? [] : autocompletion({
      override: [keywordCompletion, catalogCompletion(() => latest.current.completion ?? null)],
      icons: false,
      selectOnOpen: false,
    }),
    locked ? [] : keymap.of([{ key: commands.formatCode.keys!, run: formatCode }, ...indentKeys, ...enterKeepsIndent]),
    keymap.of(locked ? navigationKeymap : standardKeymap),
  ], []);

  useEffect(() => {
    let keyboardMenu = false;
    const view = new EditorView({
      parent: host.current!,
      doc: latest.current.part.source,
      extensions: [
        lineNumbers(), programFolding, foldGutter(), drawSelection(), rectangularSelection({ eventFilter: (event) => event.altKey && event.shiftKey }), history(),
        highlightActiveLine(), editorSearch(), highlightSelectionMatches(), sql({ dialect: oracleDialect }),
        syntaxHighlighting(programSyntax), indentUnit.of(INDENT),
        editing.of(editingExtensions(latest.current.readOnly, label)),
        // Los anuncios de búsqueda para lectores de pantalla siguen saliendo de @codemirror/search.
        EditorState.phrases.of({
          "current match": "Coincidencia actual",
          "on line": "en la línea", "replaced match on line $": "Coincidencia reemplazada en la línea $",
          "replaced $ matches": "$ coincidencias reemplazadas",
          "Go to line": "Ir a línea", go: "Ir", "Fold line": "Plegar línea", "Unfold line": "Desplegar línea",
          "Folded lines": "Líneas plegadas", "Unfolded lines": "Líneas desplegadas",
          to: "a", "folded code": "Código plegado", unfold: "Desplegar",
        }),
        EditorState.allowMultipleSelections.of(true),
        symbolHover(() => latest.current.symbolContext ?? null),
        symbolLink(() => latest.current.onCtrlClick),
        EditorView.domEventHandlers({
          focus: () => { latest.current.activate(); },
          keydown: (event) => {
            keyboardMenu = event.key === "ContextMenu" || (event.key === "F10" && event.shiftKey);
            return false;
          },
          mousedown: () => { keyboardMenu = false; return false; },
          contextmenu: (event, editor) => {
            if (!(event.target instanceof Node) || !editor.contentDOM.contains(event.target)) return false;
            // La tecla Menú y Shift+F10 llegan como contextmenu; Chromium a veces manda coordenadas 0.
            const keyboard = keyboardMenu || (event.clientX === 0 && event.clientY === 0);
            keyboardMenu = false;
            event.preventDefault();
            latest.current.activate();
            const open = latest.current.onObjectContext;
            const point = keyboard ? null : editor.posAndSideAtCoords({ x: event.clientX, y: event.clientY });
            const head = point ? point.pos : editor.state.selection.main.head;
            const line = keyboard || point ? editor.state.doc.lineAt(head).number : null;
            if (open && (point || keyboard)) {
              const position = Math.max(0, head + (point?.assoc === -1 ? -1 : 0));
              const direct = editorReference(editor.state, position);
              const aliases = direct && statementTables(editor.state.doc.toString(), position)
                .filter(({ alias }) => alias === (direct.owner ?? direct.name));
              const reference = aliases && aliases.length > 1 ? null : aliases?.[0]?.ref ?? direct;
              if (reference) {
                setMenu(null);
                const coords = keyboard ? editor.coordsAtPos(head) ?? editor.contentDOM.getBoundingClientRect() : null;
                open(reference, coords?.left ?? event.clientX, coords?.bottom ?? event.clientY, position);
                return true;
              }
            }
            if (keyboard) {
              const coords = editor.coordsAtPos(editor.state.selection.main.head) ?? editor.contentDOM.getBoundingClientRect();
              setMenu({ x: coords.left, y: coords.bottom, line });
            } else {
              setMenu({ x: event.clientX, y: event.clientY, line });
            }
            return true;
          },
        }),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) latest.current.onChange(update.state.doc);
          if (update.selectionSet || update.docChanged) latest.current.onSelection?.(update.state.selection.main.head);
        }),
        errorLineHighlight,
        linter((editor) => {
          const markers = latest.current.markers;
          if (markers) return markerDiagnostics(markers, editor.state.doc.length);
          const { part: current } = latest.current;
          if (!current.diagnostics.length) return [];
          const check = sameSource(editor.state.doc, current.source, sourceDoc.current);
          sourceDoc.current = check.cache;
          if (!check.same) return [];
          return current.diagnostics.filter((item) => item.line > 0).map((item) => {
            const from = positionAt(editor, item.line, item.column);
            return {
              from, to: Math.min(from + 1, editor.state.doc.length),
              severity: item.warning ? "warning" : "error", message: item.text,
            };
          });
        }, { delay: 0 }),
      ],
    });
    latest.current.onView(view);
    viewRef.current = view;
    return () => {
      viewRef.current = null;
      latest.current.onView(null);
      view.destroy();
    };
  }, [label, editing, editingExtensions]);

  // El texto nuevo lo aplica ProgramWindow con dispatch; aquí solo se recalculan los diagnósticos de la parte.
  useEffect(() => {
    const editor = viewRef.current;
    if (editor && !latest.current.markers) forceLinting(editor);
  }, [part]);

  useEffect(() => {
    const view = viewRef.current;
    if (view && view.state.readOnly !== readOnly) {
      view.dispatch({ effects: editing.reconfigure(editingExtensions(readOnly, label)) });
    }
  }, [readOnly, label, editing, editingExtensions]);

  useEffect(() => {
    const editor = viewRef.current;
    if (editor && props.markers) {
      editor.dispatch(setDiagnostics(editor.state, markerDiagnostics(props.markers, editor.state.doc.length)));
    }
  }, [props.markers]);

  const view = viewRef.current;
  return (
    <>
      <div className="program-editor" ref={host} />
      {menu && view && (
        <ContextMenu x={menu.x} y={menu.y} label="Editor" onClose={closeMenu}
          items={editorMenuItems(view, { readOnly, extra: menuExtra(insertItems(view, part.kind, menu.line), props.menuExtra) })} />
      )}
    </>
  );
}
