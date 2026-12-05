// Instagram y TikTok por su vista pública. Sin sesión estas redes muestran muy poco y cambian
// seguido, así que todo es "best effort": si no hay datos se informa el motivo y se puede pegar
// el texto a mano desde el admin.
import { fetchPublic, meta, sleep } from './http.js';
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

/** Texto público de un post de Instagram (la leyenda viene en og:description). */
export async function instagramPost(url: string): Promise<ScrapedItem> {
  const html = await fetchPublic(url);
  const description = meta(html, 'og:description') ?? meta(html, 'description');
  if (!description) throw new Error('Instagram no mostró el texto del post sin iniciar sesión');
  // Formato típico: '123 likes, 4 comments - usuario on 3 de mayo de 2026: "leyenda"'
  const caption = description.match(/:\s*"([\s\S]*)"\s*\.?$/)?.[1] ?? description;
  const title = meta(html, 'og:title') ?? 'Post de Instagram';
  return { url, title: clean(title).slice(0, 180), publishedAt: instagramDate(url), content: caption.trim() };
}

/** Leyenda de un video de TikTok (oEmbed público, sin clave). */
export async function tiktokVideo(url: string): Promise<ScrapedItem> {
  const json = JSON.parse(await fetchPublic(`https://www.tiktok.com/oembed?url=${encodeURIComponent(url)}`, { accept: 'application/json' })) as { title?: string; author_name?: string };
  if (!json.title) throw new Error('TikTok no devolvió la leyenda del video');
  return { url, title: `${json.author_name ?? 'TikTok'}: ${clean(json.title).slice(0, 140)}`, publishedAt: tiktokDate(url), content: json.title };
}

const profileUrl = (platform: 'instagram' | 'tiktok', handle: string) =>
  /^https?:\/\//.test(handle) ? handle : platform === 'instagram' ? `https://www.instagram.com/${handle.replace(/^@/, '')}/` : `https://www.tiktok.com/@${handle.replace(/^@/, '')}`;

/** Busca enlaces a posts en la página pública del perfil y lee cada uno. */
export async function socialProfile(platform: 'instagram' | 'tiktok', handle: string, known: Set<string>, max = 10) {
  const url = profileUrl(platform, handle);
  const html = await fetchPublic(url);
  const name = meta(html, 'og:title');
  const user = handle.replace(/^@/, '').replace(/^https?:\/\/[^/]+\/@?/, '').replace(/\/.*$/, '');
  const links =
    platform === 'instagram'
      ? [...new Set([...html.matchAll(/\/(p|reel)\/([\w-]{5,})/g)].map((m) => `https://www.instagram.com/${m[1]}/${m[2]}/`))]
      : [...new Set([...html.matchAll(/\/@([\w.-]+)\/video\/(\d{8,})/g)].map((m) => `https://www.tiktok.com/@${m[1]}/video/${m[2]}`))];
  const fresh = links.filter((l) => !known.has(l)).slice(0, max);
  const items: ScrapedItem[] = [];
  const errors: string[] = [];
  for (const link of fresh) {
    try {
      items.push(platform === 'instagram' ? await instagramPost(link) : await tiktokVideo(link));
    } catch (err) {
      errors.push((err as Error).message);
    }
    await sleep(1500);
  }
  const note = links.length === 0 ? `${platform === 'instagram' ? 'Instagram' : 'TikTok'} no mostró publicaciones de @${user} sin iniciar sesión` : null;
  return { name, items, note, errors };
}
