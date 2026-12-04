import type { SourceImage } from "@/types/enhancement";

/**
 * Decodes an image File into an HTMLCanvasElement at its full original resolution
 * and extracts its ImageData without mutating or persisting anything outside memory.
 */
export async function decodeImageFile(file: File): Promise<SourceImage> {
  const objectUrl = URL.createObjectURL(file);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () =>
        reject(new Error(`Failed to decode image "${file.name}". The file may be corrupted.`));
      element.src = objectUrl;
    });

    const width = img.naturalWidth;
    const height = img.naturalHeight;
    if (width === 0 || height === 0) {
      throw new Error("Decoded image has zero dimensions.");
    }

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Could not acquire 2D canvas context.");
    }

    ctx.drawImage(img, 0, 0, width, height);
    const imageData = ctx.getImageData(0, 0, width, height);

    return {
      fileName: file.name,
      mimeType: file.type || "image/jpeg",
      fileSize: file.size,
      width,
      height,
      imageData,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Renders an ImageData buffer onto a target canvas at full native resolution.
 */
export function drawImageDataToCanvas(
  canvas: HTMLCanvasElement | null,
  imageData: ImageData | null
): void {
  if (!canvas || !imageData) return;
  canvas.width = imageData.width;
  canvas.height = imageData.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.putImageData(imageData, 0, 0);
}

/**
 * Exports full-resolution ImageData to a downloadable file via canvas.toBlob.
 */
export async function downloadImageData(
  imageData: ImageData,
  originalFileName: string,
  format: "image/png" | "image/jpeg"
): Promise<void> {
  const canvas = document.createElement("canvas");
  canvas.width = imageData.width;
  canvas.height = imageData.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Could not acquire 2D canvas context for export.");
  }
  ctx.putImageData(imageData, 0, 0);

  const quality = format === "image/jpeg" ? 0.95 : undefined;
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => {
        if (result) resolve(result);
        else reject(new Error("Canvas export returned an empty blob."));
      },
      format,
      quality
    );
  });

  const baseName = originalFileName.replace(/\.[^.]+$/, "") || "enhanced-image";
  const ext = format === "image/png" ? "png" : "jpg";
  const url = URL.createObjectURL(blob);

  try {
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${baseName}-enhanced.${ext}`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } finally {
    URL.revokeObjectURL(url);
  }
}
