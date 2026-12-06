// Admin: stock, fuentes, conocimiento, criterios del experto y conversaciones. Todo pide sesión.
import { Router } from 'express';
import { col, fn, Op, where as sqlWhere, type WhereOptions } from 'sequelize';
import { z } from 'zod';
import { CARDS_MARK } from '../../shared/chat.js';
import { Channel, ChatMessage, Conversation, KnowledgeNote, Source, Watch } from '../models/index.js';
import { HttpError } from '../middleware/errorHandler.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { ok } from '../services/response.js';
import { SEGMENTS, segmentForPrice, WATCH_STATUSES, watchSchema, type WatchImage } from '../../shared/watches.js';
import { channelSchema, NOTE_TOPICS, noteSchema, SOURCE_KINDS, SOURCE_STATUSES, sourceSchema, type ChannelDTO } from '../../shared/knowledge.js';
import { toWatchDTO, uniqueSlug } from '../services/watches.js';
import { imageUpload, removeUploadedImage, saveWatchImage, saveWatchImageFromUrl } from '../services/upload.js';
import { noteCounts, searchNotes, toNoteDTO, toSourceDTO } from '../services/knowledge.js';
import { extractSource } from '../services/expert/extract.js';
import { processPending, sourceFromUrl, syncActivity, syncAll, syncChannel } from '../services/sync.js';
import { buildDigest, getDigest } from '../services/expert/learning.js';
import { EXPERT_CRITERIA_KEY, EXPERT_NAME_KEY, getExpertSettings, setSetting } from '../services/settings.js';
import { currentEngine } from '../services/expert/index.js';
import { geminiUsage } from '../services/expert/geminiModels.js';
import { forgetNote, forgetSource, indexLater, indexNote, indexSource, memoryStats, recall, reindexAll } from '../services/memory.js';
import { config } from '../config.js';
import { isPostgres } from '../db.js';
import { liveEvents } from '../services/events.js';
import { liveSnapshot } from '../services/live.js';
import { openSse } from '../services/sse.js';
import type { LiveEventType } from '../../shared/events.js';
import { fold } from '../services/text.js';
import { afterWhere, countBy, isTableQuery, listFilter, newestFirst, pageOf, pageParams, tablePage, tableQuery, toKeysetPage } from '../services/pagination.js';

export const adminRoutes = Router();
adminRoutes.use(requireAuth);

async function findOr404<T>(promise: Promise<T | null>, message: string): Promise<T> {
  const found = await promise;
  if (!found) throw new HttpError(404, message);
  return found;
}

// ------------------------------------------------------------- eventos en vivo
/**
 * Flujo SSE con los cambios del admin (ver shared/events.ts). Primero manda `snapshot` con el estado
 * actual y después cada evento del bus; los que llegan mientras se arma el snapshot se mandan después.
 * Va con el token Bearer como el resto: la web lo lee con fetch, no con EventSource.
 */
adminRoutes.get('/events', async (req, res) => {
  const stream = openSse(req, res);
  const queued: { id: number; type: LiveEventType; data: unknown }[] = [];
  let ready = false;
  const off = liveEvents.subscribe((e) => (ready ? stream.send(e.type, e.data, e.id) : queued.push(e)));
  stream.onClose(off);
  try {
    stream.send('snapshot', await liveSnapshot(), liveEvents.lastId);
  } catch (err) {
    console.warn('[live]', (err as Error).message);
    return stream.close();
  }
  ready = true;
  for (const e of queued.splice(0)) stream.send(e.type, e.data, e.id);
});

// ------------------------------------------------------------------ resumen
adminRoutes.get('/overview', async (_req, res) => {
  ok(res, {
    engine: currentEngine(),
    model: currentEngine() === 'gemini' ? config.geminiModel : currentEngine() === 'claude' ? config.anthropicModel : null,
    // Aunque el chat use otro motor, Gemini puede seguir procesando fuentes o dictado si hay clave.
    gemini: config.geminiApiKey ? geminiUsage() : null,
    syncIntervalMinutes: config.syncIntervalMinutes,
    channels: await Channel.count({ where: { active: true } }),
    pendingSources: await Source.count({ where: { status: 'pending' } }),
    memory: await memoryStats(),
    watches: await Watch.count({ where: { status: 'available' } }),
    sources: await Source.count(),
    notes: await KnowledgeNote.count(),
    conversations: await Conversation.count(),
  });
});

// -------------------------------------------------------------------- stock
/** Stock paginado, lo último cargado primero; ?q= busca sin tildes en marca, modelo, referencia y apodo. */
adminRoutes.get('/watches', async (req, res) => {
  if (isTableQuery(req.query)) return ok(res, await watchesTable(req.query));
  const page = pageParams(req.query);
  const q = typeof req.query.q === 'string' ? fold(req.query.q.trim()) : '';
  if (q) {
    // El stock es chico: se filtra en memoria para ignorar tildes igual en SQLite y Postgres
    const all = await Watch.findAll({ order: newestFirst('createdAt') });
    const hits = all.filter((w) => fold(`${w.brand} ${w.model} ${w.reference} ${w.nickname ?? ''}`).includes(q));
    return ok(res, pageOf(hits.map(toWatchDTO), page));
  }
  const rows = await Watch.findAll({ where: afterWhere('createdAt', page.after), order: newestFirst('createdAt'), limit: page.limit + 1 });
  ok(res, toKeysetPage(rows, page, await Watch.count(), 'createdAt', toWatchDTO));
});

const WATCH_SORTS = ['createdAt', 'name', 'segment', 'priceUsd', 'status'] as const;

/**
 * Stock para la tabla del admin: ?page, ?limit, ?sort, ?dir, ?q y filtros ?status, ?segment y ?brand
 * (varios valores separados por coma). El stock es chico, así que se filtra y ordena en memoria
 * (ignora tildes igual en SQLite y Postgres). `facets` cuenta cada valor sobre todo el stock.
 */
async function watchesTable(query: Record<string, unknown>) {
  const t = tableQuery(query, WATCH_SORTS, { sort: 'createdAt', dir: 'desc' });
  const q = typeof query.q === 'string' ? fold(query.q.trim()) : '';
  const status = listFilter(query, 'status', WATCH_STATUSES);
  const segment = listFilter(query, 'segment', SEGMENTS);
  const brand = listFilter(query, 'brand');
  const all = await Watch.findAll({ order: newestFirst('createdAt') });
  const hits = all.filter(
    (w) =>
      (!q || fold(`${w.brand} ${w.model} ${w.reference} ${w.nickname ?? ''}`).includes(q)) &&
      (!status.length || status.includes(w.status)) &&
      (!segment.length || segment.includes(w.segment)) &&
      (!brand.length || brand.includes(w.brand)),
  );
  const key: Record<(typeof WATCH_SORTS)[number], (w: Watch) => string | number> = {
    createdAt: (w) => (w.get('createdAt') as Date).getTime(),
    name: (w) => fold(`${w.brand} ${w.model}`),
    segment: (w) => SEGMENTS.indexOf(w.segment),
    priceUsd: (w) => w.priceUsd,
    status: (w) => WATCH_STATUSES.indexOf(w.status),
  };
  const by = key[t.sort];
  const sign = t.dir === 'ASC' ? 1 : -1;
  // sort es estable: a igual valor queda lo último cargado primero
  hits.sort((a, b) => {
    const x = by(a);
    const y = by(b);
    return x < y ? -sign : x > y ? sign : 0;
  });
  return {
    ...tablePage(hits.slice(t.offset, t.offset + t.limit).map(toWatchDTO), t, hits.length),
    facets: { status: countBy(all, (w) => w.status), segment: countBy(all, (w) => w.segment), brand: countBy(all, (w) => w.brand) },
  };
}

adminRoutes.get('/watches/:id', async (req, res) => {
  ok(res, toWatchDTO(await findOr404(Watch.findByPk(String(req.params.id)), 'No encontré ese reloj')));
});

adminRoutes.post('/watches', async (req, res) => {
  const body = watchSchema.parse(req.body);
  const slug = await uniqueSlug(`${body.brand} ${body.model} ${body.reference}`);
  const w = await Watch.create({ ...body, slug, segment: segmentForPrice(body.priceUsd), images: [] });
  ok(res, toWatchDTO(w), 201);
});

adminRoutes.patch('/watches/:id', async (req, res) => {
  const w = await findOr404(Watch.findByPk(String(req.params.id)), 'No encontré ese reloj');
  const body = watchSchema.parse(req.body);
  await w.update({ ...body, segment: segmentForPrice(body.priceUsd) });
  ok(res, toWatchDTO(w));
});

adminRoutes.delete('/watches/:id', async (req, res) => {
  const w = await findOr404(Watch.findByPk(String(req.params.id)), 'No encontré ese reloj');
  for (const img of w.images) await removeUploadedImage(img.url);
  await w.destroy();
  ok(res, { deleted: true });
});

adminRoutes.post('/watches/:id/images', imageUpload.array('images', 8), async (req, res) => {
  const w = await findOr404(Watch.findByPk(String(req.params.id)), 'No encontré ese reloj');
  const files = (req.files as Express.Multer.File[] | undefined) ?? [];
  if (!files.length) throw new HttpError(400, 'Elegí al menos una foto (JPG, PNG o WebP)');
  const added: WatchImage[] = [];
  for (const f of files) added.push({ url: await saveWatchImage(f.buffer), alt: `${w.brand} ${w.model}` });
  await w.update({ images: [...w.images, ...added] });
  ok(res, toWatchDTO(w), 201);
});

/** Importa una foto desde su URL (por ejemplo la foto oficial de la web de la marca). */
adminRoutes.post('/watches/:id/images/from-url', async (req, res) => {
  const w = await findOr404(Watch.findByPk(String(req.params.id)), 'No encontré ese reloj');
  const { url, credit } = z.object({ url: z.url('Pegá la URL de la imagen'), credit: z.string().trim().max(200).optional() }).parse(req.body);
  const saved = await saveWatchImageFromUrl(url);
  await w.update({ images: [...w.images, { url: saved, alt: `${w.brand} ${w.model}`, credit: credit || new URL(url).host, sourceUrl: url }] });
  ok(res, toWatchDTO(w), 201);
});

const imagesOrderSchema = z.object({ urls: z.array(z.string()) });

/** Reordena o quita fotos: manda la lista final de URLs (las que faltan se borran). */
adminRoutes.put('/watches/:id/images', async (req, res) => {
  const w = await findOr404(Watch.findByPk(String(req.params.id)), 'No encontré ese reloj');
  const { urls } = imagesOrderSchema.parse(req.body);
  const next = urls.map((u) => w.images.find((i) => i.url === u)).filter((i): i is WatchImage => !!i);
  for (const img of w.images) if (!urls.includes(img.url)) await removeUploadedImage(img.url);
  await w.update({ images: next });
  ok(res, toWatchDTO(w));
});

// ------------------------------------------------------------------ fuentes
/**
 * Fuentes paginadas, las más nuevas primero; `pending` cuenta todas las pendientes y `activity` dice qué
 * está haciendo la sincronización (el admin lo vuelve a pedir cada pocos segundos mientras hay algo en curso).
 */
adminRoutes.get('/sources', async (req, res) => {
  if (isTableQuery(req.query)) return ok(res, await sourcesTable(req.query));
  const page = pageParams(req.query);
  const rows = await Source.findAll({ where: afterWhere('createdAt', page.after), order: newestFirst('createdAt'), limit: page.limit + 1 });
  const counts = await noteCounts(rows.map((r) => r.id));
  const pending = await Source.count({ where: { status: 'pending' } });
  const total = await Source.count();
  ok(res, { ...toKeysetPage(rows, page, total, 'createdAt', (r) => toSourceDTO(r, counts.get(r.id) ?? 0)), pending, activity: syncActivity() });
});

const SOURCE_SORTS = ['createdAt', 'title', 'publishedAt', 'status'] as const;
/** Busca texto sin distinguir mayúsculas; instr/strpos no tienen comodines, así que % y _ valen literal. */
const containsText = (column: string, q: string) =>
  sqlWhere(fn(isPostgres ? 'strpos' : 'instr', fn('lower', col(column)), q.toLowerCase()), { [Op.gt]: 0 });

/**
 * Fuentes para la tabla del admin, filtradas y paginadas en la base (pueden ser miles): ?page, ?limit,
 * ?sort, ?dir, ?q (título o canal) y filtros ?status, ?kind y ?channel. `facets` cuenta cada valor
 * sobre todas las fuentes; `pending` y `activity` como en el listado con cursor.
 */
async function sourcesTable(query: Record<string, unknown>) {
  const t = tableQuery(query, SOURCE_SORTS, { sort: 'createdAt', dir: 'desc' });
  const q = typeof query.q === 'string' ? query.q.trim().slice(0, 200) : '';
  const status = listFilter(query, 'status', SOURCE_STATUSES);
  const kind = listFilter(query, 'kind', SOURCE_KINDS);
  const channel = listFilter(query, 'channel');
  const and: WhereOptions[] = [];
  if (q) and.push({ [Op.or]: [containsText('title', q), containsText('channel', q)] });
  if (status.length) and.push({ status: status });
  if (kind.length) and.push({ kind: kind });
  if (channel.length) and.push({ channel: channel });
  const where = { [Op.and]: and };
  const { rows, count } = await Source.findAndCountAll({
    where,
    // Lo que no tiene fecha de publicación va al final en los dos sentidos
    order: [...(t.sort === 'publishedAt' ? [[fn('coalesce', col('published_at'), t.dir === 'ASC' ? '9999-12-31' : '0000-01-01'), t.dir]] : [[t.sort, t.dir]]), ['id', t.dir]] as never,
    limit: t.limit,
    offset: t.offset,
  });
  const counts = await noteCounts(rows.map((r) => r.id));
  const facet = async (field: 'status' | 'kind' | 'channel') => {
    const groups = (await Source.count({ group: [field] })) as unknown as Record<string, string | number | null>[];
    return Object.fromEntries(groups.filter((g) => g[field]).map((g) => [String(g[field]), Number(g.count)]));
  };
  return {
    ...tablePage(rows.map((r) => toSourceDTO(r, counts.get(r.id) ?? 0)), t, count),
    facets: { status: await facet('status'), kind: await facet('kind'), channel: await facet('channel') },
    pending: await Source.count({ where: { status: 'pending' } }),
    activity: syncActivity(),
  };
}

adminRoutes.post('/sources', async (req, res) => {
  const body = sourceSchema.parse(req.body);
  const s = await Source.create(body);
  indexLater(() => indexSource(s));
  ok(res, toSourceDTO(s, 0), 201);
});

adminRoutes.patch('/sources/:id', async (req, res) => {
  const s = await findOr404(Source.findByPk(String(req.params.id)), 'No encontré esa fuente');
  const body = sourceSchema.parse(req.body);
  const changed = body.content !== s.content;
  await s.update({ ...body, ...(changed ? { status: 'pending' } : {}) });
  if (changed) indexLater(() => indexSource(s));
  ok(res, toSourceDTO(s, await KnowledgeNote.count({ where: { sourceId: s.id } })));
});

adminRoutes.delete('/sources/:id', async (req, res) => {
  const s = await findOr404(Source.findByPk(String(req.params.id)), 'No encontré esa fuente');
  await KnowledgeNote.destroy({ where: { sourceId: s.id } });
  await forgetSource(s.id);
  await s.destroy();
  ok(res, { deleted: true });
});

/** Claude lee la fuente y genera las notas (reemplaza las anteriores de esa fuente). */
adminRoutes.post('/sources/:id/process', async (req, res) => {
  const s = await findOr404(Source.findByPk(String(req.params.id)), 'No encontré esa fuente');
  const created = await extractSource(s);
  ok(res, { ...toSourceDTO(s, created), created });
});

/** Crea una fuente leyendo el texto público de un video o post (YouTube, Instagram o TikTok). */
adminRoutes.post('/sources/from-url', async (req, res) => {
  const { url } = z.object({ url: z.url('Pegá la URL del video o post') }).parse(req.body);
  let s: Source;
  try {
    s = await sourceFromUrl(url);
  } catch (err) {
    throw new HttpError(422, (err as Error).message);
  }
  ok(res, toSourceDTO(s, await KnowledgeNote.count({ where: { sourceId: s.id } })), 201);
});

adminRoutes.post('/sources/process-pending', async (_req, res) => {
  ok(res, { notes: await processPending(10) });
});

// ------------------------------------------------------------------ canales
const toChannelDTO = (c: Channel, sourceCount: number): ChannelDTO => ({
  id: c.id,
  platform: c.platform,
  handle: c.handle,
  name: c.name,
  active: c.active,
  lastSyncedAt: c.lastSyncedAt ? c.lastSyncedAt.toISOString() : null,
  lastResult: c.lastResult,
  lastError: c.lastError,
  sourceCount,
  reading: syncActivity().reading?.id === c.id,
});

adminRoutes.get('/channels', async (_req, res) => {
  const rows = await Channel.findAll({ order: newestFirst('createdAt') });
  const out: ChannelDTO[] = [];
  for (const c of rows) out.push(toChannelDTO(c, c.name ? await Source.count({ where: { channel: c.name } }) : 0));
  ok(res, out);
});

adminRoutes.post('/channels', async (req, res) => {
  const body = channelSchema.parse(req.body);
  if (await Channel.findOne({ where: { platform: body.platform, handle: body.handle } })) throw new HttpError(409, 'Ese canal ya está cargado');
  ok(res, toChannelDTO(await Channel.create(body), 0), 201);
});

adminRoutes.patch('/channels/:id', async (req, res) => {
  const c = await findOr404(Channel.findByPk(String(req.params.id)), 'No encontré ese canal');
  const body = channelSchema.parse(req.body);
  await c.update({ ...body, ...(body.handle !== c.handle ? { externalId: null, name: null } : {}) });
  ok(res, toChannelDTO(c, 0));
});

adminRoutes.delete('/channels/:id', async (req, res) => {
  const c = await findOr404(Channel.findByPk(String(req.params.id)), 'No encontré ese canal');
  await c.destroy();
  ok(res, { deleted: true });
});

/** Lee el canal ahora (sin esperar al ciclo automático) y procesa lo nuevo. */
adminRoutes.post('/channels/:id/sync', async (req, res) => {
  const c = await findOr404(Channel.findByPk(String(req.params.id)), 'No encontré ese canal');
  const result = await syncChannel(c);
  const notes = await processPending(5);
  ok(res, { ...result, notes, channel: toChannelDTO(c, c.name ? await Source.count({ where: { channel: c.name } }) : 0) });
});

adminRoutes.post('/channels/sync', async (_req, res) => {
  const result = await syncAll();
  if (!result) throw new HttpError(409, 'Ya hay una sincronización en curso');
  ok(res, result);
});

// -------------------------------------------------------------- conocimiento
/** Valor del filtro "Canal" de una nota: el canal de su fuente o "manual" si se cargó a mano. */
const MANUAL_NOTES = 'manual';
const noteChannel = (n: KnowledgeNote) => (n.sourceId ? (n.source?.channel ?? 'Sin canal') : MANUAL_NOTES);

/**
 * Notas paginadas con cursor ("Ver más"), las más nuevas primero. ?q busca por palabras, ?sourceId las de
 * una fuente y los filtros ?topic, ?brand y ?channel (varios valores separados por coma) achican la lista.
 * `facets` cuenta cada tema, marca y canal dentro de la fuente elegida (o de todas).
 */
adminRoutes.get('/notes', async (req, res) => {
  const page = pageParams(req.query);
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const sourceId = typeof req.query.sourceId === 'string' ? req.query.sourceId : null;
  const topic = listFilter(req.query, 'topic', NOTE_TOPICS);
  const brand = listFilter(req.query, 'brand');
  const channel = listFilter(req.query, 'channel');
  const bySource = sourceId ? { sourceId } : {};
  // Solo los campos de los filtros: alcanza para contar y para saber qué notas pasan
  const scope = await KnowledgeNote.findAll({
    where: bySource,
    attributes: ['id', 'topic', 'brands', 'sourceId', 'createdAt'],
    include: [{ model: Source, attributes: ['channel'] }],
    order: newestFirst('createdAt'),
  });
  const brands: Record<string, number> = {};
  for (const n of scope) for (const b of new Set(n.brands ?? [])) brands[b] = (brands[b] ?? 0) + 1;
  const facets = { topic: countBy(scope, (n) => n.topic), brand: brands, channel: countBy(scope, noteChannel) };
  const passes = (n: KnowledgeNote) =>
    (!topic.length || topic.includes(n.topic)) && (!brand.length || (n.brands ?? []).some((b) => brand.includes(b))) && (!channel.length || channel.includes(noteChannel(n)));
  if (q) {
    const hits = (await searchNotes(q, Infinity)).filter((n) => (!sourceId || n.sourceId === sourceId) && passes(n));
    return ok(res, { ...pageOf(hits.map(toNoteDTO), page), facets });
  }
  if (topic.length || brand.length || channel.length) {
    const ids = scope.filter(passes).map((n) => n.id);
    const shown = pageOf(ids, page);
    const rows = await KnowledgeNote.findAll({ where: { id: shown.items }, include: [{ model: Source, attributes: ['title'] }] });
    const byId = new Map(rows.map((r) => [r.id, r]));
    const items = shown.items.flatMap((id) => (byId.has(id) ? [toNoteDTO(byId.get(id)!)] : []));
    return ok(res, { ...shown, items, facets });
  }
  const rows = await KnowledgeNote.findAll({
    where: { [Op.and]: [bySource, afterWhere('createdAt', page.after)] },
    include: [{ model: Source, attributes: ['title'] }],
    order: newestFirst('createdAt'),
    limit: page.limit + 1,
  });
  ok(res, { ...toKeysetPage(rows, page, scope.length, 'createdAt', toNoteDTO), facets });
});

adminRoutes.post('/notes', async (req, res) => {
  const n = await KnowledgeNote.create({ ...noteSchema.parse(req.body), sourceId: null });
  indexLater(() => indexNote(n));
  ok(res, toNoteDTO(n), 201);
});

adminRoutes.patch('/notes/:id', async (req, res) => {
  const n = await findOr404(KnowledgeNote.findByPk(String(req.params.id), { include: [Source] }), 'No encontré esa nota');
  await n.update(noteSchema.parse(req.body));
  indexLater(() => indexNote(n));
  ok(res, toNoteDTO(n));
});

adminRoutes.delete('/notes/:id', async (req, res) => {
  const n = await findOr404(KnowledgeNote.findByPk(String(req.params.id)), 'No encontré esa nota');
  await forgetNote(n.id);
  await n.destroy();
  ok(res, { deleted: true });
});

/** Prueba la memoria tal como la consulta el experto (significado + palabras). */
adminRoutes.get('/memory/search', async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (q.length < 2) throw new HttpError(400, 'Escribí qué buscar');
  ok(res, await recall(q, 12));
});

adminRoutes.post('/memory/reindex', async (_req, res) => {
  ok(res, { chunks: await reindexAll() });
});

// --------------------------------------------------------- criterios experto
adminRoutes.get('/settings/expert', async (_req, res) => ok(res, await getExpertSettings()));

adminRoutes.put('/settings/expert', async (req, res) => {
  const body = z.object({ name: z.string().trim().min(2).max(60), criteria: z.string().trim().min(20, 'Escribí los criterios').max(8000) }).parse(req.body);
  await setSetting(EXPERT_NAME_KEY, body.name);
  await setSetting(EXPERT_CRITERIA_KEY, body.criteria);
  ok(res, body);
});

/** Criterio aprendido: resumen de todas las notas que va fijo en las instrucciones del experto. */
adminRoutes.get('/settings/expert/digest', async (_req, res) => ok(res, await getDigest()));

adminRoutes.post('/settings/expert/digest', async (_req, res) => {
  try {
    ok(res, await buildDigest());
  } catch (err) {
    throw new HttpError(400, (err as Error).message);
  }
});

// ------------------------------------------------------------ conversaciones
async function messageCounts(ids: string[]) {
  const counts = await ChatMessage.count({ where: { conversationId: ids }, group: ['conversationId'] });
  return new Map((counts as unknown as { conversationId: string; count: number }[]).map((c) => [c.conversationId, Number(c.count)]));
}

const toConversationRow = (c: Conversation, byId: Map<string, number>) => ({
  id: c.id,
  title: c.title,
  engine: c.engine,
  profile: c.profile,
  recommendedCount: c.recommendedWatchIds?.length ?? 0,
  messageCount: byId.get(c.id) ?? 0,
  updatedAt: (c.get('updatedAt') as Date).toISOString(),
});

const CONVERSATION_SORTS = ['updatedAt', 'title'] as const;

adminRoutes.get('/conversations', async (req, res) => {
  if (isTableQuery(req.query)) {
    // Tabla del admin: ?page, ?limit, ?sort, ?dir y ?q (busca en el título)
    const t = tableQuery(req.query, CONVERSATION_SORTS, { sort: 'updatedAt', dir: 'desc' });
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 200) : '';
    const { rows, count } = await Conversation.findAndCountAll({
      where: q ? containsText('title', q) : {},
      order: [[t.sort, t.dir], ['id', t.dir]],
      limit: t.limit,
      offset: t.offset,
    });
    const byId = await messageCounts(rows.map((r) => r.id));
    return ok(res, tablePage(rows.map((c) => toConversationRow(c, byId)), t, count));
  }
  const page = pageParams(req.query);
  // Por última actividad: cada mensaje nuevo actualiza updatedAt de la conversación
  const rows = await Conversation.findAll({ where: afterWhere('updatedAt', page.after), order: newestFirst('updatedAt'), limit: page.limit + 1 });
  const byId = await messageCounts(rows.map((r) => r.id));
  ok(res, toKeysetPage(rows, page, await Conversation.count(), 'updatedAt', (c) => toConversationRow(c, byId)));
});

adminRoutes.get('/conversations/:id', async (req, res) => {
  const c = await findOr404(Conversation.findByPk(String(req.params.id)), 'No encontré esa conversación');
  const messages = await ChatMessage.findAll({ where: { conversationId: c.id }, order: [['id', 'ASC']] });
  const watches = c.recommendedWatchIds?.length ? await Watch.findAll({ where: { id: c.recommendedWatchIds } }) : [];
  ok(res, {
    id: c.id,
    title: c.title,
    engine: c.engine,
    profile: c.profile,
    recommended: watches.map(toWatchDTO),
    messages: messages.map((m) => ({ id: m.id, role: m.role, content: m.content.replace(CARDS_MARK, '\n\n'), watchIds: m.watchIds, createdAt: (m.get('createdAt') as Date).toISOString() })),
  });
});
