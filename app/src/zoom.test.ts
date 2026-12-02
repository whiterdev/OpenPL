import { afterEach, describe, expect, it, vi } from "vitest";
import { loadZoom, saveZoom, stepZoom, zoomLabel } from "./zoom";
import { zoomCommand } from "./keymap";

describe("stepZoom", () => {
  it("sube y baja de a 10 % entre 50 % y 300 %", () => {
    expect(stepZoom(1, 1)).toBe(1.1);
    expect(stepZoom(1.1, -1)).toBe(1);
    expect(stepZoom(0.5, -1)).toBe(0.5);
    expect(stepZoom(3, 1)).toBe(3);
  });

  it("no acumula error de coma flotante", () => {
    let zoom = 1;
    for (let i = 0; i < 7; i++) zoom = stepZoom(zoom, 1);
    expect(zoom).toBe(1.7);
  });
});

describe("zoomLabel", () => {
  it("muestra el porcentaje", () => {
    expect(zoomLabel(1.2)).toBe("120 %");
  });
});

describe("loadZoom y saveZoom", () => {
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("recuerda el zoom", () => {
    saveZoom(1.3);
    expect(loadZoom()).toBe(1.3);
  });

  it("vuelve a 100 % con un valor guardado inválido o sin almacenamiento", () => {
    localStorage.setItem("openpl.zoom", "9");
    expect(loadZoom()).toBe(1);
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("bloqueado"); });
    expect(loadZoom()).toBe(1);
  });
});

describe("zoomCommand", () => {
  const key = (key: string, extra: Partial<KeyboardEventInit> = {}) =>
    ({ key, ctrlKey: true, shiftKey: false, altKey: false, metaKey: false, ...extra });

  it("reconoce Ctrl + y Ctrl = con o sin Shift, Ctrl - y Ctrl 0", () => {
    expect(zoomCommand(key("+"))).toBe("zoomIn");
    expect(zoomCommand(key("+", { shiftKey: true }))).toBe("zoomIn");
    expect(zoomCommand(key("="))).toBe("zoomIn");
    expect(zoomCommand(key("-"))).toBe("zoomOut");
    expect(zoomCommand(key("0"))).toBe("zoomReset");
  });

  it("ignora otras combinaciones", () => {
    expect(zoomCommand(key("+", { ctrlKey: false }))).toBeNull();
    expect(zoomCommand(key("+", { altKey: true }))).toBeNull();
    expect(zoomCommand(key("a"))).toBeNull();
  });
});
