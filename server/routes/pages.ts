import { Router } from 'express';
import { Watch } from '../models/index.js';
import { injectHead, publicOrigin, watchMetaTags, watchOgImage } from '../services/share.js';

/** Devuelve el index.html de la web (en desarrollo, transformado por Vite) para una dirección. */
export type IndexHtml = (url: string) => Promise<string>;

/** Imagen de la vista previa de cada reloj (fuera de /api, la piden los robots de WhatsApp y las redes). */
export const ogRoutes = Router();

ogRoutes.get('/watches/:file', async (req, res) => {
  const slug = String(req.params.file).replace(/\.jpg$/, '');
  const w = await Watch.findOne({ where: { slug } });
  const image = w && w.status !== 'sold' ? await watchOgImage(w) : null;
  if (!image) {
    res.status(404).type('text/plain').send('No encontrado');
    return;
  }
  res.set('Cache-Control', 'public, max-age=86400').type('image/jpeg').send(image);
});

/**
 * Página pública de un reloj (/watch/:slug). La web es una SPA, así que el servidor pone en el
 * HTML el título y los metadatos Open Graph y Twitter del reloj antes de mandarlo.
 */
export function pageRoutes(indexHtml: IndexHtml) {
  const router = Router();
  router.get('/watch/:slug', async (req, res) => {
    const html = await indexHtml(req.originalUrl);
    const w = await Watch.findOne({ where: { slug: String(req.params.slug) } });
    const found = w && w.status !== 'sold';
    res
      .status(found ? 200 : 404)
      .set('Cache-Control', 'no-cache')
      .type('html')
      .send(found ? injectHead(html, watchMetaTags(w, publicOrigin(req))) : html);
  });
  return router;
}
