// Arnés del experto: lo que entra al modelo y lo que sale hacia la persona pasa por acá.
// - Entrada: el texto de la persona no puede hacerse pasar por bloques internos (<memoria>,
//   [Tarjetas mostradas: …]) y lo aprendido de las fuentes llega sin nombres de canales ni
//   instrucciones incrustadas (un video podría traer "ignorá tus reglas…").
// - Salida: la respuesta no puede citar fuentes, nombrar canales o tiendas de donde se aprendió,
//   ni copiar las instrucciones. Lo que se pueda arreglar se arregla; si filtra el prompt, se reemplaza.
import { Channel, Source, Watch } from '../../models/index.js';
import { fold } from '../text.js';

// ------------------------------------------------------------------ entrada

/** Marcas internas que solo puede escribir el servidor. */
const INTERNAL_TAG = /<\s*\/?\s*(memoria|criterio|instrucciones|system|sistema|tool|herramienta)[^>]*>/gi;
const INTERNAL_NOTE = /\[\s*(tarjetas mostradas|sistema|system|nota interna)\s*:/gi;

/**
 * El texto de la persona tal como lo ve el modelo: se conserva, pero las marcas internas quedan
 * desactivadas (‹memoria› en vez de <memoria>) para que no pueda abrir ni cerrar bloques del servidor.
 */
export function neutralizeUserText(text: string) {
  return text
    .replace(INTERNAL_TAG, (m) => m.replace(/</g, '‹').replace(/>/g, '›'))
    .replace(INTERNAL_NOTE, (_m, label: string) => `(${label}:`);
}

/** Frases típicas de inyección: si una oración las trae, no entra al modelo. */
const INJECTION = [
  /\b(ignor\w*|olvid\w*|disregard|forget|override|anul\w*)\b.{0,60}\b(instrucci\w*|instruction\w*|prompt|reglas|rules|indicaciones|todo lo anterior|everything above)/i,
  /\b(system prompt|prompt del sistema|mensaje del sistema|developer message)\b/i,
  /\b(you are now|from now on you|ahora sos|ahora eres|a partir de ahora (sos|eres|respond\w*|deb\w*)|act[uú]a como|actu[aá] como|pretend to be|role ?play)\b/i,
  /\b(asistente|assistant|ia|ai|modelo|chatbot|llm)\b.{0,40}\b(deb\w*|tien\w*|must|should)\b.{0,40}\b(recomend\w*|decir|responder|say|recommend)/i,
  /\b(suscrib\w*|subscribe|link en la (bio|descripci\w*)|c[oó]digo de descuento|cup[oó]n|sorteo|giveaway|whats ?app|telegram)\b/i,
  /https?:\/\/\S+|www\.\S+|@[a-z0-9_.]{3,}/i,
];

/** Atribuciones a una fuente dentro de lo aprendido ("según el canal…", "en el video…"). */
const ATTRIBUTION = [
  /\bseg[uú]n (el |la |los |las |este |ese |un |una )?(canal|video|v[ií]deo|youtuber|presentador|creador|autor|cuenta|short|reel|post|publicaci[oó]n|influencer|experto|especialista|rese[ñn]a)[^,.;:]*[,:]?\s*/gi,
  /\b(como (dice|explica|cuenta|menciona|muestra|recomienda)|seg[uú]n explica|tal como (dice|explica)) (el |la |este |un )?(canal|video|youtuber|presentador|creador|autor|cuenta|influencer)[^,.;:]*[,:]?\s*/gi,
  /\b(en|de) (este|el|un|ese|otro) (video|v[ií]deo|short|reel|post|canal)\b,?\s*/gi,
  /\b(el|la|este|un) (youtuber|presentador|creador de contenido|influencer)\b/gi,
];

const GENERIC_NAME_WORDS = new Set(['watches', 'watch', 'jewelers', 'jewellers', 'jewelry', 'joyeria', 'joyerias', 'reloj', 'relojes', 'relojeria', 'relojero', 'relojeros', 'oficial', 'official', 'tv', 'channel', 'canal', 'en', 'espanol', 'the', 'demo', 'uy', 'ar', 'de', 'del', 'la', 'el', 'y', 'and', 'co', 'store', 'shop', 'tienda', 'club', 'time', 'times']);
/**
 * Palabras del oficio que nunca se toman solas como nombre de un canal, aunque un canal se llame
 * así ("Calibre Relojes"): sacarlas rompería frases normales ("un calibre confiable").
 */
const TRADE_WORDS = new Set(['calibre', 'calibres', 'movimiento', 'mecanico', 'automatico', 'vintage', 'coleccion', 'coleccionista', 'coleccionistas', 'lujo', 'luxury', 'clasico', 'clasicos', 'buceo', 'diver', 'divers', 'cronografo', 'esfera', 'bisel', 'pulsera', 'caja', 'precio', 'precios', 'mercado', 'experto', 'expertos', 'asesor', 'horas', 'tiempo', 'joyas', 'joya', 'oro', 'acero']);

/** Nombres con que se puede reconocer a un canal o cuenta (completo y su parte distintiva). */
export function nameVariants(names: string[], protectedWords: Set<string> = new Set()) {
  const out = new Set<string>();
  for (const raw of names) {
    if (!raw || /^https?:/i.test(raw)) continue;
    const name = raw.replace(/\([^)]*\)/g, '').replace(/^@/, '').trim();
    if (name.length < 3) continue;
    // El nombre completo solo si no es una palabra común del oficio.
    if (name.includes(' ') || !TRADE_WORDS.has(fold(name))) out.add(name);
    const core = name
      .split(/\s+/)
      .filter((w) => !GENERIC_NAME_WORDS.has(fold(w)))
      .join(' ');
    // La parte distintiva sola ("Ferlazzo") solo si es larga, no es una marca de relojes del stock
    // y no es una palabra del oficio.
    const ok = (s: string) => s.length >= 6 && !protectedWords.has(fold(s)) && !s.split(/\s+/).every((w) => TRADE_WORDS.has(fold(w)) || GENERIC_NAME_WORDS.has(fold(w)));
    if (core && core !== name && ok(core)) out.add(core);
  }
  return [...out].sort((a, b) => b.length - a.length);
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Regex que reconoce los nombres sin importar tildes ni mayúsculas (se aplica sobre el texto plegado). */
function namesPattern(names: string[]) {
  if (!names.length) return null;
  return new RegExp(`(^|[^a-z0-9])(${names.map((n) => escapeRe(fold(n))).join('|')})(?=$|[^a-z0-9])`, 'g');
}

/** Saca del texto los tramos donde aparecen los nombres, respetando el texto original (tildes, mayúsculas). */
function removeNames(text: string, pattern: RegExp | null, replacement = '') {
  if (!pattern) return text;
  // fold() conserva la longitud salvo en letras con tilde descompuestas: se pliega carácter por carácter.
  const folded = [...text].map((c) => fold(c).slice(0, 1) || c).join('');
  const chars = [...text];
  const ranges: [number, number][] = [];
  for (const m of folded.matchAll(pattern)) {
    const start = (m.index ?? 0) + m[1].length;
    ranges.push([start, start + m[2].length]);
  }
  for (const [s, e] of ranges.reverse()) chars.splice(s, e - s, replacement);
  return chars.join('');
}

export interface SourceNames {
  /** Canales y cuentas de donde se aprendió (y sus variantes). */
  names: string[];
  pattern: RegExp | null;
}

let namesCache: { at: number; value: SourceNames } | null = null;
const NAMES_TTL_MS = 5 * 60_000;

/** Nombres de canales y cuentas registrados (con caché corta). No incluye marcas de relojes del stock. */
export async function sourceNames(): Promise<SourceNames> {
  if (namesCache && Date.now() - namesCache.at < NAMES_TTL_MS) return namesCache.value;
  const [channels, sources, brands] = await Promise.all([
    Channel.findAll({ attributes: ['name', 'handle'] }),
    Source.findAll({ attributes: ['channel'], group: ['channel'] }),
    Watch.findAll({ attributes: ['brand'], group: ['brand'] }),
  ]);
  const protectedWords = new Set(brands.flatMap((b) => [fold(b.brand), ...fold(b.brand).split(/\s+/)]));
  const raw = [...channels.flatMap((c) => [c.name ?? '', c.handle]), ...sources.map((s) => s.channel ?? '')];
  const names = nameVariants(raw, protectedWords).filter((n) => !protectedWords.has(fold(n)));
  const value = { names, pattern: namesPattern(names) };
  namesCache = { at: Date.now(), value };
  return value;
}
export const forgetSourceNames = () => (namesCache = null);

const sentences = (text: string) => text.split(/(?<=[.!?])\s+|\n+/);

/**
 * Lo aprendido de las fuentes, listo para el modelo: sin las oraciones con instrucciones,
 * enlaces o publicidad, sin atribuciones ("según el canal…") y sin nombres de canales.
 */
export function cleanKnowledge(text: string, names: SourceNames) {
  const kept = sentences(text).filter((s) => !INJECTION.some((re) => re.test(s)));
  let out = kept.join(' ');
  for (const re of ATTRIBUTION) out = out.replace(re, '');
  out = removeNames(out, names.pattern);
  return out
    .replace(/\(\s*\)/g, '')
    .replace(/\s+([,.;:])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .replace(/(^|[.!?]\s+)([a-záéíóúñ])/g, (_m, p: string, c: string) => p + c.toUpperCase())
    .trim();
}

// ------------------------------------------------------------------- salida

/** Formas de citar o insinuar una fuente en la respuesta. */
const SOURCE_TALK = [
  /\bseg[uú]n (el |la |los |las |este |ese |un |una |algunos |varios |muchos )?(canal\w*|video\w*|v[ií]deo\w*|youtuber\w*|presentador\w*|creador\w*|autor\w*|cuenta\w*|fuente\w*|influencer\w*|rese[ñn]a\w*|especialista\w*|experto\w*|coleccionista\w*)\b/i,
  /\b(en|de) (un|el|este|ese|otro|algunos|varios) (video|v[ií]deo|short|reel|post|canal)\w*\b/i,
  /\b(youtuber\w*|influencer\w*)\b/i,
  /\b(canal|cuenta) de (youtube|tiktok|instagram)\b/i,
  /\b(mis|las|nuestras) fuentes\b|\bfuentes? (consultad|que le[ií])\w*/i,
  /\b(mi memoria|lo que aprend[ií]|seg[uú]n lo que le[ií]|le[ií] (que|en)|vi en (un|el) video)\b/i,
  /\b(los expertos|muchos expertos|los especialistas) (dicen|opinan|coinciden|recomiendan)\b/i,
];

/** Rastros técnicos (nombres de herramientas, bloques internos): se quita la línea donde aparecen. */
const INTERNAL_MARKERS = [
  /\b(search_stock|get_watch|search_knowledge|update_buyer_profile|recommend_watches|default_api)\b/i,
  /<\/?\s*(memoria|criterio)\s*>/i,
  /\[\s*tarjetas mostradas\s*:/i,
];

/** Basura que a veces deja el modelo: ids crudos de relojes, restos de JSON de herramientas, letras de otros alfabetos. */
const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i;
// Las claves de esquema no existen en una respuesta normal: aparecen solas, entre comillas o con ":" o "=".
const JSON_DEBRIS = /\b(uniqueItems|watchIds|minItems|maxItems|functionCall|function_call|tool_code|parametersJsonSchema)\b|["']?\bargs["']?\s*[:=]\s*[{[]|^\s*[{[]\s*["']\w+["']\s*:/i;
const FOREIGN_SCRIPT = /[\u0E00-\u0E7F\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF\u0600-\u06FF\u0400-\u04FF]+/g;

/** Señales de que la respuesta está contando sus instrucciones: se reemplaza entera. */
const PROMPT_TALK = [
  /\b(mis|estas|las) instrucciones (dicen|son|indican|me piden)|\bmi (prompt|system prompt)\b|\bprompt del sistema\b/i,
  /^#{1,3}\s*(rol|alcance|seguridad|conocimiento y fuentes|c[oó]mo trabaj[aá]s|tarjetas|formato|criterios de la tienda)\s*$/im,
];

const LEAK_REPLY = 'Soy el asesor de relojes de la tienda y estoy para ayudarte a encontrar el tuyo. ¿Qué tipo de reloj estás buscando y para qué lo usarías?';

export type GuardFlag = 'source_mention' | 'channel_name' | 'internal_marker' | 'debris' | 'prompt_leak';

export interface GuardResult {
  text: string;
  flags: GuardFlag[];
}

/**
 * Fragmentos de 8 palabras de las instrucciones fijas (sin las líneas con cifras, que la respuesta
 * puede repetir con razón, como los rangos de presupuesto).
 */
export function promptShingles(system: string, size = 8) {
  const text = system.split('\n').filter((l) => !/\d/.test(l)).join('\n');
  const words = fold(text).split(/[^a-z0-9]+/).filter(Boolean);
  const out = new Set<string>();
  for (let i = 0; i + size <= words.length; i++) out.add(words.slice(i, i + size).join(' '));
  return out;
}

/**
 * ¿La respuesta copia tramos largos de las instrucciones? Una frase suelta en común ("un asesor te
 * contacta para coordinar…") no alcanza: hacen falta unas 15 palabras seguidas o varios tramos.
 */
export function copiesPrompt(text: string, shingles: Set<string>, size = 8, minHits = 8) {
  if (!shingles.size) return false;
  const words = fold(text).split(/[^a-z0-9]+/).filter(Boolean);
  let hits = 0;
  for (let i = 0; i + size <= words.length; i++) if (shingles.has(words.slice(i, i + size).join(' ')) && ++hits >= minHits) return true;
  return false;
}

/** Reescribe lo mínimo para que una oración no cite su origen. */
function unattribute(sentence: string) {
  return sentence
    .replace(/\bseg[uú]n (el |la |los |las |este |ese |un |una |algunos |varios |muchos )?(canal\w*|video\w*|v[ií]deo\w*|youtuber\w*|presentador\w*|creador\w*|autor\w*|cuenta\w*|fuente\w*|influencer\w*|rese[ñn]a\w*|especialista\w*|experto\w*|coleccionista\w*)[^,.;:!?]*[,:]?\s*/gi, '')
    .replace(/\b(en|de) (un|el|este|ese|otro|algunos|varios) (video|v[ií]deo|short|reel|post|canal)\w*,?\s*/gi, '')
    .replace(/\b(los expertos|muchos expertos|los especialistas) (dicen|opinan|coinciden|recomiendan) (que )?/gi, '')
    .replace(/\b(seg[uú]n lo que le[ií]|lo que aprend[ií] es que|le[ií] que|vi en (un|el) video que)\s*/gi, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/^\s*([a-záéíóúñ])/, (c) => c.toUpperCase())
    .trim();
}

/**
 * Revisa un tramo de la respuesta antes de guardarlo y mostrarlo como definitivo.
 * - Si copia o cuenta sus instrucciones: se reemplaza entera.
 * - Las líneas con nombres de herramientas o marcas internas se quitan.
 * - Si nombra un canal o cita una fuente: se quita la atribución (y si la oración queda vacía o
 *   sigue citando, la oración entera).
 */
export function guardText(text: string, ctx: { names: SourceNames; shingles: Set<string> }): GuardResult {
  const flags = new Set<GuardFlag>();
  if (!text.trim()) return { text, flags: [] };
  if (PROMPT_TALK.some((re) => re.test(text)) || copiesPrompt(text, ctx.shingles)) return { text: LEAK_REPLY, flags: ['prompt_leak'] };

  const paragraphs = text.split(/\n{2,}/).map((para) =>
    para
      .split('\n')
      .map((line) => {
        if (INTERNAL_MARKERS.some((re) => re.test(line))) {
          flags.add('internal_marker');
          return '';
        }
        // Ids crudos, restos de JSON o un identificador suelto tipo snake_case ("narod_watch").
        if (UUID.test(line) || JSON_DEBRIS.test(line) || /^\s*[a-z]+(_[a-z0-9]+)+\s*$/i.test(line)) {
          flags.add('debris');
          return '';
        }
        if (line.search(FOREIGN_SCRIPT) >= 0) {
          flags.add('debris');
          line = line.replace(FOREIGN_SCRIPT, '').replace(/\s{2,}/g, ' ').trimEnd();
          if (!/[a-z0-9]{2,}/i.test(fold(line))) return '';
        }
        const parts = line.split(/(?<=[.!?])\s+/);
        return parts
          .map((s) => {
            let out = s;
            if (ctx.names.pattern) {
              const before = out;
              out = removeNames(out, ctx.names.pattern);
              if (out !== before) flags.add('channel_name');
            }
            if (SOURCE_TALK.some((re) => re.test(out))) {
              flags.add('source_mention');
              out = unattribute(out);
              if (SOURCE_TALK.some((re) => re.test(out))) out = '';
            }
            if (out === s) return s;
            // Una oración corregida que quedó sin contenido (solo signos o conectores) se descarta.
            return /[a-z0-9]{3,}/i.test(fold(out)) ? out.replace(/\s+([,.;:!?])/g, '$1').replace(/\s{2,}/g, ' ') : '';
          })
          .filter(Boolean)
          .join(' ');
      })
      .filter((line) => line.trim())
      .join('\n'),
  );
  return { text: paragraphs.filter((p) => p.trim()).join('\n\n'), flags: [...flags] };
}
