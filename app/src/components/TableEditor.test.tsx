import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { api } from "../api";
import { TableEditor } from "./TableEditor";

afterEach(() => vi.restoreAllMocks());

const table = { name: "VENTAS", owner: "HR", object_type: "Table", status: "Valid", last_ddl_time: "" } as const;

test("muestra el DDL existente y ofrece ver datos en solo lectura", async () => {
  vi.spyOn(api, "tableMetadata").mockResolvedValue({ columns: [], rows: [] });
  vi.spyOn(api, "objectDdl").mockResolvedValue("CREATE TABLE HR.VENTAS (ID NUMBER);");
  const onData = vi.fn();
  render(<TableEditor object={table} sessionId="workspace" onData={onData} onClose={vi.fn()} />);
  fireEvent.click(screen.getByRole("tab", { name: "Ver SQL" }));
  expect(await screen.findByText("CREATE TABLE HR.VENTAS (ID NUMBER);")).toBeVisible();
  fireEvent.click(screen.getByRole("tab", { name: "Datos" }));
  fireEvent.click(screen.getByRole("button", { name: "Ver datos" }));
  expect(onData).toHaveBeenCalledWith(false);
});

test("edita el nombre y la nulabilidad en la fila existente", async () => {
  vi.spyOn(api, "tableMetadata").mockResolvedValue({
    columns: [],
    rows: [["TOTAL", "NUMBER", "0", "10", "2", "Y", null, null]],
  });
  render(<TableEditor object={table} sessionId="workspace" onData={vi.fn()} onClose={vi.fn()} />);
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("tab", { name: "Columnas" }));
  fireEvent.change(await screen.findByLabelText("Nombre de columna 1"), { target: { value: "IMPORTE" } });
  fireEvent.click(screen.getByLabelText("Admite NULL 1"));
  fireEvent.click(screen.getByRole("tab", { name: "Ver SQL" }));
  expect(screen.getByText(/RENAME COLUMN TOTAL TO IMPORTE/)).toHaveTextContent(/MODIFY \(IMPORTE NOT NULL\)/);
});

test("crea una tabla a partir de las columnas del formulario", () => {
  render(<TableEditor object={{ ...table, name: "" }} create sessionId="workspace" onData={vi.fn()} onClose={vi.fn()} />);
  fireEvent.change(screen.getByLabelText("Nombre de tabla"), { target: { value: "VENTAS" } });
  fireEvent.click(screen.getByRole("tab", { name: "Columnas" }));
  fireEvent.change(screen.getByLabelText("Nombre de columna 1"), { target: { value: "ID" } });
  fireEvent.click(screen.getByRole("tab", { name: "Ver SQL" }));
  expect(screen.getByText(/CREATE TABLE HR.VENTAS/)).toHaveTextContent(/ID VARCHAR2\(100\)/);
});
