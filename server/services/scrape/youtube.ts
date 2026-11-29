// YouTube por su vista pública: id del canal desde la página y videos desde el feed RSS público
// (sin clave de API). El contenido del video lo mira Gemini directamente desde su URL al procesar.
import { decodeEntities, fetchPublic } from './http.js';

export interface ScrapedItem {
  url: string;
  title: string;
  publishedAt: string | null;
  content: string;
}

export async function resolveYoutubeChannel(handle: string): Promise<{ id: string; name: string | null }> {
  const direct = handle.match(/UC[\w-]{22}/)?.[0];
  const url = direct
    ? `https://www.youtube.com/channel/${direct}`
    : /^https?:\/\//.test(handle)
      ? handle
      : `https://www.youtube.com/${handle.startsWith('@') ? handle : `@${handle}`}`;
  const html = await fetchPublic(url);
  const id = direct ?? html.match(/"(?:channelId|externalId)":"(UC[\w-]{22})"/)?.[1] ?? html.match(/channel\/(UC[\w-]{22})/)?.[1];
  if (!id) throw new Error('No encontré el canal en YouTube');
  const name = html.match(/<meta property="og:title" content="([^"]+)"/)?.[1];
  return { id, name: name ? decodeEntities(name) : null };
}

/** Los últimos videos del canal (el feed público trae hasta 15). */
export async function listYoutubeVideos(channelId: string) {
  const xml = await fetchPublic(`https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`, { accept: 'application/atom+xml,application/xml' });
  return [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(([, e]) => ({
    videoId: e.match(/<yt:videoId>([^<]+)<\/yt:videoId>/)?.[1] ?? '',
    title: decodeEntities(e.match(/<title>([^<]*)<\/title>/)?.[1] ?? ''),
    publishedAt: e.match(/<published>([^<]+)<\/published>/)?.[1]?.slice(0, 10) ?? null,
    description: decodeEntities(e.match(/<media:description>([\s\S]*?)<\/media:description>/)?.[1] ?? ''),
  })).filter((v) => v.videoId);
}

export async function youtubeVideo(videoId: string, fallback?: { title: string; description: string; publishedAt: string | null }): Promise<ScrapedItem> {
  let title = fallback?.title ?? '';
  let description = fallback?.description ?? '';
  let publishedAt = fallback?.publishedAt ?? null;
  if (!fallback) {
    const html = await fetchPublic(`https://www.youtube.com/watch?v=${videoId}`);
    const meta = (k: string) => html.match(new RegExp(`<meta (?:name|property)="${k}" content="([^"]*)"`))?.[1];
    title = decodeEntities(meta('og:title') ?? meta('title') ?? videoId);
    description = decodeEntities(meta('og:description') ?? '');
    publishedAt = html.match(/"uploadDate":"(\d{4}-\d{2}-\d{2})/)?.[1] ?? null;
  }
  const content = description ? `Descripción del video:\n${description}` : '';
  return { url: `https://www.youtube.com/watch?v=${videoId}`, title, publishedAt, content: content || title };
}

export const youtubeVideoId = (url: string) => url.match(/(?:v=|youtu\.be\/|shorts\/)([\w-]{11})/)?.[1] ?? null;
