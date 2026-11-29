// npm run knowledge:index — recalcula la memoria semántica (vectores) de todas las notas y fuentes.
import { initDb, sequelize } from '../server/db.js';
import { reindexAll } from '../server/services/memory.js';

await initDb();
console.log(`Memoria recalculada: ${await reindexAll()} fragmentos`);
await sequelize.close();
