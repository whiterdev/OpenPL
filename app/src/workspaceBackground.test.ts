import { afterEach, expect, test } from "vitest";
import { emptyBackground, loadWorkspaceBackground, readWorkspaceImage, saveWorkspaceBackground } from "./workspaceBackground";

afterEach(() => saveWorkspaceBackground(emptyBackground));

test("conserva la imagen local y los ajustes hasta quitar el fondo", () => {
  const value = { image: "data:image/png;base64,AA==", blur: 8, opacity: 35 };
  saveWorkspaceBackground(value);
  expect(loadWorkspaceBackground()).toEqual(value);
  saveWorkspaceBackground(emptyBackground);
  expect(loadWorkspaceBackground()).toEqual(emptyBackground);
});

test("acepta imágenes raster y rechaza archivos SVG", async () => {
  await expect(readWorkspaceImage(new File(["test"], "fondo.png", { type: "image/png" })))
    .resolves.toMatch(/^data:image\/png;base64,/);
  await expect(readWorkspaceImage(new File(["<svg/>"], "fondo.svg", { type: "image/svg+xml" })))
    .rejects.toThrow("PNG");
});
