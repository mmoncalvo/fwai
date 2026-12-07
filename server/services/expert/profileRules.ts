// Reglas simples para leer lo que escribe la persona (presupuesto, estilos, marcas). Las usan el
// experto de demostración y el perfil de "Lo que entendí" cuando no hay IA.
import type { WatchStyle } from '../../../shared/watches.js';
import { Watch } from '../../models/index.js';
import { fold } from '../text.js';

const STYLE_WORDS: [WatchStyle, RegExp][] = [
  ['diver', /buce|buzo|nadar|agua|mar\b|diver|submar/],
  ['dress', /vestir|elegante|traje|fiesta|boda|casamiento|oficina|formal|fino/],
  ['chronograph', /crono|cronografo|motor|carrera|racing/],
  ['gmt', /gmt|viaj|husos?|zona horaria/],
  ['pilot', /piloto|aviad|avion/],
  ['integrated_bracelet', /integrad|nautilus|royal oak|overseas/],
  ['vintage', /vintage|antiguo|clasico de epoca/],
  ['sport', /deport|aventura|outdoor/],
  ['everyday', /todos los dias|diario|todo terreno|uso diario/],
];

/** Lee montos en dólares del texto: "10.000", "10 mil", "15k", "entre 5 y 8 mil". */
export function parseBudget(text: string): { min?: number; max?: number } | null {
  const t = fold(text).replace(/(\d)\.(\d{3})/g, '$1$2');
  const matches = [...t.matchAll(/(\d+(?:,\d+)?)\s*(k|mil|lucas)?/g)]
    .map((m) => {
      let n = Number(m[1].replace(',', '.'));
      if (m[2] || (n < 1000 && /mil|k\b|lucas/.test(t))) n *= 1000;
      return n;
    })
    .filter((n) => n >= 500);
  if (!matches.length) return null;
  if (matches.length >= 2) return { min: Math.min(...matches), max: Math.max(...matches) };
  if (/mas de|desde|arriba de|minimo/.test(t)) return { min: matches[0] };
  return { max: matches[0] };
}

export const detectStyles = (text: string) => STYLE_WORDS.filter(([, re]) => re.test(fold(text))).map(([s]) => s);

export async function detectBrands(text: string) {
  const brands = [...new Set((await Watch.findAll({ attributes: ['brand'] })).map((w) => w.brand))];
  const t = fold(text);
  return brands.filter((b) => t.includes(fold(b).split(/[ .&]/)[0]));
}
