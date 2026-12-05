// npm run db:seed — carga los datos de ejemplo si la base está vacía.
// npm run db:seed -- --force (o SEED_FORCE=1) borra la base primero y la vuelve a cargar.
import { config } from '../server/config.js';
import { sequelize } from '../server/db.js';
import { DEMO_PASSWORD, seed } from '../server/services/seed.js';

const force = process.argv.includes('--force') || process.env.SEED_FORCE === '1';
const where = config.database.dialect === 'postgres' ? `Postgres (${new URL(config.database.url).host})` : `SQLite (${config.database.storage})`;

const result = await seed({ force });
if (result.skipped) {
  console.log(`[seed] ${where} ya tiene datos: no se borra ni se carga nada. Para empezar de cero: npm run db:seed -- --force`);
} else {
  console.log(`[seed] ${where}${force ? ' borrada y' : ''} cargada con los datos de ejemplo`);
  console.log(`Memoria semántica: ${result.chunks} fragmentos indexados`);
  console.log(`Admin: admin@demo.uy (contraseña ${DEMO_PASSWORD})`);
}
await sequelize.close();
