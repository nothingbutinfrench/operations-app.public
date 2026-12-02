const MAX_OUTPUT_DIMENSION = 1600;
const TARGET_BYTES = 700 * 1024;

function encodeJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("The photo couldn't be compressed. Try taking another photo."));
    }, "image/jpeg", quality);
  });
}

/** Decode once, draw only a small output canvas, and encode a compact JPEG. */
export async function compressTaskPhoto(file: File): Promise<File> {
  if (typeof globalThis.createImageBitmap !== "function") {
    throw new Error("This browser can't safely resize this photo. Update iOS/Safari or choose a smaller JPEG.");
  }

  let bitmap: ImageBitmap;
  try {
    // iOS Safari supports createImageBitmap(file), but not its resize options.
    // Its default image orientation follows the source image's EXIF metadata.
    bitmap = await globalThis.createImageBitmap(file);
  } catch {
    throw new Error("This browser couldn't read the photo format. Choose JPEG, or set iPhone Camera → Formats to Most Compatible.");
  }

  try {
    const scale = Math.min(1, MAX_OUTPUT_DIMENSION / Math.max(bitmap.width, bitmap.height));
    let width = Math.max(1, Math.round(bitmap.width * scale));
    let height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("Photo processing isn't available in this browser. Choose a smaller JPEG.");

    canvas.width = width;
    canvas.height = height;
    context.drawImage(bitmap, 0, 0, width, height);
    let output = await encodeJpeg(canvas, 0.52);
    if (output.size > TARGET_BYTES) output = await encodeJpeg(canvas, 0.38);

    if (output.size > TARGET_BYTES) {
      const shrink = Math.sqrt(TARGET_BYTES / output.size) * 0.9;
      width = Math.max(1, Math.round(width * shrink));
      height = Math.max(1, Math.round(height * shrink));
      canvas.width = width;
      canvas.height = height;
      context.drawImage(bitmap, 0, 0, width, height);
      output = await encodeJpeg(canvas, 0.38);
    }

    const baseName = file.name.replace(/\.[^.]+$/, "") || "task-photo";
    return new File([output], `${baseName}.jpg`, { type: "image/jpeg", lastModified: file.lastModified });
  } finally {
    bitmap.close();
  }
}
