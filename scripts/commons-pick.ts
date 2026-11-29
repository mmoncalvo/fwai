// Copia las fotos elegidas (server/data/seed/image-picks.json) de las candidatas a
// data/images/watches/<slug>-N.jpg, achicadas a 1200 px, y escribe sus créditos en
// server/data/seed/image-credits.json (autor, licencia y página de Wikimedia Commons).
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const CANDIDATES = path.resolve('data/images/candidates');
const OUT = path.resolve('data/images/watches');
const picks = JSON.parse(await fs.readFile('server/data/seed/image-picks.json', 'utf8')) as Record<string, string[]>;
// Tres tandas de candidatas: data/images/candidates, candidates-more (prefijo "more/") y
// candidates-new (prefijo "new/").
type Candidate = { file: string; title: string; license: string; artist: string; source: string };
const MORE = path.resolve('data/images/candidates-more');
const NEW = path.resolve('data/images/candidates-new');
const readList = async (dir: string, prefix: string) =>
  (JSON.parse(await fs.readFile(path.join(dir, 'candidates.json'), 'utf8').catch(() => '[]')) as Candidate[]).map((c) => ({ ...c, file: prefix + c.file }));
const list = [...(await readList(CANDIDATES, '')), ...(await readList(MORE, 'more/')), ...(await readList(NEW, 'new/'))];
const fileOf = (name: string) =>
  name.startsWith('more/') ? path.join(MORE, name.slice(5)) : name.startsWith('new/') ? path.join(NEW, name.slice(4)) : path.join(CANDIDATES, name);
await fs.mkdir(OUT, { recursive: true });

const credits: Record<string, { file: string; credit: string; license: string; sourceUrl: string }[]> = {};
for (const [slug, files] of Object.entries(picks)) {
  credits[slug] = [];
  for (const [i, file] of files.entries()) {
    const c = list.find((x) => x.file === file);
    if (!c) throw new Error(`No está entre las candidatas: ${file}`);
    const name = `${slug}-${i + 1}.jpg`;
    await sharp(fileOf(file)).rotate().resize(1200, 1200, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 82 }).toFile(path.join(OUT, name));
    credits[slug].push({ file: name, credit: c.artist, license: c.license, sourceUrl: c.source });
  }
}
await fs.writeFile('server/data/seed/image-credits.json', `${JSON.stringify(credits, null, 2)}\n`);
console.log(`${Object.values(credits).flat().length} fotos para ${Object.keys(credits).length} relojes`);
