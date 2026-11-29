// Arma hojas de contacto con las candidatas (una fila por reloj) para revisarlas a ojo.
// Uso: npx tsx scripts/contact-sheet.ts <carpeta-salida>
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp, { type OverlayOptions } from 'sharp';

const DIR = path.resolve(process.env.CANDIDATES_DIR ?? 'data/images/candidates');
const OUT = path.resolve(process.argv[2] ?? DIR);
const CELL = 220;
const ROWS_PER_SHEET = 4;
const list = JSON.parse(await fs.readFile(path.join(DIR, 'candidates.json'), 'utf8')) as { slug: string; file: string }[];
const slugs = [...new Set(list.map((c) => c.slug))];

for (let s = 0; s * ROWS_PER_SHEET < slugs.length; s++) {
  const rows = slugs.slice(s * ROWS_PER_SHEET, (s + 1) * ROWS_PER_SHEET);
  const composites: OverlayOptions[] = [];
  for (const [r, slug] of rows.entries()) {
    const files = list.filter((c) => c.slug === slug);
    const label = Buffer.from(`<svg width="${CELL * 8}" height="24"><rect width="100%" height="100%" fill="#222"/><text x="6" y="17" font-size="15" fill="#fff" font-family="sans-serif">${slug}</text></svg>`);
    composites.push({ input: label, left: 0, top: r * (CELL + 24) });
    for (const [i, c] of files.entries()) {
      const img = await sharp(path.join(DIR, c.file)).resize(CELL, CELL, { fit: 'contain', background: '#fff' }).toBuffer();
      const num = Buffer.from(`<svg width="28" height="22"><rect width="100%" height="100%" fill="#c00"/><text x="8" y="16" font-size="15" fill="#fff" font-family="sans-serif">${i + 1}</text></svg>`);
      composites.push({ input: img, left: i * CELL, top: r * (CELL + 24) + 24 }, { input: num, left: i * CELL, top: r * (CELL + 24) + 24 });
    }
  }
  await sharp({ create: { width: CELL * 8, height: rows.length * (CELL + 24), channels: 3, background: '#888' } })
    .composite(composites).jpeg({ quality: 80 }).toFile(path.join(OUT, `sheet-${s + 1}.jpg`));
}
console.log('listo');
