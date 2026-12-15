import { afterEach, expect, test } from "vitest";
import { emptyBackground, loadWorkspaceBackground, readWorkspaceImage } from "./workspaceBackground";

const legacyKey = "openpl.workspaceBackground";
afterEach(() => localStorage.removeItem(legacyKey));

test("conserva la imagen y los ajustes guardados por la Beta 27", async () => {
  const value = { image: "data:image/png;base64,AA==", blur: 8, opacity: 35 };
  localStorage.setItem(legacyKey, JSON.stringify(value));
  await expect(loadWorkspaceBackground()).resolves.toEqual(value);
  localStorage.removeItem(legacyKey);
  await expect(loadWorkspaceBackground()).resolves.toEqual(emptyBackground);
});

test("acepta imágenes raster y rechaza archivos SVG", async () => {
  await expect(readWorkspaceImage(new File(["test"], "fondo.png", { type: "image/png" })))
    .resolves.toMatch(/^data:image\/png;base64,/);
  await expect(readWorkspaceImage(new File(["<svg/>"], "fondo.svg", { type: "image/svg+xml" })))
    .rejects.toThrow("PNG");
});

test("acepta una imagen de más de 2 MB", async () => {
  const file = new File([new Uint8Array(3 * 1024 * 1024)], "fondo.png", { type: "image/png" });
  await expect(readWorkspaceImage(file)).resolves.toMatch(/^data:image\/png;base64,/);
});
