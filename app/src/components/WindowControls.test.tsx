import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { WindowControls } from "./WindowControls";

const actions = vi.hoisted(() => ({
  minimize: vi.fn().mockResolvedValue(undefined),
  toggleMaximize: vi.fn().mockResolvedValue(undefined),
  close: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@tauri-apps/api/core", () => ({ isTauri: () => true }));
vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: () => actions }));

test("usa la ventana de Tauri y pide el cierre normal de OpenPL", () => {
  render(<WindowControls />);
  fireEvent.click(screen.getByRole("button", { name: "Minimizar" }));
  fireEvent.click(screen.getByRole("button", { name: "Maximizar o restaurar" }));
  fireEvent.click(screen.getByRole("button", { name: "Cerrar OpenPL" }));
  expect(actions.minimize).toHaveBeenCalledOnce();
  expect(actions.toggleMaximize).toHaveBeenCalledOnce();
  expect(actions.close).toHaveBeenCalledOnce();
});
