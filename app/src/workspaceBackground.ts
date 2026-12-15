export interface WorkspaceBackground {
  image: string;
  blur: number;
  opacity: number;
}

const key = "openpl.workspaceBackground";
export const emptyBackground: WorkspaceBackground = { image: "", blur: 0, opacity: 20 };
const raster = /^data:image\/(?:png|jpeg|webp|gif);base64,/;

export function loadLegacyBackground(): WorkspaceBackground {
  try {
    const value: Partial<WorkspaceBackground> = JSON.parse(localStorage.getItem(key) ?? "{}");
    return {
      image: typeof value.image === "string" && raster.test(value.image) ? value.image : "",
      blur: Number.isFinite(value.blur) ? Math.max(0, Math.min(24, value.blur!)) : 0,
      opacity: Number.isFinite(value.opacity) ? Math.max(0, Math.min(100, value.opacity!)) : 20,
    };
  } catch {
    return emptyBackground;
  }
}

async function openBackgroundDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("openpl-appearance", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("settings");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function loadWorkspaceBackground(): Promise<WorkspaceBackground> {
  try {
    const db = await openBackgroundDatabase();
    try {
      const saved = await new Promise<WorkspaceBackground | undefined>((resolve, reject) => {
        const request = db.transaction("settings").objectStore("settings").get(key);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      return saved ?? loadLegacyBackground();
    } finally {
      db.close();
    }
  } catch {
    return loadLegacyBackground();
  }
}

export async function saveWorkspaceBackground(value: WorkspaceBackground) {
  const db = await openBackgroundDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction("settings", "readwrite");
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error ?? new Error("No se pudo guardar el fondo."));
      transaction.objectStore("settings").put(value, key);
    });
  } finally {
    db.close();
  }
}

export async function readWorkspaceImage(file: File) {
  if (!/^image\/(?:png|jpeg|webp|gif)$/.test(file.type)) {
    throw new Error("Elegí una imagen PNG, JPG, WebP o GIF.");
  }
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("No se pudo leer la imagen."));
    reader.readAsDataURL(file);
  });
}
