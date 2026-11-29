// Normaliza texto para buscar sin importar mayúsculas ni tildes.
export const fold = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

/** Palabras de búsqueda (sin las muy cortas ni las comunes). */
const STOP = new Set(['de', 'la', 'el', 'los', 'las', 'un', 'una', 'y', 'o', 'en', 'con', 'para', 'por', 'que', 'del', 'al', 'the', 'and', 'of', 'a', 'mi', 'me', 'es']);
export const terms = (q: string) => fold(q).split(/[^a-z0-9.]+/).filter((t) => t.length > 1 && !STOP.has(t));
