// Lectura de páginas públicas como lo haría un navegador (sin APIs ni sesión).
export const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

// Encabezados que manda un navegador al abrir una página. Instagram, sin ellos, devuelve solo el
// esqueleto de la app (sin og:description ni la grilla de publicaciones del perfil).
const NAVIGATION = { 'Sec-Fetch-Dest': 'document', 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Site': 'none', 'Sec-Fetch-User': '?1', 'Upgrade-Insecure-Requests': '1' };

export async function fetchPublic(url: string, opts: { accept?: string } = {}): Promise<string> {
  const res = await fetch(url, {
    headers: {
      'User-Agent': UA,
      Accept: opts.accept ?? 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'es-419,es;q=0.9,en;q=0.8',
      // Evita la pantalla de consentimiento de cookies de Google en algunas regiones.
      Cookie: 'CONSENT=YES+cb; SOCS=CAI',
      ...(opts.accept ? {} : NAVIGATION),
    },
    redirect: 'follow',
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`${new URL(url).host} respondió ${res.status}`);
  return res.text();
}

/** A dónde lleva un enlace corto (sigue las redirecciones sin leer la página). */
export async function finalUrl(url: string): Promise<string> {
  const res = await fetch(url, { headers: { 'User-Agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(20_000) });
  void res.body?.cancel();
  return res.url || url;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'" };
export const decodeEntities = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) =>
    e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : (ENTITIES[e] ?? m),
  );

/** Lee una etiqueta <meta property="og:…"> o name="…". */
export function meta(html: string, key: string): string | null {
  const re = new RegExp(`<meta[^>]+(?:property|name)=["']${key.replace('.', '\\.')}["'][^>]*content=["']([^"']*)["']|<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${key.replace('.', '\\.')}["']`, 'i');
  const m = html.match(re);
  const value = m?.[1] ?? m?.[2];
  return value ? decodeEntities(value).trim() : null;
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
