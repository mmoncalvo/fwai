// Datos de ejemplo: borra la base y carga el usuario admin, el stock con sus fotos y las
// fuentes de prueba con sus notas de conocimiento (marcadas como demo).
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { initDb } from '../db.js';
import { Channel, KnowledgeNote, Source, User, Watch } from '../models/index.js';
import { segmentForPrice, type WatchImage } from '../../shared/watches.js';
import { reindexAll } from './memory.js';
import type { NoteTopic, SourceKind } from '../../shared/knowledge.js';

export const DEMO_PASSWORD = 'demo12345';
const SEED_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '../data/seed');

const readJson = async <T>(file: string) => JSON.parse(await fs.readFile(path.join(SEED_DIR, file), 'utf8')) as T;

type SeedWatch = Omit<Watch, 'images' | 'segment'> & Record<string, unknown>;
type Credit = { file: string; credit: string; license: string; sourceUrl: string };
type SeedSource = { kind: SourceKind; title: string; channel: string; publishedAt: string; content: string; notes: { topic: NoteTopic; title: string; content: string; brands: string[]; tags: string[] }[] };

export async function seed() {
  await initDb({ reset: true });
  await User.create({ email: 'admin@demo.uy', name: 'Admin Demo', passwordHash: await bcrypt.hash(DEMO_PASSWORD, 10) });

  const watches = await readJson<SeedWatch[]>('watches.json');
  const credits = await readJson<Record<string, Credit[]>>('image-credits.json');
  await Watch.bulkCreate(
    watches.map((w) => ({
      ...w,
      segment: segmentForPrice(w.priceUsd as number),
      images: (credits[w.slug as string] ?? []).map<WatchImage>((c) => ({
        url: `/data/images/watches/${c.file}`,
        alt: `${w.brand} ${w.model} ${w.reference}`,
        credit: c.credit,
        license: c.license,
        sourceUrl: c.sourceUrl,
      })),
    })),
  );

  for (const s of await readJson<SeedSource[]>('sources.json')) {
    const { notes, ...data } = s;
    const source = await Source.create({ ...data, url: null, status: 'processed', isDemo: true });
    await KnowledgeNote.bulkCreate(notes.map((n) => ({ ...n, sourceId: source.id })));
  }
  // Canales reales de relojería en español: `npm run sources:sync` (o el admin) lee sus videos
  // públicos y la IA aprende de ellos.
  await Channel.bulkCreate([
    { platform: 'youtube', handle: '@ferlazzowatches', name: 'Ferlazzo Watches', externalId: 'UC_uGAseuZ1gEcT_ZGrADP6A' },
    { platform: 'youtube', handle: 'https://www.youtube.com/channel/UCK7gbvgCcHdX43V1LTCdjFg', name: 'CRM Jewelers en Español', externalId: 'UCK7gbvgCcHdX43V1LTCdjFg' },
    { platform: 'youtube', handle: '@arielsjoyeria', name: 'Ariel Joyería', externalId: 'UCBHYNy0v7Gr6GBOjhbrJ4mg' },
  ]);
  // Memoria semántica de lo cargado (no corre en las pruebas ni con EMBEDDINGS=off)
  return { chunks: await reindexAll() };
}
