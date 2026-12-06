import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// Contraste WCAG AA de la paleta (src/index.css) en claro y oscuro.
// Textos ≥ 4.5:1; bordes de campos y anillo de foco ≥ 3:1 (componentes de interfaz).

type Rgb = [number, number, number];
type Tokens = Record<string, string>;

function oklchToSrgb(L: number, C: number, H: number): Rgb {
  const h = (H * Math.PI) / 180;
  const a = C * Math.cos(h);
  const b = C * Math.sin(h);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lin = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  const enc = (x: number) => (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);
  return lin.map((x) => Math.min(1, Math.max(0, enc(Math.max(0, x))))) as Rgb;
}

function parse(value: string): { rgb: Rgb; alpha: number } {
  const m = value.trim().match(/^oklch\(([\d.]+) ([\d.]+) ([\d.]+)(?: \/ ([\d.]+)%)?\)$/);
  if (!m) throw new Error(`Color no soportado: ${value}`);
  return { rgb: oklchToSrgb(+m[1], +m[2], +m[3]), alpha: m[4] ? +m[4] / 100 : 1 };
}

const over = (fg: Rgb, a: number, bg: Rgb): Rgb => fg.map((c, i) => c * a + bg[i] * (1 - a)) as Rgb;
const luminance = (rgb: Rgb) => {
  const [r, g, b] = rgb.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (x: Rgb, y: Rgb) => {
  const [hi, lo] = [luminance(x), luminance(y)].sort((p, q) => q - p);
  return (hi + 0.05) / (lo + 0.05);
};

function block(css: string, selector: string): Tokens {
  const start = css.indexOf(`${selector} {`);
  const body = css.slice(start, css.indexOf('\n}', start));
  return Object.fromEntries([...body.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2]]));
}

/** `token` o `token/NN` (opacidad de Tailwind) sobre un fondo ya resuelto. */
function resolve(spec: string, tokens: Tokens, under?: Rgb): Rgb {
  const [name, pct] = spec.split('/');
  let value = tokens[name];
  if (!value) throw new Error(`Falta el token --${name}`);
  while (value.startsWith('var(--')) value = tokens[value.slice(6, -1)];
  const { rgb, alpha } = parse(value);
  const a = alpha * (pct ? +pct / 100 : 1);
  if (a >= 1) return rgb;
  if (!under) throw new Error(`${spec} es transparente y necesita un fondo`);
  return over(rgb, a, under);
}

// [texto o borde, fondo, mínimo, fondo de debajo si el fondo es transparente]
const PAIRS: [string, string, number, string?][] = [
  ['foreground', 'background', 4.5],
  ['foreground', 'card', 4.5],
  ['popover-foreground', 'popover', 4.5],
  ['muted-foreground', 'background', 4.5],
  ['muted-foreground', 'card', 4.5],
  ['muted-foreground', 'muted', 4.5],
  ['muted-foreground', 'popover', 4.5],
  ['primary-foreground', 'primary', 4.5],
  ['primary', 'background', 4.5],
  ['secondary-foreground', 'secondary', 4.5],
  ['accent-foreground', 'accent', 4.5],
  ['foreground', 'accent', 4.5],
  ['bubble-foreground', 'bubble', 4.5],
  ['bubble-foreground', 'background', 4.5],
  ['gold', 'background', 4.5],
  ['gold', 'card', 4.5],
  ['success-foreground', 'success/15', 4.5, 'card'],
  ['warning-foreground', 'warning/15', 4.5, 'card'],
  ['destructive', 'destructive/10', 4.5, 'card'],
  ['destructive', 'card', 4.5],
  ['destructive-foreground', 'destructive', 4.5],
  ['input', 'card', 3],
  ['input', 'background', 3],
  ['ring', 'background', 3],
  ['ring', 'card', 3],
  ['sidebar-foreground', 'sidebar', 4.5],
  ['sidebar-primary', 'sidebar', 4.5],
  ['sidebar-primary-foreground', 'sidebar-primary', 4.5],
  ['sidebar-accent-foreground', 'sidebar-accent', 4.5, 'sidebar'],
];

describe('paleta', () => {
  const css = readFileSync(path.resolve('src/index.css'), 'utf8');
  const light = block(css, ':root');
  const themes: [string, Tokens][] = [
    ['claro', light],
    ['oscuro', { ...light, ...block(css, '.dark') }],
  ];
  for (const [theme, tokens] of themes) {
    it(`cumple WCAG AA en modo ${theme}`, () => {
      const failures = PAIRS.flatMap(([fg, bg, min, base]) => {
        const back = resolve(bg, tokens, base ? resolve(base, tokens) : undefined);
        const r = ratio(resolve(fg, tokens, back), back);
        return r < min ? [`${fg} sobre ${bg}: ${r.toFixed(2)} (mínimo ${min})`] : [];
      });
      expect(failures).toEqual([]);
    });
  }
});
