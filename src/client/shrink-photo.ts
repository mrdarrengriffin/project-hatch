/** Longest side of a stored menu photo, in pixels. Big enough for a kiosk tile on a high-DPI tablet. */
export const MAX_PHOTO_SIDE = 1200;

/**
 * Resize a photo in the browser (canvas) to at most MAX_PHOTO_SIDE, as WebP where supported, else JPEG.
 * Returns the original file when it is already small enough or can't be decoded.
 */
export async function shrinkPhoto(file: File): Promise<File> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_PHOTO_SIDE / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.size < 400_000) return file;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.85));
  if (!blob) return file;
  // Browsers that can't encode WebP hand back a PNG; JPEG is much smaller for photos.
  const out =
    blob.type === 'image/webp'
      ? blob
      : await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
  if (!out || out.size >= file.size) return file;
  const ext = out.type === 'image/webp' ? 'webp' : 'jpg';
  return new File([out], `photo.${ext}`, { type: out.type });
}
