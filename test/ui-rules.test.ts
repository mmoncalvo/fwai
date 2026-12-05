import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// Reglas de la interfaz que se pueden chequear leyendo el código de la web (src/).
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? files(full) : /\.(tsx?|jsx?)$/.test(name) ? [full] : [];
  });
}

describe('interfaz', () => {
  it('no usa los diálogos nativos del navegador (usar useConfirm con el AlertDialog de shadcn)', () => {
    const native = /\b(?:window\.)?(?:alert|confirm|prompt)\s*\(/;
    const offenders = files(path.resolve('src')).flatMap((file) =>
      readFileSync(file, 'utf8')
        .split('\n')
        .map((line, i) => ({ line, i }))
        // `confirm(` sin window. es el de useConfirm; lo nativo es window.confirm o un alert/prompt suelto
        .filter(({ line }) => native.test(line) && (/window\.(alert|confirm|prompt)/.test(line) || /(^|[^.\w])(alert|prompt)\s*\(/.test(line)))
        .map(({ i }) => `${path.relative(process.cwd(), file)}:${i + 1}`),
    );
    expect(offenders).toEqual([]);
  });
});
