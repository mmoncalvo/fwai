// YouTube por su vista pública: id del canal desde la página y la lista completa de videos desde la
// pestaña Videos (ytInitialData + páginas siguientes por youtubei/v1/browse, el mismo pedido que hace
// la web al bajar), con el feed RSS público como respaldo (sin clave de API). El contenido del video
// lo mira Gemini directamente desde su URL al procesar.
import { decodeEntities, fetchPublic, sleep, UA } from './http.js';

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

export interface ChannelVideo {
  videoId: string;
  title: string;
  /** Fecha exacta solo cuando viene del feed RSS; la pestaña Videos muestra fechas relativas. */
  publishedAt: string | null;
  /** null cuando hay que leerla de la página del video. */
  description: string | null;
}

/** Los últimos videos del canal desde el feed RSS público (trae hasta 15). */
export async function listYoutubeFeed(channelId: string): Promise<ChannelVideo[]> {
  const xml = await fetchPublic(`https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`, { accept: 'application/atom+xml,application/xml' });
  return [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(([, e]) => ({
    videoId: e.match(/<yt:videoId>([^<]+)<\/yt:videoId>/)?.[1] ?? '',
    title: decodeEntities(e.match(/<title>([^<]*)<\/title>/)?.[1] ?? ''),
    publishedAt: e.match(/<published>([^<]+)<\/published>/)?.[1]?.slice(0, 10) ?? null,
    description: decodeEntities(e.match(/<media:description>([\s\S]*?)<\/media:description>/)?.[1] ?? ''),
  })).filter((v) => v.videoId);
}

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => typeof v === 'object' && v !== null;

/** Lee el JSON que la página asigna a `var <name> = {...};` (ytInitialData) o a ytcfg.set({...}). */
function pageJson(html: string, name: string): Json | null {
  const at = html.search(new RegExp(`(?:var |window\\[")?${name}"?\\]?\\s*=\\s*\\{`));
  if (at < 0) return null;
  const start = html.indexOf('{', at);
  // Recorre llaves respetando strings para cortar exactamente donde termina el objeto.
  let depth = 0;
  let inString = false;
  for (let i = start; i < html.length; i++) {
    const ch = html[i];
    if (inString) {
      if (ch === '\\') i++;
      else if (ch === '"') inString = false;
    } else if (ch === '"') inString = true;
    else if (ch === '{') depth++;
    else if (ch === '}' && --depth === 0) {
      try {
        return JSON.parse(html.slice(start, i + 1)) as Json;
      } catch {
        return null;
      }
    }
  }
  return null;
}

const text = (v: unknown): string => {
  if (!isObj(v)) return typeof v === 'string' ? v : '';
  if (typeof v.simpleText === 'string') return v.simpleText;
  if (typeof v.content === 'string') return v.content;
  if (Array.isArray(v.runs)) return v.runs.map((r) => (isObj(r) && typeof r.text === 'string' ? r.text : '')).join('');
  return '';
};

/**
 * Saca los videos y el token de la página siguiente de un trozo de la respuesta. Recorre el árbol
 * buscando las piezas conocidas (videoRenderer y el formato nuevo lockupViewModel) en lugar de seguir
 * una ruta fija, porque YouTube cambia el anidado seguido. El token sale solo de continuationItemRenderer:
 * los chips de orden (Recientes, Populares) también traen tokens y no hay que seguirlos.
 */
export function parseVideoGrid(root: unknown): { videos: ChannelVideo[]; continuation: string | null } {
  const videos: ChannelVideo[] = [];
  const seen = new Set<string>();
  let continuation: string | null = null;
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!isObj(node)) return;
    const vr = node.videoRenderer;
    if (isObj(vr) && typeof vr.videoId === 'string') {
      if (!seen.has(vr.videoId)) {
        seen.add(vr.videoId);
        videos.push({ videoId: vr.videoId, title: text(vr.title), publishedAt: null, description: null });
      }
      return;
    }
    const lv = node.lockupViewModel;
    if (isObj(lv) && typeof lv.contentId === 'string' && (lv.contentType === undefined || lv.contentType === 'LOCKUP_CONTENT_TYPE_VIDEO')) {
      if (/^[\w-]{11}$/.test(lv.contentId) && !seen.has(lv.contentId)) {
        seen.add(lv.contentId);
        const md = isObj(lv.metadata) && isObj(lv.metadata.lockupMetadataViewModel) ? lv.metadata.lockupMetadataViewModel : {};
        videos.push({ videoId: lv.contentId, title: text(md.title), publishedAt: null, description: null });
      }
      return;
    }
    const cir = node.continuationItemRenderer;
    if (isObj(cir)) {
      const token = JSON.stringify(cir).match(/"continuationCommand":\{"token":"([^"]+)"/)?.[1];
      if (token && !continuation) continuation = token;
      return;
    }
    for (const value of Object.values(node)) walk(value);
  };
  walk(root);
  return { videos, continuation };
}

/** La pestaña elegida (Videos) de ytInitialData, para no levantar videos de otras secciones. */
function selectedTab(data: Json): unknown {
  const tabs = (data.contents as Json | undefined)?.twoColumnBrowseResultsRenderer as Json | undefined;
  const list = Array.isArray(tabs?.tabs) ? tabs.tabs : [];
  for (const t of list) {
    const r = isObj(t) ? (t.tabRenderer ?? t.expandableTabRenderer) : null;
    if (isObj(r) && r.selected) return r.content;
  }
  return data.contents ?? data;
}

/** Los chips de orden de la pestaña Videos (Recientes, Populares, Más antiguos) con su token. */
export function parseSortChips(root: unknown): { label: string; token: string }[] {
  const chips: { label: string; token: string }[] = [];
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!isObj(node)) return;
    const chip = node.chipCloudChipRenderer ?? node.chipViewModel;
    if (isObj(chip)) {
      const token = JSON.stringify(chip).match(/"continuationCommand":\{"token":"([^"]+)"/)?.[1];
      if (token) chips.push({ label: text(chip.text), token });
      return;
    }
    for (const value of Object.values(node)) walk(value);
  };
  walk(root);
  return chips;
}

export type VideoSort = 'popular' | 'latest';

/**
 * Los videos del canal, de a una página por vez (unos 30): por defecto de los más vistos a los menos vistos
 * (chip "Populares"); con sort 'latest', de los más nuevos a los más viejos. Sigue paginando mientras quien
 * la usa siga pidiendo, así puede cortar cuando ya tiene los que necesita.
 */
export async function* youtubeVideoPages(channelId: string, opts: { sort?: VideoSort; maxPages?: number; pauseMs?: number } = {}): AsyncGenerator<ChannelVideo[]> {
  const maxPages = opts.maxPages ?? 200;
  const pauseMs = opts.pauseMs ?? 800;
  const html = await fetchPublic(`https://www.youtube.com/channel/${channelId}/videos`);
  const data = pageJson(html, 'ytInitialData');
  if (!data) throw new Error('YouTube no devolvió la lista de videos del canal');
  const apiKey = html.match(/"INNERTUBE_API_KEY":"([^"]+)"/)?.[1];
  const clientVersion = html.match(/"INNERTUBE_CONTEXT_CLIENT_VERSION":"([^"]+)"/)?.[1] ?? html.match(/"clientVersion":"([\d.]+)"/)?.[1];
  const visitorData = html.match(/"VISITOR_DATA":"([^"]+)"/)?.[1];

  // El mismo pedido que hace la web al bajar o al tocar un chip de orden.
  const browse = async (continuation: string) => {
    await sleep(pauseMs);
    const res = await fetch(`https://www.youtube.com/youtubei/v1/browse?prettyPrint=false${apiKey ? `&key=${apiKey}` : ''}`, {
      method: 'POST',
      headers: {
        'User-Agent': UA,
        'Content-Type': 'application/json',
        'Accept-Language': 'es-419,es;q=0.9,en;q=0.8',
        Cookie: 'CONSENT=YES+cb; SOCS=CAI',
        Origin: 'https://www.youtube.com',
        Referer: `https://www.youtube.com/channel/${channelId}/videos`,
        'X-Youtube-Client-Name': '1',
        'X-Youtube-Client-Version': clientVersion!,
        ...(visitorData ? { 'X-Goog-Visitor-Id': visitorData } : {}),
      },
      body: JSON.stringify({
        context: { client: { clientName: 'WEB', clientVersion, hl: 'es-419', gl: 'AR', ...(visitorData ? { visitorData } : {}) } },
        continuation,
      }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) throw new Error(`YouTube respondió ${res.status} al pedir más videos`);
    const json = (await res.json()) as Json;
    return parseVideoGrid(json.onResponseReceivedActions ?? json.onResponseReceivedEndpoints ?? json);
  };

  const tab = selectedTab(data);
  let page = parseVideoGrid(tab);
  if (!page.videos.length && !page.continuation) throw new Error('No encontré videos en la pestaña Videos del canal');
  if ((opts.sort ?? 'popular') === 'popular') {
    const chips = parseSortChips(tab);
    // El chip se busca por su texto y, si cambió, por su lugar (Recientes, Populares, Más antiguos).
    const popular = chips.find((c) => /popular|vistos/i.test(c.label)) ?? (chips.length === 3 ? chips[1] : undefined);
    if (!popular || !clientVersion) throw new Error('No encontré el orden por más vistos en la pestaña Videos');
    page = await browse(popular.token);
    if (!page.videos.length) throw new Error('YouTube no devolvió los videos más vistos del canal');
  }
  for (let n = 1; ; n++) {
    if (page.videos.length) yield page.videos;
    if (!page.continuation || n >= maxPages || !clientVersion) return;
    page = await browse(page.continuation);
  }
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
