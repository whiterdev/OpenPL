import { createContext } from "react";

/** Zoom de los editores, la consola y la grilla, como el de Notepad. */
const ZOOM = { min: 0.5, max: 3, step: 0.1 };
const STORAGE_KEY = "openpl.zoom";

export const ZoomContext = createContext(1);

export function stepZoom(current: number, direction: 1 | -1): number {
  const next = Math.round((current + direction * ZOOM.step) * 10) / 10;
  return Math.min(ZOOM.max, Math.max(ZOOM.min, next));
}

export function zoomLabel(zoom: number): string {
  return `${Math.round(zoom * 100)} %`;
}

export function loadZoom(): number {
  try {
    const saved = Number(localStorage.getItem(STORAGE_KEY));
    return saved >= ZOOM.min && saved <= ZOOM.max ? saved : 1;
  } catch {
    return 1;
  }
}

export function saveZoom(zoom: number) {
  try {
    localStorage.setItem(STORAGE_KEY, String(zoom));
  } catch {
    // Sin almacenamiento el zoom dura hasta cerrar OpenPL.
  }
}
