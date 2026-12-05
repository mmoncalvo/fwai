// npm run rerank:bench -- [modelo]  (con RERANK=on)
// Mide RAM (RSS) y latencia del reranker y compara el orden de la búsqueda con el reordenado.
import { initDb } from '../server/db.js';
import { config } from '../server/config.js';
import { recall } from '../server/services/memory.js';
import { rerank } from '../server/services/rerank.js';

const mb = () => Math.round(process.memoryUsage().rss / 1048576);
const queries = ['¿Qué calibre tiene el Omega Speedmaster Professional?', '¿Qué referencia es el Submariner Date actual?', 'Reloj de vestir fino para un regalo', '¿Cómo detecto un Daytona falso?', 'diferencia entre Seamaster y Submariner'];
await initDb();
console.log(`Reranker ${config.rerank.enabled ? `${config.rerank.mode} ${config.rerank.model}` : 'APAGADO (usá RERANK=gemini o local)'} · RSS inicial ${mb()} MB`);
await recall('calentamiento de vectores', 4);
console.log(`Tras cargar embeddings: ${mb()} MB`);
for (const q of queries) {
  const t0 = Date.now();
  const base = await recall(q, 6);
  const tBase = Date.now() - t0;
  console.log(`\n? ${q}\n  búsqueda: ${tBase} ms · RSS ${mb()} MB`);
  base.slice(0, 3).forEach((h) => console.log(`   - ${h.content.slice(0, 90).replace(/\s+/g, ' ')}`));
}
void rerank;
process.exit(0);
