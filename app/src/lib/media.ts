// Photo and audio helpers. Photos are downscaled before they leave the device:
// ~1280 px JPEG for the AI, ~240 px thumbnails if the keeper keeps photo memories.

export interface EncodedImage {
  base64: string;
  mimeType: string;
  dataUrl: string;
}

export interface EncodedAudio {
  base64: string;
  mimeType: string;
}

async function drawScaled(source: Blob, maxSide: number): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(source, { imageOrientation: 'from-image' });
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas');
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas;
}

export async function encodeImage(file: Blob, maxSide = 1280, quality = 0.82): Promise<EncodedImage> {
  const canvas = await drawScaled(file, maxSide);
  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  return { dataUrl, base64: dataUrl.split(',')[1] ?? '', mimeType: 'image/jpeg' };
}

export async function thumbnailFromDataUrl(dataUrl: string, maxSide = 240, quality = 0.7): Promise<string> {
  const blob = await (await fetch(dataUrl)).blob();
  const canvas = await drawScaled(blob, maxSide);
  return canvas.toDataURL('image/jpeg', quality);
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
