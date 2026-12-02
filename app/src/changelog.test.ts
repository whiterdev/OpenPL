import { afterEach, describe, expect, it } from "vitest";
import { changelog, markSeen, releaseNotes, unseenRelease } from "./changelog";
import pkg from "../package.json";

describe("changelog", () => {
  it("tiene una entrada para la versión actual, la más nueva primero", () => {
    expect(changelog[0].version).toBe(pkg.version);
    const versions = changelog.map((entry) => entry.version);
    expect(new Set(versions).size).toBe(versions.length);
    for (const entry of changelog) {
      expect(entry.changes.length).toBeGreaterThan(0);
      expect(entry.tests.length).toBeGreaterThan(0);
    }
  });

  it("arma las notas del release con qué cambió y cómo probarlo", () => {
    const notes = releaseNotes({ version: "1.0.0-beta.99", date: "2026-12-02", changes: ["Uno", "Dos"], tests: ["Abrir", "Mirar"] });
    expect(notes).toBe("Qué cambió\n- Uno\n- Dos\n\nCómo probarlo\n1. Abrir\n2. Mirar");
  });
});

describe("unseenRelease", () => {
  afterEach(() => localStorage.clear());

  it("en la primera instalación no abre nada y recuerda la versión", () => {
    expect(unseenRelease(changelog[0].version)).toBeNull();
    expect(unseenRelease(changelog[0].version)).toBeNull();
  });

  it("después de actualizar abre las novedades una sola vez", () => {
    localStorage.setItem("openpl.seenVersion", changelog[1].version);
    expect(unseenRelease(changelog[0].version)?.version).toBe(changelog[0].version);
    markSeen(changelog[0].version);
    expect(unseenRelease(changelog[0].version)).toBeNull();
  });

  it("sin entrada para la versión no abre nada", () => {
    localStorage.setItem("openpl.seenVersion", "1.0.0-beta.1");
    expect(unseenRelease("9.9.9")).toBeNull();
  });
});
