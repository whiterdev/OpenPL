import { act, fireEvent, render, screen } from "@testing-library/react";
import { EditorView } from "@codemirror/view";
import { createRef } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { api } from "../api";
import type { ProgramActions } from "./ProgramWindow";

// Cada render de la grilla recibe filas y columnas: si cambian de identidad se recalculan anchos y filas.
const gridProps = vi.hoisted(() => [] as { rows: unknown; columns: unknown; status: unknown }[]);
vi.mock("./ResultGrid", async (original) => {
  const actual = await original<typeof import("./ResultGrid")>();
  return {
    ...actual,
    ResultGrid: (props: Parameters<typeof actual.ResultGrid>[0]) => {
      gridProps.push({ rows: props.rows, columns: props.columns, status: props.status });
      return <actual.ResultGrid {...props} />;
    },
  };
});

const { SqlWindow } = await import("./SqlWindow");

afterEach(() => {
  vi.restoreAllMocks();
  gridProps.length = 0;
});

test("el formulario recorre las filas del mismo resultado", async () => {
  vi.spyOn(api, "sqlExecute").mockResolvedValue({
    result: {
      kind: "Query", cursor: 1,
      columns: [{ name: "ID", type_name: "NUMBER", numeric: true, lob: false }],
      page: { rows: [["1"], ["2"]], more: false },
    },
    elapsed_ms: 1, output: [], transaction: false,
  });
  const ref = createRef<ProgramActions>();
  render(<SqlWindow ref={ref} sessionId="w1" initialSql="select id from t" onTransaction={vi.fn()} onDirty={vi.fn()} />);
  await act(async () => ref.current!.execute!());
  fireEvent.click(screen.getByRole("button", { name: /Formulario/ }));
  expect(screen.getByLabelText("ID")).toHaveValue("1");
  fireEvent.click(screen.getByRole("button", { name: "Siguiente" }));
  expect(screen.getByLabelText("ID")).toHaveValue("2");
  expect(screen.getByRole("button", { name: "Siguiente" })).toBeDisabled();
});

test("mover el cursor o seleccionar en el editor no recalcula la grilla de resultados", async () => {
  vi.spyOn(api, "sqlExecute").mockResolvedValue({
    result: {
      kind: "Query", cursor: 1,
      columns: [{ name: "ID", type_name: "NUMBER", numeric: true, lob: false }],
      page: { rows: [["1"], ["2"]], more: false },
    },
    elapsed_ms: 1, output: [], transaction: false,
  });
  const ref = createRef<ProgramActions>();
  render(<SqlWindow ref={ref} sessionId="w1" initialSql={"select id from t;\nselect id from u;"} onTransaction={vi.fn()} onDirty={vi.fn()} />);
  const editor = screen.getByRole("textbox", { name: "SQL" });
  const view = EditorView.findFromDOM(editor.closest<HTMLElement>(".cm-editor")!)!;
  act(() => view.dispatch({ selection: { anchor: 3 } }));
  await act(async () => ref.current!.executeStatement!());
  const before = gridProps.length;
  const last = gridProps[before - 1];

  // Dentro de la misma sentencia: no hace falta volver a pintar la ventana.
  act(() => view.dispatch({ selection: { anchor: 1, head: 10 } }));
  act(() => view.dispatch({ selection: { anchor: 0, head: view.state.doc.length } }));
  for (const props of gridProps.slice(before)) {
    expect(props.rows).toBe(last.rows);
    expect(props.columns).toBe(last.columns);
    expect(props.status).toBe(last.status);
  }
});
