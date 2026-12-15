export interface WorkspaceBackground {
  image: string;
  blur: number;
  opacity: number;
}

const key = "openpl.workspaceBackground";
export const emptyBackground: WorkspaceBackground = { image: "", blur: 0, opacity: 20 };
const raster = /^data:image\/(?:png|jpeg|webp|gif);base64,/;

export function loadWorkspaceBackground(): WorkspaceBackground {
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

export function saveWorkspaceBackground(value: WorkspaceBackground) {
  if (value.image) localStorage.setItem(key, JSON.stringify(value));
  else localStorage.removeItem(key);
}

export async function readWorkspaceImage(file: File) {
  if (!/^image\/(?:png|jpeg|webp|gif)$/.test(file.type) || file.size > 2 * 1024 * 1024) {
    throw new Error("Elegí una imagen PNG, JPG, WebP o GIF de hasta 2 MB.");
  }
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("No se pudo leer la imagen."));
    reader.readAsDataURL(file);
  });
}
