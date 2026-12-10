import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { api } from "../api";
import { TableEditor } from "./TableEditor";

const showModal = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "showModal");
afterEach(() => {
  vi.restoreAllMocks();
  if (showModal) Object.defineProperty(HTMLDialogElement.prototype, "showModal", showModal);
  else Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal");
});

test("abre Datos y prepara un cambio desde los metadatos de General", async () => {
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
    configurable: true,
    value(this: HTMLDialogElement) { this.open = true; },
  });
  const metadata = vi.spyOn(api, "tableMetadata").mockResolvedValue({
    columns: ["TABLE_NAME", "COMMENTS"].map((name) => ({ name, type_name: "VARCHAR2", numeric: false, lob: false })),
    rows: [["VENTAS", "Comentario anterior"]],
  });
  const onData = vi.fn();
  render(<TableEditor object={{ name: "VENTAS", owner: "HR", object_type: "Table", status: "Valid", last_ddl_time: "" }}
    sessionId="workspace" onData={onData} onClose={vi.fn()} />);

  fireEvent.click(screen.getByRole("button", { name: "Editar filas" }));
  expect(onData).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole("tab", { name: "General" }));
  fireEvent.click(await screen.findByRole("button", { name: "VENTAS" }));
  fireEvent.change(screen.getByLabelText("Acción"), { target: { value: "1" } });
  expect(screen.getByLabelText("Comentario")).toHaveValue("Comentario anterior");
  fireEvent.change(screen.getByLabelText("Comentario"), { target: { value: "Nuevo" } });
  fireEvent.click(screen.getByRole("button", { name: "Agregar al SQL" }));

  expect(screen.getByRole("tab", { name: "Ver SQL (1)" })).toHaveAttribute("aria-selected", "true");
  expect(screen.getByText("COMMENT ON TABLE HR.VENTAS IS 'Nuevo';")).toBeVisible();
  expect(metadata).toHaveBeenCalledExactlyOnceWith("workspace", "HR", "VENTAS", "General");
});
