// Enlaces que se comparten (WhatsApp, redes): página pública de cada reloj con sus metadatos
// Open Graph y Twitter inyectados en el HTML, porque los robots que arman la vista previa no
// ejecutan JavaScript, y la imagen de la vista previa en 1200×630.
import path from 'node:path';
import type { Request } from 'express';
import sharp from 'sharp';
import { config } from '../config.js';
import type { Watch } from '../models/index.js';
import { formatUsd } from '../../shared/watches.js';

export const OG_IMAGE_WIDTH = 1200;
export const OG_IMAGE_HEIGHT = 630;

/** Origen público (https://host) para armar direcciones absolutas. */
export function publicOrigin(req: Request): string {
  if (config.publicUrl) return config.publicUrl;
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.split(',')[0]?.trim();
  const proto = first(req.headers['x-forwarded-proto']) || req.protocol;
  const host = first(req.headers['x-forwarded-host']) || req.get('host') || `localhost:${config.port}`;
  return `${proto}://${host}`;
}

export const watchPagePath = (slug: string) => `/watch/${encodeURIComponent(slug)}`;
export const watchOgImagePath = (slug: string) => `/og/watches/${encodeURIComponent(slug)}.jpg`;

function escapeHtml(text: string) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Título y descripción de la vista previa de un reloj. */
export function watchShareText(w: Watch) {
  const title = `${w.brand} ${w.model}${w.nickname ? ` “${w.nickname}”` : ''} · ${formatUsd(w.priceUsd)}`;
  const facts = [`Ref. ${w.reference}`, w.caseSizeMm ? `${w.caseSizeMm} mm` : null, w.caseMaterial, w.year ? String(w.year) : null].filter(Boolean).join(' · ');
  const summary = w.description.length > 160 ? `${w.description.slice(0, 157).trimEnd()}…` : w.description;
  return { title, description: [facts, summary].filter(Boolean).join('. ') };
}

/** Etiquetas <meta> de Open Graph y Twitter para la página pública de un reloj. */
export function watchMetaTags(w: Watch, origin: string): string {
  const { title, description } = watchShareText(w);
  const url = `${origin}${watchPagePath(w.slug)}`;
  const tags: [string, string, string][] = [
    ['name', 'description', description],
    ['property', 'og:type', 'product'],
    ['property', 'og:site_name', 'FWAI'],
    ['property', 'og:locale', 'es_UY'],
    ['property', 'og:title', title],
    ['property', 'og:description', description],
    ['property', 'og:url', url],
    ['name', 'twitter:card', w.images.length ? 'summary_large_image' : 'summary'],
    ['name', 'twitter:title', title],
    ['name', 'twitter:description', description],
  ];
  if (w.images.length) {
    // La versión cambia con el reloj: WhatsApp guarda las imágenes por dirección.
    const image = `${origin}${watchOgImagePath(w.slug)}?v=${new Date(w.updatedAt).getTime()}`;
    tags.push(
      ['property', 'og:image', image],
      ['property', 'og:image:secure_url', image],
      ['property', 'og:image:type', 'image/jpeg'],
      ['property', 'og:image:width', String(OG_IMAGE_WIDTH)],
      ['property', 'og:image:height', String(OG_IMAGE_HEIGHT)],
      ['property', 'og:image:alt', `${w.brand} ${w.model}`],
      ['name', 'twitter:image', image],
    );
  }
  const meta = tags.map(([attr, key, value]) => `<meta ${attr}="${key}" content="${escapeHtml(value)}" />`).join('\n    ');
  return `<title>${escapeHtml(`${w.brand} ${w.model} · FWAI`)}</title>\n    <link rel="canonical" href="${escapeHtml(url)}" />\n    ${meta}`;
}

/** Pone los metadatos en el index.html: reemplaza el título y la descripción genéricos. */
export function injectHead(html: string, head: string): string {
  return html.replace(/\s*<meta name="description"[^>]*>/, '').replace(/<title>[\s\S]*?<\/title>/, head);
}

/** Archivo local de una foto del stock (/data/images/… o /data/uploads/…); null si no es local. */
function localImageFile(url: string): string | null {
  const roots: [string, string][] = [
    ['/data/images/', config.imagesDir],
    ['/data/uploads/', config.uploadsDir],
  ];
  for (const [prefix, dir] of roots) {
    if (!url.startsWith(prefix)) continue;
    const file = path.resolve(dir, decodeURIComponent(url.slice(prefix.length)));
    return file.startsWith(dir + path.sep) ? file : null;
  }
  return null;
}

const ogCache = new Map<string, Buffer>();

/**
 * Imagen de la vista previa: la primera foto entera, centrada sobre la misma foto ampliada y
 * oscurecida, en 1200×630 (el formato que WhatsApp y las redes muestran grande) y liviana.
 */
export async function watchOgImage(w: Watch): Promise<Buffer | null> {
  const first = w.images[0];
  const file = first && localImageFile(first.url);
  if (!file) return null;
  const key = `${w.id}:${first.url}`;
  const cached = ogCache.get(key);
  if (cached) return cached;
  const source = await sharp(file).rotate().toBuffer();
  const background = await sharp(source)
    .resize(OG_IMAGE_WIDTH, OG_IMAGE_HEIGHT, { fit: 'cover' })
    .blur(28)
    .modulate({ brightness: 0.55 })
    .toBuffer();
  const photo = await sharp(source).resize(OG_IMAGE_WIDTH, OG_IMAGE_HEIGHT - 40, { fit: 'inside' }).toBuffer();
  const image = await sharp(background)
    .composite([{ input: photo, gravity: 'center' }])
    .jpeg({ quality: 82, mozjpeg: true })
    .toBuffer();
  if (ogCache.size > 200) ogCache.clear();
  ogCache.set(key, image);
  return image;
}
