// Sincronización de canales: lee las vistas públicas, crea fuentes nuevas y las procesa con la IA.
import { Op } from 'sequelize';
import { Channel, Source } from '../models/index.js';
import type { SourceKind, SyncActivity } from '../../shared/knowledge.js';
import { extractSource } from './expert/extract.js';
import { refreshDigestIfStale } from './expert/learning.js';
import { currentEngine } from './expert/index.js';
import { sleep } from './scrape/http.js';
import { indexLater, indexSource } from './memory.js';
import { instagramPost, socialDate, socialProfile, tiktokVideo } from './scrape/social.js';
import { config } from '../config.js';
import { liveEvents } from './events.js';
import { listYoutubeFeed, resolveYoutubeChannel, youtubePublishDate, youtubeVideo, youtubeVideoId, youtubeVideoPages, type ChannelVideo, type ScrapedItem, type VideoSort } from './scrape/youtube.js';

async function saveItems(kind: SourceKind, channelName: string | null, items: ScrapedItem[]) {
  let created = 0;
  for (const item of items) {
    if (await Source.findOne({ where: { url: item.url } })) continue;
    const source = await Source.create({ kind, title: item.title.slice(0, 200), channel: channelName, url: item.url, publishedAt: item.publishedAt, content: item.content.slice(0, 200_000) });
    indexLater(() => indexSource(source));
    created++;
  }
  return created;
}

/**
 * Lo que está haciendo ahora la sincronización, para que el admin lo muestre en vivo: el canal que se
 * está leyendo y cuántas fuentes de la tanda ya procesó la IA. Vive en memoria (un solo proceso).
 */
const activity: Omit<SyncActivity, 'running' | 'all'> = { reading: null, processing: null };

export function syncActivity(): SyncActivity {
  return {
    running: running || activity.reading !== null || activity.processing !== null,
    all: running,
    reading: activity.reading && { ...activity.reading },
    processing: activity.processing && { ...activity.processing },
  };
}

/** Avisa en vivo cada cambio de la actividad (lo muestran Fuentes y Canales). */
const activityChanged = () => liveEvents.publish('sync.activity', syncActivity());

const watchUrl = (videoId: string) => `https://www.youtube.com/watch?v=${videoId}`;

async function unknownVideos(videos: ChannelVideo[]) {
  const known = new Set((await Source.findAll({ where: { url: { [Op.in]: videos.map((v) => watchUrl(v.videoId)) } }, attributes: ['url'] })).map((s) => s.url));
  return videos.filter((v) => !known.has(watchUrl(v.videoId)));
}

/** De una pestaña del canal, los que todavía no son fuentes entre sus primeros `limit` (como mucho `want` + 1). */
async function pickFromTab(channelId: string, tab: 'videos' | 'shorts', limit: number, want: number, sort: VideoSort) {
  const picked: ChannelVideo[] = [];
  let scanned = 0;
  if (limit <= 0 || want <= 0) return picked;
  for await (const page of youtubeVideoPages(channelId, { tab, sort })) {
    const top = page.slice(0, limit - scanned);
    scanned += top.length;
    picked.push(...(await unknownVideos(top)));
    if (scanned >= limit || picked.length > want) break;
  }
  return picked;
}

/**
 * Videos y Shorts del canal que todavía no son fuentes, tomados de los primeros `videos` y `shorts`
 * de cada pestaña en el orden elegido (por defecto, los más vistos) y como mucho `batch` por lectura
 * (primero los videos), para no cargarle cientos de golpe a la capa gratuita de Gemini. Así un canal
 * de miles de videos no se recorre entero. Si la pestaña Videos falla, usa el feed RSS (los últimos 15).
 */
export async function newYoutubeVideos(channelId: string, opts: { videos: number; shorts: number; batch: number; sort: VideoSort }): Promise<{ videos: ChannelVideo[]; note: string | null }> {
  const notes: string[] = [];
  let picked: ChannelVideo[];
  try {
    picked = await pickFromTab(channelId, 'videos', opts.videos, opts.batch, opts.sort);
  } catch (err) {
    console.warn(`[sync] pestaña Videos de ${channelId} no disponible, uso el feed RSS:`, (err as Error).message);
    picked = (await unknownVideos(await listYoutubeFeed(channelId))).map((v) => ({ ...v, kind: 'video' as const }));
    notes.push('De los videos largos solo se leyeron los últimos 15 (feed RSS)');
  }
  try {
    picked.push(...(await pickFromTab(channelId, 'shorts', opts.shorts, opts.batch - picked.length, opts.sort)));
  } catch (err) {
    notes.push(`No se pudieron leer los Shorts: ${(err as Error).message}`);
  }
  if (picked.length > opts.batch) notes.push(`Quedan más: se traen ${opts.batch} por lectura`);
  return { videos: picked.slice(0, opts.batch), note: notes.join('. ') || null };
}

export async function syncChannel(channel: Channel) {
  activity.reading = { id: channel.id, name: channel.name ?? channel.handle };
  activityChanged();
  try {
    let created = 0;
    let note: string | null = null;
    if (channel.platform === 'youtube') {
      if (!channel.externalId) {
        const resolved = await resolveYoutubeChannel(channel.handle);
        await channel.update({ externalId: resolved.id, name: channel.name ?? resolved.name });
      }
      const found = await newYoutubeVideos(channel.externalId!, { videos: config.youtube.videosPerChannel, shorts: config.youtube.shortsPerChannel, batch: config.youtube.newPerSync, sort: config.youtube.sort });
      note = found.note;
      // El feed RSS trae la fecha exacta de los últimos 15: sirve si la página de alguno no la muestra.
      const feedDates = new Map<string, string>();
      if (found.videos.some((v) => !v.publishedAt || v.publishedApprox)) {
        try {
          for (const f of await listYoutubeFeed(channel.externalId!)) if (f.publishedAt) feedDates.set(f.videoId, f.publishedAt);
        } catch {
          // Sin feed quedan la fecha de la página o la aproximada del listado.
        }
      }
      const items: ScrapedItem[] = [];
      for (const listed of found.videos) {
        const exact = feedDates.get(listed.videoId);
        const v = exact ? { ...listed, publishedAt: exact, publishedApprox: false } : listed;
        // Se lee la página de cada uno (descripción completa, vistas, duración); si no responde, quedan
        // los datos del listado y Gemini igual mira el video al procesar.
        items.push(await youtubeVideo(v.videoId, { ...v, title: v.title || v.videoId }));
        await sleep(1000);
      }
      created = await saveItems('youtube', channel.name, items);
    } else {
      const known = new Set((await Source.findAll({ where: { kind: channel.platform }, attributes: ['url'] })).map((s) => s.url ?? ''));
      const result = await socialProfile(channel.platform, channel.handle, known);
      if (!channel.name && result.name) await channel.update({ name: result.name.slice(0, 120) });
      created = await saveItems(channel.platform, channel.name ?? channel.handle, result.items);
      note = result.note ?? (result.errors.length ? `${result.errors.length} posts no se pudieron leer` : null);
    }
    const lastResult = `${created} ${created === 1 ? 'fuente nueva' : 'fuentes nuevas'}${note ? `. ${note}` : ''}`;
    await channel.update({ lastSyncedAt: new Date(), lastResult, lastError: null });
    return { created, note };
  } catch (err) {
    await channel.update({ lastSyncedAt: new Date(), lastError: (err as Error).message });
    return { created: 0, note: (err as Error).message };
  } finally {
    activity.reading = null;
    activityChanged();
  }
}

/** Crea una fuente desde la URL de un video o post, leyendo su texto público. */
export async function sourceFromUrl(url: string) {
  const videoId = youtubeVideoId(url);
  const [kind, item]: [SourceKind, ScrapedItem] = videoId
    ? ['youtube', await youtubeVideo(videoId, /\/shorts\//.test(url) ? { kind: 'short' } : undefined)]
    : /instagram\.com/.test(url)
      ? ['instagram', await instagramPost(url)]
      : /tiktok\.com/.test(url)
        ? ['tiktok', await tiktokVideo(url)]
        : (() => {
            throw new Error('Por ahora se leen URLs de YouTube, Instagram y TikTok');
          })();
  const existing = await Source.findOne({ where: { url: item.url } });
  if (existing) return existing;
  const source = await Source.create({ kind, title: item.title.slice(0, 200), channel: null, url: item.url, publishedAt: item.publishedAt, content: item.content });
  indexLater(() => indexSource(source));
  return source;
}

/** Procesa con la IA las fuentes pendientes, de a una y con pausa para respetar los límites gratuitos. */
export async function processPending(max = 20) {
  if (currentEngine() === 'demo') return 0;
  // También se reintentan las que fallaron solo porque Gemini estaba saturado o sin cupo.
  const pending = await Source.findAll({
    where: { [Op.or]: [{ status: 'pending' }, { status: 'error', error: { [Op.or]: [{ [Op.like]: '%saturado%' }, { [Op.like]: '%límite gratuito%' }] } }] },
    order: [['createdAt', 'ASC']],
    limit: max,
  });
  if (!pending.length) return 0;
  // Si ya hay otra tanda en curso (por ejemplo la automática), se suman al progreso a la vista.
  const progress = activity.processing ?? { done: 0, total: 0 };
  progress.total += pending.length;
  activity.processing = progress;
  activityChanged();
  let notes = 0;
  let handled = 0;
  try {
    for (const [i, s] of pending.entries()) {
      progress.current = s.title;
      activityChanged();
      notes += await extractSource(s);
      progress.done++;
      handled++;
      if (i < pending.length - 1) await sleep(4000);
    }
  } finally {
    // Si la tanda se cortó, lo que faltaba deja de contar; cuando no queda nada en curso se borra el progreso.
    progress.total -= pending.length - handled;
    progress.current = null;
    if (progress.done >= progress.total) activity.processing = null;
    activityChanged();
  }
  return notes;
}

/**
 * Completa la fecha de publicación de las fuentes que no la tienen: en YouTube la lee de la página del
 * video (de a pocas y con pausa) y en TikTok e Instagram la saca del id del enlace, sin pedir nada.
 */
export async function backfillPublishedDates(opts: { limit?: number; concurrency?: number; pauseMs?: number } = {}) {
  const sources = await Source.findAll({
    where: { publishedAt: null, url: { [Op.ne]: null } },
    order: [['createdAt', 'DESC']],
    ...(opts.limit ? { limit: opts.limit } : {}),
  });
  let filled = 0;
  let failed = 0;
  const queue = [...sources];
  const worker = async () => {
    for (let s = queue.shift(); s; s = queue.shift()) {
      const videoId = s.kind === 'youtube' ? youtubeVideoId(s.url!) : null;
      let date: string | null = null;
      try {
        date = videoId ? await youtubePublishDate(videoId) : socialDate(s.url!);
      } catch {
        failed++;
      }
      if (date) {
        await s.update({ publishedAt: date });
        filled++;
      }
      if (videoId) await sleep(opts.pauseMs ?? 1000);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, opts.concurrency ?? 2) }, worker));
  return { checked: sources.length, filled, failed };
}

let running = false;

export async function syncAll() {
  if (running) return null;
  running = true;
  activityChanged();
  try {
    const channels = await Channel.findAll({ where: { active: true } });
    // De paso se completan de a poco las fechas que faltan en fuentes ya guardadas.
    try {
      const dates = await backfillPublishedDates({ limit: 30 });
      if (dates.filled) console.log(`[sync] ${dates.filled} fechas de publicación completadas`);
    } catch (err) {
      console.warn('[sync] no se pudieron completar fechas:', (err as Error).message);
    }
    let created = 0;
    for (const c of channels) created += (await syncChannel(c)).created;
    const notes = await processPending();
    // Con notas nuevas se actualiza el criterio experto (como mucho cada 6 h).
    await refreshDigestIfStale();
    console.log(`[sync] ${channels.length} canales, ${created} fuentes nuevas, ${notes} notas`);
    return { channels: channels.length, created, notes };
  } finally {
    running = false;
    activityChanged();
  }
}

/**
 * Corre syncAll cada N minutos mientras el servidor esté levantado. La próxima lectura se agenda recién
 * cuando termina la anterior, así nunca se pisan aunque una tarde más que el intervalo; y si justo hay
 * una lectura manual en curso, `syncAll` la saltea.
 */
export function startSyncSchedule(minutes: number) {
  if (!minutes || minutes <= 0) return;
  const schedule = (delay: number) => setTimeout(run, delay).unref();
  const run = async () => {
    try {
      await syncAll();
    } catch (err) {
      console.error('[sync]', err);
    } finally {
      schedule(minutes * 60_000);
    }
  };
  schedule(60_000);
  console.log(`[sync] canales cada ${minutes} min`);
}
