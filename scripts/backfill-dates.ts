// npm run sources:dates — completa la fecha de publicación de las fuentes que no la tienen
// (YouTube desde la página del video; TikTok e Instagram desde el id del enlace).
import { initDb, sequelize } from '../server/db.js';
import { backfillPublishedDates } from '../server/services/sync.js';

await initDb();
const r = await backfillPublishedDates();
console.log(`Listo: ${r.checked} fuentes sin fecha, ${r.filled} completadas${r.failed ? `, ${r.failed} no respondieron` : ''}`);
await sequelize.close();
