/** Keep image uploads below Vercel's request-body limit before calling an action. */
const MAX_ACTION_IMAGE_BYTES = 3_500_000;

export async function prepareImageUpload(file: File, maxDimension: number): Promise<File> {
  if (file.size <= MAX_ACTION_IMAGE_BYTES) return file;

  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Image processing is unavailable in this browser.");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

    for (const quality of [0.85, 0.7, 0.55]) {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/webp", quality)
      );
      if (blob?.type === "image/webp" && blob.size <= MAX_ACTION_IMAGE_BYTES) {
        return new File([blob], `${file.name.replace(/\.[^.]+$/, "")}.webp`, {
          type: "image/webp",
        });
      }
    }
    throw new Error("Image is too large after compression. Please choose a smaller image.");
  } finally {
    bitmap.close();
  }
}
