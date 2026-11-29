// npm run sources:sync — lee los canales activos, crea las fuentes nuevas y las procesa con la IA.
// Sirve para correrlo con cron además de la sincronización automática del servidor.
import { initDb, sequelize } from '../server/db.js';
import { syncAll } from '../server/services/sync.js';

await initDb();
const result = await syncAll();
console.log(result ? `Listo: ${result.channels} canales, ${result.created} fuentes nuevas, ${result.notes} notas` : 'Ya había una sincronización en curso');
await sequelize.close();
