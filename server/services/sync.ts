// Sincronización de canales: lee las vistas públicas, crea fuentes nuevas y las procesa con la IA.
import { Op } from 'sequelize';
import { Channel, Source } from '../models/index.js';
import type { SourceKind } from '../../shared/knowledge.js';
import { extractSource } from './expert/extract.js';
import { currentEngine } from './expert/index.js';
import { sleep } from './scrape/http.js';
import { indexLater, indexSource } from './memory.js';
import { instagramPost, socialProfile, tiktokVideo } from './scrape/social.js';
import { config } from '../config.js';
import { listYoutubeFeed, resolveYoutubeChannel, youtubeVideo, youtubeVideoId, youtubeVideoPages, type ChannelVideo, type ScrapedItem, type VideoSort } from './scrape/youtube.js';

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

const watchUrl = (videoId: string) => `https://www.youtube.com/watch?v=${videoId}`;

async function unknownVideos(videos: ChannelVideo[]) {
  const known = new Set((await Source.findAll({ where: { url: { [Op.in]: videos.map((v) => watchUrl(v.videoId)) } }, attributes: ['url'] })).map((s) => s.url));
  return videos.filter((v) => !known.has(watchUrl(v.videoId)));
}

/**
 * Videos del canal que todavía no son fuentes, tomados de los primeros `limit` del canal en el orden
 * elegido (por defecto, los más vistos) y como mucho `batch` por lectura, para no cargarle cientos de
 * videos de golpe a la capa gratuita de Gemini. Así un canal de miles de videos no se recorre entero.
 * Si la pestaña Videos falla, usa el feed RSS (solo los últimos 15).
 */
export async function newYoutubeVideos(channelId: string, opts: { limit: number; batch: number; sort: VideoSort }): Promise<{ videos: ChannelVideo[]; note: string | null }> {
  const picked: ChannelVideo[] = [];
  let scanned = 0;
  try {
    for await (const page of youtubeVideoPages(channelId, { sort: opts.sort })) {
      const top = page.slice(0, opts.limit - scanned);
      scanned += top.length;
      picked.push(...(await unknownVideos(top)));
      if (scanned >= opts.limit || picked.length > opts.batch) break;
    }
  } catch (err) {
    if (picked.length) return { videos: picked.slice(0, opts.batch), note: `La lista de videos se cortó: ${(err as Error).message}` };
    console.warn(`[sync] lista de videos de ${channelId} no disponible, uso el feed RSS:`, (err as Error).message);
    const fresh = (await unknownVideos(await listYoutubeFeed(channelId))).slice(0, opts.batch);
    return { videos: fresh, note: 'Solo se leyeron los últimos 15 videos (feed RSS)' };
  }
  // Del feed RSS se aprovechan fecha y descripción de los videos recientes, sin abrir su página.
  const feed = await listYoutubeFeed(channelId).catch(() => [] as ChannelVideo[]);
  const byId = new Map(feed.map((v) => [v.videoId, v]));
  const videos = picked.slice(0, opts.batch).map((v) => byId.get(v.videoId) ?? v);
  return { videos, note: picked.length > opts.batch ? `Quedan más videos: se traen ${opts.batch} por lectura` : null };
}

export async function syncChannel(channel: Channel) {
  try {
    let created = 0;
    let note: string | null = null;
    if (channel.platform === 'youtube') {
      if (!channel.externalId) {
        const resolved = await resolveYoutubeChannel(channel.handle);
        await channel.update({ externalId: resolved.id, name: channel.name ?? resolved.name });
      }
      const found = await newYoutubeVideos(channel.externalId!, { limit: config.youtube.videosPerChannel, batch: config.youtube.newPerSync, sort: config.youtube.sort });
      note = found.note;
      const items: ScrapedItem[] = [];
      for (const v of found.videos) {
        // Del feed RSS ya vienen fecha y descripción; si no, se leen de la página del video.
        const fromFeed = v.description !== null ? { title: v.title, description: v.description, publishedAt: v.publishedAt } : undefined;
        // Si la página del video no responde, igual queda la fuente con su título: Gemini mira el video al procesar.
        items.push(await youtubeVideo(v.videoId, fromFeed).catch(() => youtubeVideo(v.videoId, { title: v.title || v.videoId, description: '', publishedAt: null })));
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
  }
}

/** Crea una fuente desde la URL de un video o post, leyendo su texto público. */
export async function sourceFromUrl(url: string) {
  const videoId = youtubeVideoId(url);
  const [kind, item]: [SourceKind, ScrapedItem] = videoId
    ? ['youtube', await youtubeVideo(videoId)]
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
  let notes = 0;
  for (const s of pending) {
    notes += await extractSource(s);
    await sleep(4000);
  }
  return notes;
}

let running = false;

export async function syncAll() {
  if (running) return null;
  running = true;
  try {
    const channels = await Channel.findAll({ where: { active: true } });
    let created = 0;
    for (const c of channels) created += (await syncChannel(c)).created;
    const notes = await processPending();
    console.log(`[sync] ${channels.length} canales, ${created} fuentes nuevas, ${notes} notas`);
    return { channels: channels.length, created, notes };
  } finally {
    running = false;
  }
}

/** Corre syncAll cada N horas mientras el servidor esté levantado. */
export function startSyncSchedule(hours: number) {
  if (!hours || hours <= 0) return;
  const run = () => void syncAll().catch((err) => console.error('[sync]', err));
  setTimeout(run, 60_000);
  setInterval(run, hours * 3_600_000).unref();
  console.log(`[sync] canales cada ${hours} h`);
}
