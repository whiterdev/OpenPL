import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { api } from "../api";
import { TableEditor } from "./TableEditor";

afterEach(() => vi.restoreAllMocks());

const table = { name: "VENTAS", owner: "HR", object_type: "Table", status: "Valid", last_ddl_time: "" } as const;
const catalogObject = (object_type: "User" | "Role" | "Tablespace" | "Type" | "Table", name: string, owner = "") =>
  ({ ...table, object_type, name, owner });

beforeEach(() => {
  vi.spyOn(api, "listObjects").mockImplementation(async (_session, _scope, type) => {
    if (type === "Table") return [catalogObject(type, "CLIENTES", "HR"), catalogObject(type, "PRODUCTOS", "STOCK")];
    if (type === "User") return [catalogObject(type, "HR"), catalogObject(type, "STOCK")];
    if (type === "Role") return [catalogObject(type, "LECTORES")];
    if (type === "Tablespace") return [catalogObject(type, "DATOS_APP")];
    if (type === "Type") return [catalogObject(type, "DIRECCION_T", "HR")];
    return [];
  });
});

test("elige esquema, tablespace y tipo desde el catálogo", async () => {
  render(<TableEditor object={{ ...table, name: "" }} create sessionId="workspace" onData={vi.fn()} onClose={vi.fn()} />);
  await screen.findByRole("option", { name: "DATOS_APP" });
  fireEvent.change(screen.getByRole("combobox", { name: "Tablespace" }), { target: { value: "DATOS_APP" } });
  fireEvent.change(screen.getByRole("combobox", { name: "Esquema" }), { target: { value: "STOCK" } });
  fireEvent.change(screen.getByLabelText("Nombre de tabla"), { target: { value: "VENTAS" } });
  fireEvent.click(screen.getByRole("tab", { name: "Columnas" }));
  fireEvent.change(screen.getByLabelText("Nombre de columna 1"), { target: { value: "DIRECCION" } });
  const type = screen.getByRole("combobox", { name: "Tipo de columna 1" });
  fireEvent.focus(type);
  await screen.findByRole("option", { name: "HR.DIRECCION_T" });
  fireEvent.change(type, { target: { value: "HR.DIRECCION_T" } });
  fireEvent.click(screen.getByRole("tab", { name: "Ver SQL" }));
  const script = screen.getByText(/CREATE TABLE STOCK.VENTAS/);
  expect(script).toHaveTextContent("DIRECCION HR.DIRECCION_T");
  expect(script).toHaveTextContent("TABLESPACE DATOS_APP");
});

test("prepara clave e índice con controles de columnas", () => {
  render(<TableEditor object={{ ...table, name: "" }} create sessionId="workspace" onData={vi.fn()} onClose={vi.fn()} />);
  fireEvent.change(screen.getByLabelText("Nombre de tabla"), { target: { value: "VENTAS" } });
  fireEvent.click(screen.getByRole("tab", { name: "Columnas" }));
  fireEvent.change(screen.getByLabelText("Nombre de columna 1"), { target: { value: "ID" } });
  fireEvent.click(screen.getByRole("tab", { name: "Claves" }));
  fireEvent.change(screen.getByLabelText("Nombre"), { target: { value: "PK_VENTAS" } });
  fireEvent.click(screen.getByRole("checkbox", { name: "ID" }));
  fireEvent.click(screen.getByRole("button", { name: "Agregar cambio" }));
  fireEvent.click(screen.getByRole("tab", { name: "Índices" }));
  fireEvent.change(screen.getByLabelText("Nombre"), { target: { value: "IX_VENTAS" } });
  fireEvent.click(screen.getByRole("checkbox", { name: "ID" }));
  fireEvent.change(screen.getByLabelText("Orden de ID"), { target: { value: "DESC" } });
  fireEvent.click(screen.getByRole("button", { name: "Agregar cambio" }));
  fireEvent.click(screen.getByRole("tab", { name: "Ver SQL" }));
  const script = screen.getByText(/CREATE TABLE HR.VENTAS/);
  expect(script).toHaveTextContent("ADD CONSTRAINT PK_VENTAS PRIMARY KEY (ID)");
  expect(script).toHaveTextContent("CREATE INDEX HR.IX_VENTAS ON HR.VENTAS (ID DESC)");
});

test("prepara el tipo, el valor por defecto, una restricción y un permiso con el formulario", async () => {
  render(<TableEditor object={{ ...table, name: "" }} create sessionId="workspace" onData={vi.fn()} onClose={vi.fn()} />);
  fireEvent.change(screen.getByLabelText("Nombre de tabla"), { target: { value: "VENTAS" } });
  fireEvent.click(screen.getByRole("tab", { name: "Columnas" }));
  fireEvent.change(screen.getByLabelText("Nombre de columna 1"), { target: { value: "TOTAL" } });
  fireEvent.change(screen.getByLabelText("Tipo de columna 1"), { target: { value: "NUMBER" } });
  fireEvent.change(screen.getByLabelText("Precisión 1"), { target: { value: "10" } });
  fireEvent.change(screen.getByLabelText("Escala 1"), { target: { value: "2" } });
  fireEvent.change(screen.getByLabelText("Clase de valor por defecto 1"), { target: { value: "number" } });
  fireEvent.click(screen.getByRole("tab", { name: "Restricciones" }));
  fireEvent.change(screen.getByLabelText("Nombre"), { target: { value: "CK_TOTAL" } });
  fireEvent.change(screen.getByLabelText("Columna"), { target: { value: "TOTAL" } });
  fireEvent.change(screen.getByLabelText("Operador"), { target: { value: ">=" } });
  fireEvent.change(screen.getByLabelText("Tipo de valor"), { target: { value: "number" } });
  fireEvent.change(screen.getByLabelText("Valor"), { target: { value: "0" } });
  fireEvent.click(screen.getByRole("button", { name: "Agregar cambio" }));
  fireEvent.click(screen.getByRole("tab", { name: "Privilegios" }));
  await screen.findByRole("option", { name: "LECTORES" });
  fireEvent.change(screen.getByRole("combobox", { name: "Destinatario" }), { target: { value: "LECTORES" } });
  fireEvent.click(screen.getByRole("button", { name: "Agregar destinatario" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "SELECT para LECTORES" }));
  fireEvent.click(screen.getByRole("tab", { name: "Ver SQL" }));
  const script = screen.getByText(/CREATE TABLE HR.VENTAS/);
  expect(script).toHaveTextContent("TOTAL NUMBER(10,2) DEFAULT 0");
  expect(script).toHaveTextContent("CHECK (TOTAL >= 0)");
  expect(script).toHaveTextContent("GRANT SELECT ON HR.VENTAS TO LECTORES");
});

test("consulta columnas referenciadas y arma el trigger desde sus controles", async () => {
  const describe = vi.spyOn(api, "describeColumns").mockResolvedValue([
    { name: "ID", data_type: "NUMBER", nullable: false },
  ]);
  render(<TableEditor object={{ ...table, name: "" }} create sessionId="workspace" onData={vi.fn()} onClose={vi.fn()} />);
  fireEvent.change(screen.getByLabelText("Nombre de tabla"), { target: { value: "VENTAS" } });
  fireEvent.click(screen.getByRole("tab", { name: "Columnas" }));
  fireEvent.change(screen.getByLabelText("Nombre de columna 1"), { target: { value: "CLIENTE_ID" } });
  fireEvent.click(screen.getByRole("tab", { name: "Claves" }));
  fireEvent.change(screen.getByLabelText("Nombre"), { target: { value: "FK_CLIENTE" } });
  fireEvent.change(screen.getByLabelText("Tipo de clave"), { target: { value: "FOREIGN KEY" } });
  fireEvent.click(screen.getByRole("checkbox", { name: "CLIENTE_ID" }));
  await screen.findByRole("option", { name: "CLIENTES" });
  const tables = screen.getByRole("combobox", { name: "Tabla referenciada" });
  expect(tables).not.toHaveTextContent("PRODUCTOS");
  fireEvent.change(tables, { target: { value: "CLIENTES" } });
  fireEvent.click(await screen.findByRole("checkbox", { name: "ID" }));
  fireEvent.change(screen.getByLabelText("Al borrar"), { target: { value: " ON DELETE CASCADE" } });
  fireEvent.click(screen.getByRole("button", { name: "Agregar cambio" }));
  expect(describe).toHaveBeenCalledWith("workspace", "HR", "CLIENTES");

  fireEvent.click(screen.getByRole("tab", { name: "Triggers" }));
  fireEvent.change(screen.getByLabelText("Nombre del trigger"), { target: { value: "TRG_VENTAS" } });
  fireEvent.click(screen.getByRole("checkbox", { name: "INSERT" }));
  fireEvent.change(screen.getByLabelText("Cuerpo PL/SQL"), { target: { value: "NULL;" } });
  fireEvent.click(screen.getByRole("button", { name: "Agregar cambio" }));
  fireEvent.click(screen.getByRole("tab", { name: "Ver SQL" }));
  const script = screen.getByText(/CREATE TABLE HR.VENTAS/);
  expect(script).toHaveTextContent("FOREIGN KEY (CLIENTE_ID) REFERENCES HR.CLIENTES (ID) ON DELETE CASCADE");
  expect(script).toHaveTextContent("CREATE OR REPLACE TRIGGER HR.TRG_VENTAS BEFORE INSERT ON HR.VENTAS FOR EACH ROW BEGIN NULL; END;");
});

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
