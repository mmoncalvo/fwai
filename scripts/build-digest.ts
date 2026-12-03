// npm run knowledge:digest — la IA resume todas las notas en el criterio experto (una sola llamada).
import { initDb, sequelize } from '../server/db.js';
import { buildDigest } from '../server/services/expert/learning.js';

await initDb();
const { text, meta } = await buildDigest();
console.log(`Criterio generado con ${meta.noteCount} notas (${meta.engine}):\n\n${text}`);
await sequelize.close();
