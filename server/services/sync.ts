// Sincronización de canales: lee las vistas públicas, crea fuentes nuevas y las procesa con la IA.
import { Op } from 'sequelize';
import { Channel, Source } from '../models/index.js';
import type { SourceKind } from '../../shared/knowledge.js';
import { extractSource } from './expert/extract.js';
import { refreshDigestIfStale } from './expert/learning.js';
import { currentEngine } from './expert/index.js';
import { sleep } from './scrape/http.js';
import { indexLater, indexSource } from './memory.js';
import { instagramPost, socialProfile, tiktokVideo } from './scrape/social.js';
import { listYoutubeVideos, resolveYoutubeChannel, youtubeVideo, youtubeVideoId, type ScrapedItem } from './scrape/youtube.js';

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

export async function syncChannel(channel: Channel) {
  try {
    let created = 0;
    let note: string | null = null;
    if (channel.platform === 'youtube') {
      if (!channel.externalId) {
        const resolved = await resolveYoutubeChannel(channel.handle);
        await channel.update({ externalId: resolved.id, name: channel.name ?? resolved.name });
      }
      const videos = await listYoutubeVideos(channel.externalId!);
      const known = new Set((await Source.findAll({ where: { url: { [Op.in]: videos.map((v) => `https://www.youtube.com/watch?v=${v.videoId}`) } }, attributes: ['url'] })).map((s) => s.url));
      const items: ScrapedItem[] = [];
      for (const v of videos.filter((v) => !known.has(`https://www.youtube.com/watch?v=${v.videoId}`))) {
        items.push(await youtubeVideo(v.videoId, v));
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
    // Con notas nuevas se actualiza el criterio experto (como mucho cada 6 h).
    await refreshDigestIfStale();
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
