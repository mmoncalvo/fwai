// YouTube por su vista pública: id del canal desde la página y la lista de videos y Shorts desde sus
// pestañas (ytInitialData + páginas siguientes por youtubei/v1/browse, el mismo pedido que hace la web
// al bajar), con el feed RSS público como respaldo (sin clave de API). De cada video se lee su página
// (descripción completa, vistas, duración, palabras clave) y el video en sí lo mira Gemini al procesar.
import { decodeEntities, fetchPublic, sleep, UA } from './http.js';

export interface ScrapedItem {
  url: string;
  title: string;
  publishedAt: string | null;
  /** true si la fecha salió del texto relativo del listado ("hace 3 años") y no de la página del video. */
  publishedApprox?: boolean;
  content: string;
}

const UNITS: [RegExp, 's' | 'min' | 'h' | 'd' | 'w' | 'mo' | 'y'][] = [
  [/^(segundos?|seconds?|secs?)$/, 's'],
  [/^(minutos?|minutes?|mins?)$/, 'min'],
  [/^(horas?|hours?|hrs?)$/, 'h'],
  [/^(d[ií]as?|days?)$/, 'd'],
  [/^(semanas?|weeks?)$/, 'w'],
  [/^(mes|meses|months?)$/, 'mo'],
  [/^(a[ñn]os?|years?)$/, 'y'],
];

/**
 * Fecha aproximada (AAAA-MM-DD) desde el texto relativo que muestra YouTube en los listados, en español
 * o inglés: "hace 3 años", "Emitido hace 2 semanas", "Streamed 1 month ago", "hace un día". Sin "hace"
 * ni "ago" devuelve null, para no confundir otros textos con números.
 */
export function relativeDate(value: string | null | undefined, now = new Date()): string | null {
  if (!value) return null;
  const t = value.toLowerCase().normalize('NFC');
  const m = t.match(/\bhace\s+(\d+|una?)\s+([a-zñí]+)/) ?? t.match(/(\d+|an?|one)\s+([a-z]+)\s+ago\b/);
  if (!m) return null;
  const n = /^\d+$/.test(m[1]) ? Number(m[1]) : 1;
  const unit = UNITS.find(([re]) => re.test(m[2]))?.[1];
  if (!unit) return null;
  const d = new Date(now.getTime());
  if (unit === 'y') d.setUTCFullYear(d.getUTCFullYear() - n);
  else if (unit === 'mo') d.setUTCMonth(d.getUTCMonth() - n);
  else d.setTime(d.getTime() - n * { s: 1e3, min: 6e4, h: 36e5, d: 864e5, w: 6048e5 }[unit]);
  return d.toISOString().slice(0, 10);
}

/** Fecha exacta de publicación desde la página del video (microformat, JSON o metadatos de la página). */
export function watchPageDate(html: string, player?: Json | null): string | null {
  const micro = isObj(player?.microformat) && isObj(player.microformat.playerMicroformatRenderer) ? player.microformat.playerMicroformatRenderer : {};
  const fromMicro = [micro.publishDate, micro.uploadDate].find((v): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v));
  return (
    fromMicro?.slice(0, 10) ??
    html.match(/"(?:publishDate|uploadDate)":"(\d{4}-\d{2}-\d{2})/)?.[1] ??
    html.match(/itemprop="(?:datePublished|uploadDate)" content="(\d{4}-\d{2}-\d{2})/)?.[1] ??
    null
  );
}

/** Solo la fecha exacta de un video, leyendo su página pública (para completar fuentes viejas). */
export async function youtubePublishDate(videoId: string): Promise<string | null> {
  const html = await fetchPublic(`https://www.youtube.com/watch?v=${videoId}`);
  return watchPageDate(html, pageJson(html, 'ytInitialPlayerResponse'));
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
  /** Exacta cuando viene del feed RSS; en la pestaña Videos, aproximada desde el texto relativo ("hace 3 años"). */
  publishedAt: string | null;
  publishedApprox?: boolean;
  /** null cuando hay que leerla de la página del video. */
  description: string | null;
  kind?: VideoKind;
  /** Lo que muestra la grilla, como texto ("1,2 M de vistas", "12:34"). */
  views?: string | null;
  duration?: string | null;
}

export type VideoKind = 'video' | 'short';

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

/** Todos los textos ("content" o "text") de un trozo del árbol, en orden. */
const strings = (node: unknown): string[] => {
  if (Array.isArray(node)) return node.flatMap(strings);
  if (!isObj(node)) return [];
  return Object.entries(node).flatMap(([k, v]) => ((k === 'content' || k === 'text') && typeof v === 'string' ? [v] : strings(v)));
};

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
const approx = (label: string | null) => {
  const publishedAt = relativeDate(label);
  return publishedAt ? { publishedAt, publishedApprox: true } : { publishedAt: null };
};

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
        videos.push({ videoId: vr.videoId, title: text(vr.title), ...approx(text(vr.publishedTimeText)), description: null, kind: 'video', views: text(vr.viewCountText) || null, duration: text(vr.lengthText) || null });
      }
      return;
    }
    const lv = node.lockupViewModel;
    if (isObj(lv) && typeof lv.contentId === 'string' && (lv.contentType === undefined || lv.contentType === 'LOCKUP_CONTENT_TYPE_VIDEO')) {
      if (/^[\w-]{11}$/.test(lv.contentId) && !seen.has(lv.contentId)) {
        seen.add(lv.contentId);
        const md = isObj(lv.metadata) && isObj(lv.metadata.lockupMetadataViewModel) ? lv.metadata.lockupMetadataViewModel : {};
        const parts = strings(md.metadata);
        const duration = strings(lv.contentImage).find((t) => /^\d+(:\d{2}){1,2}$/.test(t)) ?? null;
        videos.push({ videoId: lv.contentId, title: text(md.title), ...approx(parts.find((t) => relativeDate(t)) ?? null), description: null, kind: 'video', views: parts.find((t) => /vista|view/i.test(t)) ?? null, duration });
      }
      return;
    }
    // Shorts: formato nuevo (shortsLockupViewModel) y viejo (reelItemRenderer).
    const sl = node.shortsLockupViewModel;
    if (isObj(sl)) {
      const id = JSON.stringify(sl.onTap ?? sl).match(/"videoId":"([\w-]{11})"/)?.[1] ?? (typeof sl.entityId === 'string' ? sl.entityId.match(/([\w-]{11})$/)?.[1] : undefined);
      if (id && !seen.has(id)) {
        seen.add(id);
        const om = isObj(sl.overlayMetadata) ? sl.overlayMetadata : {};
        videos.push({ videoId: id, title: text(om.primaryText) || text(sl.accessibilityText), publishedAt: null, description: null, kind: 'short', views: text(om.secondaryText) || null, duration: null });
      }
      return;
    }
    const ri = node.reelItemRenderer;
    if (isObj(ri) && typeof ri.videoId === 'string') {
      if (!seen.has(ri.videoId)) {
        seen.add(ri.videoId);
        videos.push({ videoId: ri.videoId, title: text(ri.headline), ...approx(text(ri.publishedTimeText)), description: null, kind: 'short', views: text(ri.viewCountText) || null, duration: null });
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
export async function* youtubeVideoPages(channelId: string, opts: { tab?: 'videos' | 'shorts'; sort?: VideoSort; maxPages?: number; pauseMs?: number } = {}): AsyncGenerator<ChannelVideo[]> {
  const maxPages = opts.maxPages ?? 200;
  const pauseMs = opts.pauseMs ?? 800;
  const tabName = opts.tab ?? 'videos';
  const label = tabName === 'shorts' ? 'Shorts' : 'Videos';
  const html = await fetchPublic(`https://www.youtube.com/channel/${channelId}/${tabName}`);
  const data = pageJson(html, 'ytInitialData');
  if (!data) throw new Error(`YouTube no devolvió la pestaña ${label} del canal`);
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
        Referer: `https://www.youtube.com/channel/${channelId}/${tabName}`,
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
  // Un canal sin Shorts (o sin videos largos) no tiene esa pestaña: no es un error.
  if (!page.videos.length && !page.continuation) return;
  if ((opts.sort ?? 'popular') === 'popular') {
    const chips = parseSortChips(tab);
    // El chip se busca por su texto y, si cambió, por su lugar (Recientes, Populares, Más antiguos).
    const popular = chips.find((c) => /popular|vistos/i.test(c.label)) ?? (chips.length === 3 ? chips[1] : undefined);
    if (!popular || !clientVersion) throw new Error(`No encontré el orden por más vistos en la pestaña ${label}`);
    page = await browse(popular.token);
    if (!page.videos.length) throw new Error(`YouTube no devolvió los más vistos de la pestaña ${label}`);
  }
  for (let n = 1; ; n++) {
    if (page.videos.length) yield page.videos;
    if (!page.continuation || n >= maxPages || !clientVersion) return;
    page = await browse(page.continuation);
  }
}

// Descripción genérica del sitio que YouTube pone en og:description cuando el video no tiene una propia.
const GENERIC_DESCRIPTION = /^(Disfruta los videos y la música|Enjoy the videos and music)/i;

const formatSeconds = (sec: number) => {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const ss = String(sec % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
};

/**
 * Lee la página pública del video: descripción completa, vistas, duración, fecha y palabras clave
 * (ytInitialPlayerResponse), y los arma como un encabezado de datos + la descripción, que es lo que
 * lee la IA junto con el video. Si la página no responde, usa lo que vino del listado.
 */
export async function youtubeVideo(videoId: string, hint?: Partial<ChannelVideo>): Promise<ScrapedItem> {
  let title = hint?.title ?? '';
  let description = hint?.description ?? '';
  let publishedAt = hint?.publishedAt ?? null;
  let publishedApprox = Boolean(publishedAt && hint?.publishedApprox);
  let views: string | null = hint?.views ?? null;
  let duration: string | null = hint?.duration ?? null;
  const kind: VideoKind = hint?.kind ?? 'video';
  let keywords: string[] = [];
  try {
    const html = await fetchPublic(`https://www.youtube.com/watch?v=${videoId}`);
    const player = pageJson(html, 'ytInitialPlayerResponse');
    const details = isObj(player?.videoDetails) ? player.videoDetails : {};
    const meta = (k: string) => html.match(new RegExp(`<meta (?:name|property)="${k}" content="([^"]*)"`))?.[1];
    title = (typeof details.title === 'string' && details.title) || decodeEntities(meta('og:title') ?? meta('title') ?? '') || title || videoId;
    // og:description solo si no hay datos del reproductor: en un video sin descripción trae el texto genérico de YouTube.
    const ogDescription = decodeEntities(meta('og:description') ?? '');
    description = typeof details.shortDescription === 'string'
      ? details.shortDescription.trim() || description
      : description || (GENERIC_DESCRIPTION.test(ogDescription) ? '' : ogDescription);
    // Si la página no trae la fecha (por ejemplo, YouTube pide verificar que no es un robot) queda la del listado.
    const exact = watchPageDate(html, player);
    if (exact) {
      publishedAt = exact;
      publishedApprox = false;
    }
    if (typeof details.viewCount === 'string' && details.viewCount) views = `${Number(details.viewCount).toLocaleString('es-AR')} vistas`;
    const seconds = Number(details.lengthSeconds);
    if (seconds > 0) duration = formatSeconds(seconds);
    if (Array.isArray(details.keywords)) keywords = details.keywords.filter((k): k is string => typeof k === 'string').slice(0, 20);
  } catch (err) {
    // Sin la página y sin datos del listado no hay nada que guardar.
    if (!hint?.title) throw err;
  }
  const facts = [
    `Tipo: ${kind === 'short' ? 'Short (video vertical corto)' : 'Video'}`,
    views && `Vistas: ${views}`,
    duration && `Duración: ${duration}`,
    publishedAt && `Publicado: ${publishedApprox ? 'aprox. ' : ''}${publishedAt}`,
    keywords.length && `Palabras clave: ${keywords.join(', ')}`,
  ].filter(Boolean);
  const content = `${facts.join('\n')}\n\n${description ? `Descripción del video:\n${description}` : `Título: ${title}`}`;
  return { url: `https://www.youtube.com/watch?v=${videoId}`, title: title || videoId, publishedAt, publishedApprox, content };
}

export const youtubeVideoId = (url: string) => url.match(/(?:v=|youtu\.be\/|shorts\/)([\w-]{11})/)?.[1] ?? null;
