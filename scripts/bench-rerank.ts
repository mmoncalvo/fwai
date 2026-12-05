// npm run rerank:bench -- [modelo]   (con RERANK=gemini o RERANK=local)
// Mide la latencia de recall() con y sin rerank sobre las mismas consultas, cuántas llamadas extra hace
// el reranker y cómo cambia el top 3. En modo local también mide la RAM (RSS): tras cargar los embeddings,
// tras cargar el reranker y el pico. El modelo local sale del argumento, de RERANK_MODEL o de config.ts.
import { initDb } from '../server/db.js';
import { config } from '../server/config.js';
import { recall } from '../server/services/memory.js';
import { rerankStats } from '../server/services/rerank.js';

const mode = config.rerank.mode;
if (mode === 'off') {
  console.log('Reranker apagado: usá RERANK=gemini o RERANK=local.');
  process.exit(1);
}
if (mode === 'local') config.rerank.model = process.argv[2]?.trim() || config.rerank.model;
const label = mode === 'gemini' ? 'gemini' : `local ${config.rerank.model}`;

const mb = (n = process.memoryUsage().rss) => Math.round(n / 1048576);
let peak = 0;
const sampler = setInterval(() => (peak = Math.max(peak, process.memoryUsage().rss)), 20);

const queries = [
  '¿Qué calibre tiene el Omega Speedmaster Professional?',
  '¿Qué referencia es el Submariner Date actual?',
  'Reloj de vestir fino para un regalo',
  '¿Cómo detecto un Daytona falso?',
  'diferencia entre Seamaster y Submariner',
];
const short = (s: string) => s.slice(0, 90).replace(/\s+/g, ' ');
const avg = (xs: number[]) => Math.round(xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length));

await initDb();
config.rerank.enabled = false;
console.log(`Reranker ${label} · RSS inicial ${mb()} MB`);
await recall('calentamiento de vectores', 4);
const rssEmb = mb();
console.log(`Tras cargar embeddings (${config.embeddings.model}): ${rssEmb} MB`);

config.rerank.enabled = true;
let t0 = Date.now();
await recall('calentamiento del reranker', 4);
const warmMs = Date.now() - t0;
const rssRerank = mb();
console.log(`Tras el primer rerank: ${rssRerank} MB (+${rssRerank - rssEmb} MB) · ${warmMs} ms`);

const tOff: number[] = [];
const tOn: number[] = [];
let changed = 0;
const before = { ...rerankStats };
for (const q of queries) {
  config.rerank.enabled = false;
  t0 = Date.now();
  const base = await recall(q, 6);
  tOff.push(Date.now() - t0);
  config.rerank.enabled = true;
  t0 = Date.now();
  const ranked = await recall(q, 6);
  tOn.push(Date.now() - t0);
  const top = (xs: typeof base) => xs.slice(0, 3).map((h) => h.content);
  const same = JSON.stringify(top(base)) === JSON.stringify(top(ranked));
  if (!same) changed++;
  console.log(`\n? ${q}\n  sin rerank ${tOff.at(-1)} ms · con rerank ${tOn.at(-1)} ms · RSS ${mb()} MB · top 3 ${same ? 'igual' : 'CAMBIA'}`);
  console.log('  búsqueda:');
  base.slice(0, 3).forEach((h) => console.log(`   - ${short(h.content)}`));
  if (!same) {
    console.log('  reordenado:');
    ranked.slice(0, 3).forEach((h) => console.log(`   - ${short(h.content)}`));
  }
}
clearInterval(sampler);
const calls = rerankStats.calls - before.calls;
const failures = rerankStats.failures - before.failures;
const extra = mode === 'gemini' ? `${calls} llamadas a Gemini (${(calls / queries.length).toFixed(1)} por búsqueda)` : `${calls} pasadas del cross-encoder`;
console.log(
  `\nRESUMEN ${label}: ${extra}, ${failures} fallas · búsqueda sin rerank ${avg(tOff)} ms · con rerank ${avg(tOn)} ms (+${avg(tOn) - avg(tOff)} ms)` +
    ` · top 3 cambia en ${changed}/${queries.length} · RSS embeddings ${rssEmb} MB · con reranker ${rssRerank} MB · pico ${mb(peak)} MB`,
);
process.exit(0);
