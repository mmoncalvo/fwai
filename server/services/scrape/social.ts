// Instagram y TikTok por su vista pública. Sin sesión estas redes muestran muy poco y cambian
// seguido, así que todo es "best effort": si no hay datos se informa el motivo y se puede pegar
// el texto a mano desde el admin.
import { fetchPublic, meta, sleep } from './http.js';
import type { ScrapedItem } from './youtube.js';

const clean = (s: string) => s.replace(/\s+/g, ' ').trim();

/** Texto público de un post de Instagram (la leyenda viene en og:description). */
export async function instagramPost(url: string): Promise<ScrapedItem> {
  const html = await fetchPublic(url);
  const description = meta(html, 'og:description') ?? meta(html, 'description');
  if (!description) throw new Error('Instagram no mostró el texto del post sin iniciar sesión');
  // Formato típico: '123 likes, 4 comments - usuario on 3 de mayo de 2026: "leyenda"'
  const caption = description.match(/:\s*"([\s\S]*)"\s*\.?$/)?.[1] ?? description;
  const title = meta(html, 'og:title') ?? 'Post de Instagram';
  return { url, title: clean(title).slice(0, 180), publishedAt: null, content: caption.trim() };
}

/** Leyenda de un video de TikTok (oEmbed público, sin clave). */
export async function tiktokVideo(url: string): Promise<ScrapedItem> {
  const json = JSON.parse(await fetchPublic(`https://www.tiktok.com/oembed?url=${encodeURIComponent(url)}`, { accept: 'application/json' })) as { title?: string; author_name?: string };
  if (!json.title) throw new Error('TikTok no devolvió la leyenda del video');
  return { url, title: `${json.author_name ?? 'TikTok'}: ${clean(json.title).slice(0, 140)}`, publishedAt: null, content: json.title };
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
