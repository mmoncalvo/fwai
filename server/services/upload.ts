// Fotos que se suben desde el admin: se normalizan a JPEG de 1600 px y se guardan en UPLOADS_DIR.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import multer from 'multer';
import sharp from 'sharp';
import { config } from '../config.js';
import { HttpError } from '../middleware/errorHandler.js';

export const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.maxUploadBytes, files: 8 },
  fileFilter: (_req, file, cb) => cb(null, /^image\/(jpeg|png|webp|heic|heif)$/.test(file.mimetype)),
});

export async function saveWatchImage(buffer: Buffer): Promise<string> {
  const dir = path.join(config.uploadsDir, 'watches');
  await fs.mkdir(dir, { recursive: true });
  const name = `${crypto.randomUUID()}.jpg`;
  try {
    await sharp(buffer).rotate().resize(1600, 1600, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 84 }).toFile(path.join(dir, name));
  } catch {
    throw new HttpError(400, 'No pude leer la imagen');
  }
  return `/data/uploads/watches/${name}`;
}

/** Borra el archivo de una foto subida (las de ejemplo, en /data/images, no se tocan). */
export async function removeUploadedImage(url: string) {
  if (!url.startsWith('/data/uploads/')) return;
  const file = path.join(config.uploadsDir, url.slice('/data/uploads/'.length));
  if (!file.startsWith(config.uploadsDir)) return;
  await fs.rm(file, { force: true });
}

/** Descarga una imagen pública y la guarda como foto del stock. */
export async function saveWatchImageFromUrl(url: string): Promise<string> {
  let res: Response;
  try {
    res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36', Accept: 'image/*' },
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new HttpError(422, 'No pude descargar la imagen');
  }
  if (!res.ok) throw new HttpError(422, `El sitio respondió ${res.status} al bajar la imagen`);
  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.length > config.maxUploadBytes * 2) throw new HttpError(422, 'La imagen es demasiado grande');
  return saveWatchImage(buffer);
}
