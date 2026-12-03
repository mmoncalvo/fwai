import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { initDb, sequelize } from '../server/db.js';
import { createApp } from '../server/app.js';
import { Watch } from '../server/models/index.js';
import { request } from './helpers.js';

const TEMPLATE = '<!doctype html><html><head><meta name="description" content="genérica" /><title>FWAI</title></head><body><div id="root"></div></body></html>';
const app = createApp({ indexHtml: async () => TEMPLATE });

beforeAll(async () => {
  await initDb({ reset: true });
  const base = { movement: 'automatic', caseMaterial: 'Acero', condition: 'excellent', boxPapers: 'full_set', segment: 'luxury', priceUsd: 12500 };
  await Watch.create({
    ...base,
    slug: 'rolex-submariner-16610lv',
    brand: 'Rolex',
    model: 'Submariner Date',
    reference: '16610LV',
    nickname: 'Kermit',
    description: 'Bisel verde <de aniversario> & "esfera" negra.',
    images: [{ url: '/data/images/watches/rolex-submariner-date-16610lv-1.jpg' }],
  });
  await Watch.create({ ...base, slug: 'vendido', brand: 'Omega', model: 'Speedmaster', reference: '3570.50', status: 'sold', images: [] });
});
afterAll(async () => {
  await sequelize.close();
});

describe('página pública de un reloj', () => {
  it('pone los metadatos Open Graph con direcciones absolutas', async () => {
    const r = await request(app).get('/watch/rolex-submariner-16610lv').set('X-Forwarded-Proto', 'https').set('X-Forwarded-Host', 'demo.trycloudflare.com');
    expect(r.status).toBe(200);
    expect(r.type).toBe('text/html');
    expect(r.text).toContain('<title>Rolex Submariner Date · FWAI</title>');
    expect(r.text).toContain('<meta property="og:url" content="https://demo.trycloudflare.com/watch/rolex-submariner-16610lv" />');
    expect(r.text).toMatch(/<meta property="og:image" content="https:\/\/demo.trycloudflare.com\/og\/watches\/rolex-submariner-16610lv.jpg\?v=\d+" \/>/);
    expect(r.text).toContain('og:title" content="Rolex Submariner Date “Kermit” · USD 12.500"');
    expect(r.text).toContain('name="twitter:card" content="summary_large_image"');
    // Escapa el texto del reloj y saca la descripción genérica
    expect(r.text).toContain('&lt;de aniversario&gt; &amp; &quot;esfera&quot;');
    expect(r.text).not.toContain('genérica');
  });

  it('un reloj vendido o inexistente devuelve la web sin metadatos y 404', async () => {
    for (const slug of ['vendido', 'no-existe']) {
      const r = await request(app).get(`/watch/${slug}`);
      expect(r.status).toBe(404);
      expect(r.text).toBe(TEMPLATE);
    }
  });

  it('arma la imagen de la vista previa en 1200×630', async () => {
    const r = await request(app).get('/og/watches/rolex-submariner-16610lv.jpg').buffer(true);
    expect(r.status).toBe(200);
    expect(r.type).toBe('image/jpeg');
    const meta = await sharp(r.body as Buffer).metadata();
    expect([meta.width, meta.height]).toEqual([1200, 630]);
    expect((r.body as Buffer).length).toBeLessThan(300 * 1024);
    expect((await request(app).get('/og/watches/vendido.jpg')).status).toBe(404);
  });

  it('expone el número de WhatsApp en /api/site', async () => {
    const r = await request(app).get('/api/site');
    expect(r.body.success).toBe(true);
    expect(r.body.data).toHaveProperty('whatsappNumber');
  });
});
