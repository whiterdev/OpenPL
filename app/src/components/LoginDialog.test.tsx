import { describe, expect, test, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LoginDialog } from "./LoginDialog";
import { api } from "../api";
import type { ConnectionProfile } from "../types";

vi.mock("../api", () => ({
  api: {
    listProfiles: vi.fn(),
    storedPassword: vi.fn(),
    connect: vi.fn(),
    disconnect: vi.fn(),
    saveProfile: vi.fn(),
    deleteProfile: vi.fn(),
  },
}));
const m = vi.mocked(api);

const perfil: ConnectionProfile = {
  id: "11111111-1111-1111-1111-111111111111",
  name: "HR en DEV",
  user: "HR",
  db: "db.example.com:1521/DEVPDB",
  role: "Normal",
  environment: "dev",
  save_password: true,
};

const ok = { session_id: "s1", server_version: "12.1.0", compat: { kind: "Supported" as const } };

async function llenar(user = "HR", pw = "clave", host = "db.example.com", servicio = "DEVPDB") {
  await userEvent.type(screen.getByLabelText("Usuario"), user);
  await userEvent.type(screen.getByLabelText("Contraseña"), pw);
  await userEvent.type(screen.getByLabelText("Host"), host);
  await userEvent.type(screen.getByLabelText("Servicio"), servicio);
}

describe("LoginDialog", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    m.listProfiles.mockResolvedValue([perfil]);
    m.storedPassword.mockResolvedValue("guardada");
  });

  test("login exitoso llama onConnected con label y environment del perfil", async () => {
    m.connect.mockResolvedValue(ok);
    const onConnected = vi.fn();
    render(<LoginDialog onConnected={onConnected} />);
    await userEvent.click(await screen.findByRole("button", { name: /HR en DEV/ }));
    await userEvent.click(screen.getByRole("button", { name: /Conectar/ }));
    await vi.waitFor(() =>
      expect(onConnected).toHaveBeenCalledWith({
        sessionId: "s1",
        profileId: perfil.id,
        label: "HR en DEV",
        environment: "dev",
        serverVersion: "12.1.0",
        compat: { kind: "Supported" },
        user: "HR",
      }),
    );
  });

  test("sin perfil el label es usuario en servicio", async () => {
    m.listProfiles.mockResolvedValue([]);
    m.connect.mockResolvedValue(ok);
    const onConnected = vi.fn();
    render(<LoginDialog onConnected={onConnected} />);
    await llenar("HR", "x", "srv", "ventas");
    await userEvent.click(screen.getByRole("button", { name: /Conectar/ }));
    await vi.waitFor(() => expect(onConnected.mock.calls[0][0].label).toBe("HR en VENTAS"));
  });

  test("clave errónea muestra ORA-01017 y conserva los campos", async () => {
    m.listProfiles.mockResolvedValue([]);
    m.connect.mockRejectedValue({
      Db: { code: "ORA-01017", kind: "InvalidCredentials", message: "Usuario o contraseña incorrectos." },
    });
    render(<LoginDialog onConnected={vi.fn()} />);
    await llenar();
    await userEvent.click(screen.getByRole("button", { name: /Conectar/ }));
    expect(await screen.findByText("ORA-01017")).toBeInTheDocument();
    expect(screen.getByText("Usuario o contraseña incorrectos.")).toBeInTheDocument();
    expect(screen.getByLabelText("Usuario")).toHaveValue("HR");
    expect(screen.getByLabelText("Contraseña")).toHaveValue("");
  });

  test("un error de conexión conserva la contraseña", async () => {
    m.connect.mockRejectedValue({ Db: { code: "ORA-12170", message: "Tiempo agotado" } });
    render(<LoginDialog onConnected={vi.fn()} />);
    await llenar();
    await userEvent.click(screen.getByRole("button", { name: "Conectar" }));
    expect(await screen.findByText("ORA-12170")).toBeVisible();
    expect(screen.getByLabelText("Contraseña")).toHaveValue("clave");
  });

  test("cancelar cierra la sesión si la conexión se completa después", async () => {
    let resolve!: (value: typeof ok) => void;
    m.connect.mockReturnValue(new Promise((done) => { resolve = done; }));
    m.disconnect.mockResolvedValue();
    const onConnected = vi.fn();
    const onCancel = vi.fn();
    render(<LoginDialog onConnected={onConnected} onCancel={onCancel} />);
    await llenar();
    await userEvent.click(screen.getByRole("button", { name: "Conectar" }));
    expect(screen.getByRole("button", { name: /Conectando/ })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(onCancel).toHaveBeenCalledOnce();
    resolve(ok);
    await vi.waitFor(() => expect(m.disconnect).toHaveBeenCalledWith("s1"));
    expect(onConnected).not.toHaveBeenCalled();
  });

  test("elegir perfil guardado completa campos y contraseña guardada", async () => {
    render(<LoginDialog onConnected={vi.fn()} />);
    await userEvent.click(await screen.findByRole("button", { name: /HR en DEV/ }));
    expect(screen.getByLabelText("Usuario")).toHaveValue("HR");
    expect(screen.getByLabelText("Host")).toHaveValue("db.example.com");
    expect(screen.getByLabelText("Puerto")).toHaveValue("1521");
    expect(screen.getByLabelText("Servicio")).toHaveValue("DEVPDB");
    await vi.waitFor(() => expect(screen.getByLabelText("Contraseña")).toHaveValue("guardada"));
  });

  test("compat Warn conecta igual y entrega la advertencia", async () => {
    m.listProfiles.mockResolvedValue([]);
    m.connect.mockResolvedValue({ ...ok, compat: { kind: "Warn", reason: "JDBC Thin 19.25 informa una advertencia" } });
    const onConnected = vi.fn();
    render(<LoginDialog onConnected={onConnected} />);
    await llenar();
    await userEvent.click(screen.getByRole("button", { name: /Conectar/ }));
    await vi.waitFor(() => expect(onConnected.mock.calls[0][0].compat.kind).toBe("Warn"));
  });

  test("guardar perfil con Guardar contraseña desmarcado no envía password", async () => {
    m.listProfiles.mockResolvedValue([]);
    m.saveProfile.mockResolvedValue(undefined);
    render(<LoginDialog onConnected={vi.fn()} />);
    await llenar();
    await userEvent.click(screen.getByLabelText("Guardar contraseña"));
    await userEvent.click(screen.getByRole("button", { name: "Guardar perfil" }));
    await vi.waitFor(() => expect(m.saveProfile).toHaveBeenCalled());
    const [p, pw] = m.saveProfile.mock.calls[0];
    expect(pw).toBeNull();
    expect(p.save_password).toBe(false);
  });

  test("si guardar el perfil falla, muestra el error", async () => {
    m.listProfiles.mockResolvedValue([]);
    m.saveProfile.mockRejectedValue({ Secret: "Secret Service no disponible" });
    render(<LoginDialog onConnected={vi.fn()} />);
    await llenar();
    await userEvent.click(screen.getByRole("button", { name: "Guardar perfil" }));
    expect(await screen.findByText("Secret Service no disponible")).toBeInTheDocument();
  });

  test("si no se pueden leer los perfiles, muestra el error", async () => {
    m.listProfiles.mockRejectedValue({ Json: "connections.json inválido" });
    render(<LoginDialog onConnected={vi.fn()} />);
    expect(await screen.findByText("connections.json inválido")).toBeInTheDocument();
  });

  test("cambiar de perfil antes de leer la contraseña no mezcla contraseñas", async () => {
    const otro: ConnectionProfile = { ...perfil, id: "22222222-2222-2222-2222-222222222222", name: "VENTAS en PROD", db: "PROD", environment: "prod", save_password: false };
    m.listProfiles.mockResolvedValue([perfil, otro]);
    let soltar: (v: string) => void = () => {};
    m.storedPassword.mockReturnValue(new Promise<string | null>((r) => (soltar = r)));
    render(<LoginDialog onConnected={vi.fn()} />);
    await userEvent.click(await screen.findByRole("button", { name: /HR en DEV/ }));
    await userEvent.click(screen.getByRole("button", { name: /VENTAS en PROD/ }));
    soltar("clave-de-dev");
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.getByLabelText("Contraseña")).toHaveValue("");
  });

  test("Enter en el formulario conecta", async () => {
    m.listProfiles.mockResolvedValue([]);
    m.connect.mockResolvedValue(ok);
    render(<LoginDialog onConnected={vi.fn()} />);
    await llenar();
    await userEvent.keyboard("{Enter}");
    await vi.waitFor(() =>
      expect(m.connect).toHaveBeenCalledWith({ user: "HR", password: "clave", db: "db.example.com:1521/DEVPDB", role: "Normal" }),
    );
  });

  test("el puerto viene en 1521 y se puede cambiar", async () => {
    m.listProfiles.mockResolvedValue([]);
    m.connect.mockResolvedValue(ok);
    render(<LoginDialog onConnected={vi.fn()} />);
    expect(screen.getByLabelText("Puerto")).toHaveValue("1521");
    await llenar();
    await userEvent.clear(screen.getByLabelText("Puerto"));
    await userEvent.type(screen.getByLabelText("Puerto"), "1522");
    await userEvent.click(screen.getByRole("button", { name: /Conectar/ }));
    await vi.waitFor(() => expect(m.connect.mock.calls[0][0].db).toBe("db.example.com:1522/DEVPDB"));
  });

  test("modo alias TNS conecta con el alias", async () => {
    m.listProfiles.mockResolvedValue([]);
    m.connect.mockResolvedValue(ok);
    render(<LoginDialog onConnected={vi.fn()} />);
    await userEvent.click(screen.getByRole("radio", { name: "Alias TNS" }));
    expect(screen.queryByLabelText("Host")).toBeNull();
    await userEvent.type(screen.getByLabelText("Usuario"), "HR");
    await userEvent.type(screen.getByLabelText("Contraseña"), "x");
    await userEvent.type(screen.getByLabelText("Alias"), "ORCL");
    await userEvent.click(screen.getByRole("button", { name: /Conectar/ }));
    await vi.waitFor(() => expect(m.connect.mock.calls[0][0].db).toBe("ORCL"));
  });

  test("un perfil con alias abre en modo alias", async () => {
    m.listProfiles.mockResolvedValue([{ ...perfil, db: "PRODALIAS" }]);
    render(<LoginDialog onConnected={vi.fn()} />);
    await userEvent.click(await screen.findByRole("button", { name: /HR en DEV/ }));
    expect(screen.getByRole("radio", { name: "Alias TNS" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByLabelText("Alias")).toHaveValue("PRODALIAS");
  });

  test("Tab cicla dentro del diálogo y Escape cierra devolviendo el foco", async () => {
    const opener = document.body.appendChild(document.createElement("button"));
    opener.textContent = "Abrir login";
    opener.focus();
    const onCancel = vi.fn();
    const { unmount } = render(<LoginDialog onConnected={vi.fn()} onCancel={onCancel} />);
    await screen.findByRole("button", { name: /HR en DEV/ });

    const search = screen.getByRole("textbox", { name: "Buscar perfil" });
    const connect = screen.getByRole("button", { name: "Conectar" });
    search.focus();
    await userEvent.tab({ shift: true });
    expect(connect).toHaveFocus();
    await userEvent.tab();
    expect(search).toHaveFocus();

    await userEvent.keyboard("{Escape}");
    expect(onCancel).toHaveBeenCalledOnce();
    unmount();
    expect(opener).toHaveFocus();
    opener.remove();
  });
});
