// Tarjetas de la respuesta: detecta relojes del stock que el experto nombró en el texto sin
// mostrarlos, y ordena el texto alrededor de las tarjetas (arriba la explicación, debajo la pregunta).
import type { Watch } from '../../models/index.js';
import { fold } from '../text.js';

/** Cuántas tarjetas como máximo en una respuesta (igual que recommend_watches). */
export const MAX_CARDS = 3;

const words = (s: string) => fold(s).split(/[^a-z0-9]+/).filter(Boolean);
/** Referencia sin espacios ni signos, para comparar "126710 BLRO", "126710blro" y "126710-BLRO". */
const compact = (s: string) => fold(s).replace(/[^a-z0-9]/g, '');
const GENERIC = new Set(['de', 'del', 'la', 'le', 'the', 'and', 'automatic', 'watch', 'date', 'large', 'edicion', 'calibre']);

/** ¿La frase (ya en palabras) aparece entera y seguida dentro del texto? */
function hasPhrase(text: string[], phrase: string[]) {
  if (!phrase.length) return false;
  for (let i = 0; i + phrase.length <= text.length; i++) if (phrase.every((p, j) => text[i + j] === p)) return true;
  return false;
}

/** Precios que aparecen en el texto ("USD 12.500", "12,500", "12500"). */
const pricesIn = (text: string) => new Set([...text.replace(/(\d)[.,](\d{3})\b/g, '$1$2').replace(/(\d)[.,](\d{3})\b/g, '$1$2').matchAll(/\d{3,}/g)].map((m) => Number(m[0])));

interface Hit {
  watch: Watch;
  at: number;
  score: number;
  byReference: boolean;
}

/** Puntaje de un reloj dentro de un párrafo: 0 si no se lo nombra. */
function scoreIn(w: Watch, paraWords: string[], paraCompact: string, prices: Set<number>, seen: Set<string>) {
  const brand = words(w.brand);
  const brandHit = hasPhrase(paraWords, brand) || (brand.length > 1 && paraWords.includes(brand[0]) && brand[0].length > 3);
  const ref = compact(w.reference);
  // Las referencias cortas y solo numéricas (1675, 806) se confunden con años o precios: piden el modelo o el apodo al lado.
  const refHit = ref.length >= 4 && (/[a-z]/.test(ref) || ref.length >= 5 ? paraCompact.includes(ref) : paraWords.includes(ref));
  const modelWords = words(w.model).filter((t) => t.length > 1 && !GENERIC.has(t) && !brand.includes(t));
  const modelShare = modelWords.length ? modelWords.filter((t) => paraWords.includes(t)).length / modelWords.length : 0;
  const nickname = w.nickname ? words(w.nickname) : [];
  const nickHit = nickname.length > 0 && hasPhrase(paraWords, nickname);
  const priceHit = prices.has(w.priceUsd);

  if (refHit && (ref.length >= 5 || /[a-z]/.test(ref) || modelShare >= 0.5 || nickHit)) {
    return { score: 100 + modelShare * 5 + (nickHit ? 3 : 0), byReference: true };
  }
  // Sin referencia: hace falta la marca o el modelo completo, y algo más que la marca sola.
  if (!brandHit && modelShare < 1) return null;
  if (modelShare < 0.5 && !nickHit) return null;
  const score = modelShare * 5 + (nickHit ? 4 : 0) + (brandHit ? 2 : 0) + (priceHit ? 3 : 0) + (seen.has(w.id) ? 1 : 0);
  return { score, byReference: false };
}

/**
 * Relojes del stock nombrados en el texto, en el orden en que aparecen. Cuando el texto no
 * alcanza para distinguir entre varios del mismo modelo (tres Explorer II), se elige el que
 * coincide en apodo o precio, o el que el experto miró en este turno; si sigue empatado, ninguno.
 */
export function watchesMentioned(text: string, stock: Watch[], seenIds: Iterable<string> = []): Watch[] {
  const seen = new Set(seenIds);
  const hits = new Map<string, Hit>();
  let offset = 0;
  for (const para of text.split(/\n+/)) {
    const at = offset;
    offset += para.length + 1;
    if (!para.trim()) continue;
    const paraWords = words(para);
    const paraCompact = compact(para);
    const prices = pricesIn(para);
    const found: Hit[] = [];
    for (const w of stock) {
      const r = scoreIn(w, paraWords, paraCompact, prices, seen);
      if (r) found.push({ watch: w, at: at + Math.max(0, fold(para).indexOf(fold(w.model).split(' ')[0])), ...r });
    }
    // Los nombrados por referencia van siempre; el resto, el mejor de cada modelo si no hay empate.
    const groups = new Map<string, Hit[]>();
    for (const h of found) {
      if (h.byReference) {
        // Si la referencia de este reloj está contenida en la de otro nombrado (16610 en 16610LV), gana la más larga.
        const longer = found.some((o) => o !== h && o.byReference && compact(o.watch.reference).includes(compact(h.watch.reference)));
        if (!longer && !hits.has(h.watch.id)) hits.set(h.watch.id, h);
        continue;
      }
      const key = `${fold(h.watch.brand)}|${words(h.watch.model).slice(0, 2).join(' ')}`;
      groups.set(key, [...(groups.get(key) ?? []), h]);
    }
    for (const group of groups.values()) {
      // Si en el párrafo ya se nombró por referencia un reloj de ese modelo, la mención suelta es ese mismo.
      if (found.some((o) => o.byReference && group.some((h) => fold(h.watch.brand) === fold(o.watch.brand) && words(h.watch.model)[0] === words(o.watch.model)[0]))) continue;
      group.sort((a, b) => b.score - a.score);
      const [best, second] = group;
      if (best.score < 4) continue;
      if (second && second.score === best.score) continue;
      if (!hits.has(best.watch.id)) hits.set(best.watch.id, best);
    }
  }
  return [...hits.values()].sort((a, b) => a.at - b.at).map((h) => h.watch);
}

/**
 * Si las tarjetas se agregaron al final (el experto no las mostró), la última pregunta del texto
 * pasa debajo de ellas, para que la persona vea que puede seguir la charla.
 */
export function splitTrailingQuestion(text: string): { content: string; followUp: string } {
  const paras = text.trim().split(/\n{2,}/);
  const last = paras.at(-1) ?? '';
  if (paras.length < 2 || !last.includes('?') || last.length > 400) return { content: text.trim(), followUp: '' };
  return { content: paras.slice(0, -1).join('\n\n').trim(), followUp: last.trim() };
}
