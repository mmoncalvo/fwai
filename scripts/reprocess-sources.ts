// npm run sources:reprocess -- [--kind tiktok,instagram] [--all] [--limit N]
// Vuelve a procesar con la IA las fuentes de video para que se miren los videos y se guarde la transcripción.
// Por defecto toma las de TikTok e Instagram; --kind elige las redes y --all incluye las que ya tienen
// transcripción. Respeta el cupo gratuito: las que no se llegan a procesar quedan pendientes para la próxima.
import { Op } from 'sequelize';
import { initDb, sequelize } from '../server/db.js';
import { Source } from '../server/models/index.js';
import { SOURCE_KINDS, type SourceKind } from '../shared/knowledge.js';
import { VIDEO_MARK } from '../server/services/expert/extract.js';
import { processPending } from '../server/services/sync.js';

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? undefined : (process.argv[i + 1] ?? '');
};
const kinds = (arg('kind') ?? 'tiktok,instagram').split(',').map((k) => k.trim()).filter((k): k is SourceKind => (SOURCE_KINDS as readonly string[]).includes(k));
const all = process.argv.includes('--all');
const limit = Number(arg('limit') ?? 0) || undefined;

await initDb();
const where = { kind: kinds, isDemo: false, url: { [Op.ne]: null }, ...(all ? {} : { content: { [Op.notLike]: `%${VIDEO_MARK.trim()}%` } }) };
const sources = await Source.findAll({ where, order: [['publishedAt', 'DESC']], limit });
await Source.update({ status: 'pending', error: null }, { where: { id: sources.map((s) => s.id) } });
console.log(`${sources.length} fuentes (${kinds.join(', ')}) quedaron pendientes; procesando…`);
const notes = await processPending(sources.length);
const ids = sources.map((s) => s.id);
const left = await Source.count({ where: { id: ids, [Op.or]: [{ status: 'pending' }, { status: 'error', error: { [Op.like]: '%límite gratuito%' } }] } });
const blind = await Source.count({ where: { id: ids, error: { [Op.like]: 'Sin ver el video%' } } });
console.log(`Listo: ${notes} notas. ${blind} sin ver el video.${left ? ` ${left} quedaron sin procesar por el cupo de Gemini: se reintentan solas en la próxima sincronización o volvé a correr este comando más tarde.` : ''}`);
await sequelize.close();
