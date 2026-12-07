// Instagram y TikTok por su vista pública. Sin sesión estas redes muestran muy poco y cambian
// seguido, así que todo es "best effort": si no hay datos se informa el motivo y se puede pegar
// el texto a mano desde el admin.
import { fetchBinary, fetchPublic, finalUrl, meta, sleep } from './http.js';
import type { ScrapedItem } from './youtube.js';

const clean = (s: string) => s.replace(/\s+/g, ' ').trim();

const isoDay = (ms: number) => (ms > Date.UTC(2010, 0, 1) && ms < Date.now() + 864e5 ? new Date(ms).toISOString().slice(0, 10) : null);

/** Fecha de un video de TikTok: los primeros 32 bits de su id son los segundos Unix de la publicación. */
export function tiktokDate(url: string): string | null {
  const id = url.match(/\/video\/(\d{15,})/)?.[1];
  return id ? isoDay(Number(BigInt(id) >> 32n) * 1000) : null;
}

const IG_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const IG_EPOCH = 1314220021721;

/**
 * Fecha de un post de Instagram: el código del enlace (/p/<código>/) es el id del post en base 64 y los
 * bits altos del id son los milisegundos desde la época de Instagram (agosto de 2011).
 */
export function instagramDate(url: string): string | null {
  const code = url.match(/\/(?:p|reel|reels|tv)\/([\w-]{11})(?:[/?#]|$)/)?.[1];
  if (!code) return null;
  let id = 0n;
  for (const ch of code) id = id * 64n + BigInt(IG_ALPHABET.indexOf(ch));
  return isoDay(Number(id >> 23n) + IG_EPOCH);
}

/** La fecha que se puede saber de una URL de Instagram o TikTok sin pedir nada. */
export const socialDate = (url: string) => (/tiktok\.com/.test(url) ? tiktokDate(url) : /instagram\.com/.test(url) ? instagramDate(url) : null);

/** Enlace canónico de un post de Instagram (sin ?igsh=, sin el usuario delante de /p/ o /reel/). */
export function instagramPostUrl(url: string): string {
  const m = url.match(/instagram\.com\/(?:[\w.]+\/)?(p|reel|reels|tv)\/([\w-]{5,})/);
  return m ? `https://www.instagram.com/${m[1] === 'p' || m[1] === 'tv' ? 'p' : 'reel'}/${m[2]}/` : url;
}

/** Texto público de un post de Instagram (la leyenda viene en og:description). */
export async function instagramPost(link: string): Promise<ScrapedItem> {
  const url = instagramPostUrl(link);
  const html = await fetchPublic(url);
  const description = meta(html, 'og:description') ?? meta(html, 'description');
  if (!description) throw new Error('Instagram no mostró el texto del post sin iniciar sesión');
  // Formato típico: '123 likes, 4 comments - usuario el 3 de mayo de 2026: "leyenda". '
  const caption = description.match(/:\s*"([\s\S]*)"\s*\.?\s*$/)?.[1] ?? description;
  const title = meta(html, 'og:title') ?? 'Post de Instagram';
  return { url, title: clean(title).slice(0, 180), publishedAt: instagramDate(url), content: caption.trim() };
}

/** Los enlaces cortos de TikTok (vm.tiktok.com, vt.tiktok.com, tiktok.com/t/…) se abren para saber a dónde llevan. */
async function expandTiktok(url: string): Promise<string> {
  if (!/^https?:\/\/(vm|vt)\.tiktok\.com\/|tiktok\.com\/t\//.test(url)) return url;
  return (await finalUrl(url)).split('?')[0];
}

/** Leyenda de un video de TikTok (oEmbed público, sin clave). */
export async function tiktokVideo(link: string): Promise<ScrapedItem> {
  const url = await expandTiktok(link);
  const json = JSON.parse(await fetchPublic(`https://www.tiktok.com/oembed?url=${encodeURIComponent(url)}`, { accept: 'application/json' })) as { title?: string; author_name?: string };
  if (!json.title) throw new Error('TikTok no devolvió la leyenda del video');
  return { url, title: `${json.author_name ?? 'TikTok'}: ${clean(json.title).slice(0, 140)}`, publishedAt: tiktokDate(url), content: json.title };
}

/**
 * Usuario de un canal a partir de lo que se cargó en el admin: "@usuario", "usuario" o la URL del perfil
 * (con o sin www, con / final o parámetros como ?igsh=). Null si no se reconoce.
 */
export function socialUser(platform: 'instagram' | 'tiktok', handle: string): string | null {
  const h = handle.trim();
  if (!h.includes('/') && /^@?[\w.]{1,40}$/.test(h)) return h.replace(/^@/, '');
  const m =
    platform === 'instagram'
      ? h.match(/instagram\.com\/(?!p\/|reel\/|reels\/|tv\/|stories\/|explore\/)([\w.]{1,40})/i)
      : h.match(/tiktok\.com\/@([\w.]{1,40})/i);
  return m?.[1] ?? null;
}

interface TiktokEmbedState {
  source?: { data?: Record<string, { isError?: boolean; userInfo?: { nickname?: string; uniqueId?: string }; videoList?: { id: string; desc?: string; privateItem?: boolean; playAddr?: string }[] }> };
}

/**
 * Últimos videos de una cuenta de TikTok. La página del perfil está detrás de un desafío anti-bots,
 * así que se usa el embed oficial de creador (tiktok.com/embed/@usuario), que trae los últimos 10 con su leyenda.
 */
async function tiktokProfile(user: string) {
  let html: string;
  try {
    html = await fetchPublic(`https://www.tiktok.com/embed/@${user}`);
  } catch (err) {
    if (/ 40\d$/.test((err as Error).message)) throw new Error(`TikTok no encontró la cuenta @${user}`);
    throw err;
  }
  const raw = html.match(/<script id="__FRONTITY_CONNECT_STATE__"[^>]*>([\s\S]*?)<\/script>/)?.[1];
  const state = raw ? (JSON.parse(raw) as TiktokEmbedState) : {};
  const page = Object.values(state.source?.data ?? {}).find((d) => d.videoList || d.userInfo);
  if (page?.isError) throw new Error(`TikTok no encontró la cuenta @${user}`);
  const videos = (page?.videoList ?? []).filter((v) => !v.privateItem && /^\d{8,}$/.test(v.id));
  return { name: page?.userInfo?.nickname ?? null, videos };
}

const IG_TITLE_SUFFIX = /\s*•\s*(Fotos y videos|Instagram photos)[\s\S]*$/i;

/**
 * Busca las publicaciones recientes en la página pública del perfil y lee cada una. Sin sesión el techo
 * es lo que muestra esa página (12 en Instagram, 10 en TikTok); como la sincronización corre seguido no
 * se pierde nada nuevo, y lo anterior se agrega pegando las URLs en el admin.
 */
export async function socialProfile(platform: 'instagram' | 'tiktok', handle: string, known: Set<string>, max = 20) {
  let user = socialUser(platform, handle);
  if (!user && platform === 'tiktok' && /tiktok\.com/.test(handle)) user = socialUser('tiktok', await expandTiktok(handle.trim()));
  if (!user) throw new Error(`No reconozco la cuenta "${handle}": escribí el @usuario o la URL del perfil`);
  const label = platform === 'instagram' ? 'Instagram' : 'TikTok';
  const items: ScrapedItem[] = [];
  const errors: string[] = [];
  let name: string | null;
  let found: number;

  if (platform === 'tiktok') {
    const profile = await tiktokProfile(user);
    name = profile.name;
    found = profile.videos.length;
    for (const v of profile.videos) {
      const url = `https://www.tiktok.com/@${user}/video/${v.id}`;
      if (known.has(url) || items.length >= max) continue;
      const desc = clean(v.desc ?? '');
      if (desc) {
        items.push({ url, title: `${user}: ${desc.slice(0, 140)}`, publishedAt: tiktokDate(url), content: (v.desc ?? '').trim() });
        continue;
      }
      try {
        items.push(await tiktokVideo(url));
      } catch (err) {
        errors.push((err as Error).message);
      }
      await sleep(1500);
    }
  } else {
    const html = await fetchPublic(`https://www.instagram.com/${user}/`);
    name = meta(html, 'og:title')?.replace(IG_TITLE_SUFFIX, '').replace(/\s*\(@[\w.]+\)$/, '') || null;
    // La grilla del perfil enlaza /autor/reel/<código>/ o /p/<código>/. Sin sesión muestra solo las
    // últimas 12 (seguir paginando necesita la API interna). Las colaboraciones, que llevan el usuario
    // del otro autor, también entran: la cuenta las publica como coautora y salen en su grilla.
    const posts = [...html.matchAll(/\/(p|reel)\/([\w-]{5,})/g)];
    const links = [...new Set(posts.map((m) => instagramPostUrl(`https://www.instagram.com/${m[1]}/${m[2]}/`)))];
    found = links.length;
    // Primero las más nuevas (la grilla arranca por las fijadas, que suelen ser viejas).
    const newest = links.filter((l) => !known.has(l)).sort((a, b) => (instagramDate(b) ?? '').localeCompare(instagramDate(a) ?? ''));
    for (const link of newest.slice(0, max)) {
      try {
        items.push(await instagramPost(link));
      } catch (err) {
        errors.push((err as Error).message);
      }
      await sleep(1500);
    }
    if (!name && !found) throw new Error('Instagram pidió iniciar sesión para ver el perfil (suele pasar desde servidores o tras muchas lecturas seguidas)');
  }
  const note = found === 0 ? `${label} no mostró publicaciones de @${user} sin iniciar sesión` : null;
  return { name, items, note, errors };
}

/** Un video (o la imagen de un post sin video) para que la IA lo mire. */
export interface SocialMedia {
  data: Buffer;
  mimeType: string;
  kind: 'video' | 'image';
}

/**
 * Baja el video de un post de TikTok o Instagram. Las direcciones del archivo vencen en pocas horas, así
 * que se piden recién al procesar: en TikTok salen del embed del perfil (solo los últimos 10 videos),
 * en Instagram de la página pública del post (y si el post no es un video, su imagen).
 */
export async function socialMedia(link: string): Promise<SocialMedia> {
  if (/tiktok\.com/.test(link)) {
    const url = await expandTiktok(link);
    const user = socialUser('tiktok', url);
    const id = url.match(/\/video\/(\d{8,})/)?.[1];
    if (!user || !id) throw new Error('No reconozco el video de TikTok');
    const video = (await tiktokProfile(user)).videos.find((v) => v.id === id);
    if (!video?.playAddr) throw new Error('TikTok solo deja ver los últimos 10 videos de la cuenta sin iniciar sesión');
    const file = await fetchBinary(video.playAddr, { referer: 'https://www.tiktok.com/' });
    return { ...file, mimeType: file.mimeType.startsWith('video/') ? file.mimeType : 'video/mp4', kind: 'video' };
  }
  if (/instagram\.com/.test(link)) {
    const html = await fetchPublic(instagramPostUrl(link));
    const raw = html.match(/"video_versions":\[\{[^{}]*?"url":"((?:[^"\\]|\\.)+)"/)?.[1];
    if (raw) {
      const file = await fetchBinary(JSON.parse(`"${raw}"`) as string, { referer: 'https://www.instagram.com/' });
      return { ...file, mimeType: file.mimeType.startsWith('video/') ? file.mimeType : 'video/mp4', kind: 'video' };
    }
    const image = meta(html, 'og:image');
    if (!image) throw new Error('Instagram no mostró el video ni la imagen del post sin iniciar sesión');
    const file = await fetchBinary(image, { referer: 'https://www.instagram.com/', maxBytes: 10 * 1024 * 1024 });
    return { ...file, mimeType: file.mimeType.startsWith('image/') ? file.mimeType : 'image/jpeg', kind: 'image' };
  }
  throw new Error('Solo se bajan videos de TikTok e Instagram');
}
