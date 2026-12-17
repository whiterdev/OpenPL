import { beforeEach, describe, expect, test, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StartupCheck } from "./StartupCheck";
import { api } from "../api";

vi.mock("../api", () => ({ api: { jdbcInfo: vi.fn() } }));
const mockedApi = vi.mocked(api);

const ready = { driver_version: "19.25", runtime_ready: true, error: null };

describe("StartupCheck", () => {
  beforeEach(() => vi.resetAllMocks());

  test("runtime JDBC listo inicia la app", async () => {
    mockedApi.jdbcInfo.mockResolvedValue(ready);
    const onReady = vi.fn();
    render(<StartupCheck onReady={onReady} />);

    await vi.waitFor(() => expect(onReady).toHaveBeenCalledWith(ready));
    expect(screen.queryByLabelText(/carpeta/i)).toBeNull();
  });

  test("runtime ausente muestra el error JDBC sin selector de carpetas", async () => {
    mockedApi.jdbcInfo.mockResolvedValue({
      driver_version: "19.25",
      runtime_ready: false,
      error: "No se encontró el runtime Java de OpenPL.",
    });
    render(<StartupCheck onReady={vi.fn()} />);

    expect(await screen.findByText("Conector JDBC no disponible")).toBeInTheDocument();
    expect(screen.getByText("No se encontró el runtime Java de OpenPL.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
  });

  test("Reintentar vuelve a comprobar el runtime JDBC", async () => {
    const user = userEvent.setup();
    mockedApi.jdbcInfo
      .mockResolvedValueOnce({
        driver_version: "19.25",
        runtime_ready: false,
        error: "No se encontró el runtime Java de OpenPL.",
      })
      .mockResolvedValueOnce(ready);
    const onReady = vi.fn();
    render(<StartupCheck onReady={onReady} />);

    await screen.findByText("Conector JDBC no disponible");
    await user.click(screen.getByRole("button", { name: "Reintentar" }));

    await vi.waitFor(() => expect(onReady).toHaveBeenCalledWith(ready));
    expect(mockedApi.jdbcInfo).toHaveBeenCalledTimes(2);
  });

  test("un fallo IPC se muestra en el estado inicial", async () => {
    mockedApi.jdbcInfo.mockRejectedValue("fallo de IPC");
    render(<StartupCheck onReady={vi.fn()} />);

    expect(await screen.findByText("fallo de IPC")).toBeInTheDocument();
  });
});
