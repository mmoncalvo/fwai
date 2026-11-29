// npm run images:candidates — busca fotos con licencia libre en Wikimedia Commons para cada
// reloj de server/data/seed/image-queries.json y las baja como candidatas a data/images/candidates/.
// Después se revisan a mano (scripts/contact-sheet.ts) y las elegidas se copian con
// scripts/commons-pick.ts, que guarda los créditos en server/data/seed/image-credits.json.
import fs from 'node:fs/promises';
import path from 'node:path';

const UA = 'fwai-seed/0.1 (development script)';
const API = 'https://commons.wikimedia.org/w/api.php';
const OUT = path.resolve(process.env.CANDIDATES_DIR ?? 'data/images/candidates');
const PER_WATCH = Number(process.argv[2] ?? 6);
const ALLOWED = /^(CC0|CC BY|CC BY-SA|Public domain|PD)/i;

interface Candidate { slug: string; file: string; title: string; url: string; license: string; artist: string; source: string }

async function getJson(url: string) {
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA } });
      if (res.ok) return res.json();
    } catch { /* reintento */ }
    await new Promise((r) => setTimeout(r, 5000 * (attempt + 1)));
  }
  throw new Error(`No se pudo leer ${url}`);
}

const strip = (html = '') => html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

async function search(query: string) {
  const params = new URLSearchParams({
    action: 'query', format: 'json', generator: 'search', gsrnamespace: '6', gsrsearch: `${query} filetype:bitmap`,
    gsrlimit: '15', prop: 'imageinfo', iiprop: 'url|extmetadata|size|mime', iiurlwidth: '1280',
  });
  const json = await getJson(`${API}?${params}`);
  return Object.values(json.query?.pages ?? {}) as { title: string; index: number; imageinfo: { thumburl: string; descriptionurl: string; width: number; height: number; mime: string; extmetadata: Record<string, { value: string }> }[] }[];
}

// Archivos ya elegidos en otra tanda (no se vuelven a bajar).
const skip = new Set<string>(JSON.parse(await fs.readFile(process.env.SKIP_FILE ?? '/dev/null', 'utf8').catch(() => '[]') || '[]'));
const queries = JSON.parse(await fs.readFile(process.env.QUERIES_FILE ?? 'server/data/seed/image-queries.json', 'utf8')) as { slug: string; queries: string[] }[];
await fs.mkdir(OUT, { recursive: true });
// Reanuda: conserva lo ya bajado y salta los relojes que ya tienen candidatas.
const listPath = path.join(OUT, 'candidates.json');
const all: Candidate[] = JSON.parse(await fs.readFile(listPath, 'utf8').catch(() => '[]'));
// Los slugs pasados después del número se vuelven a buscar desde cero.
const redo = new Set(process.argv.slice(3));
const kept = all.filter((c) => !redo.has(c.slug));
all.length = 0;
all.push(...kept);
const done = new Set(all.map((c) => c.slug));

for (const { slug, queries: qs } of queries) {
  if (done.has(slug)) continue;
  const seen = new Set<string>();
  const found: Candidate[] = [];
  for (const q of qs) {
    await new Promise((r) => setTimeout(r, 4000));
    const pages = (await search(q)).sort((a, b) => a.index - b.index);
    for (const p of pages) {
      const info = p.imageinfo?.[0];
      if (!info || seen.has(p.title) || skip.has(p.title) || !/jpeg|png/.test(info.mime) || info.width < 700) continue;
      const license = strip(info.extmetadata.LicenseShortName?.value);
      if (!ALLOWED.test(license)) continue;
      seen.add(p.title);
      found.push({ slug, file: '', title: p.title, url: info.thumburl, license, artist: strip(info.extmetadata.Artist?.value) || 'Desconocido', source: info.descriptionurl });
      if (found.length >= PER_WATCH) break;
    }
    if (found.length >= PER_WATCH) break;
  }
  for (const [i, c] of found.entries()) {
    c.file = `${slug}--${i + 1}.jpg`;
    let res: Response | null = null;
    for (let attempt = 0; attempt < 4 && !res?.ok; attempt++) {
      if (attempt) await new Promise((r) => setTimeout(r, 4000 * attempt));
      res = await fetch(c.url, { headers: { 'User-Agent': UA } }).catch(() => null);
    }
    if (!res?.ok) {
      console.warn(`  no se pudo bajar ${c.title}`);
      continue;
    }
    await fs.writeFile(path.join(OUT, c.file), Buffer.from(await res.arrayBuffer()));
    all.push(c);
    await fs.writeFile(listPath, JSON.stringify(all, null, 2));
    await new Promise((r) => setTimeout(r, 1500));
  }
  console.log(`${slug}: ${found.length} candidatas`);
}
