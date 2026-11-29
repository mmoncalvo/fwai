// npm run db:seed — borra la base de desarrollo y carga datos de ejemplo.
import { sequelize } from '../server/db.js';
import { DEMO_PASSWORD, seed } from '../server/services/seed.js';

await seed();
console.log(`Datos de ejemplo cargados. Usuario: admin@demo.uy (contraseña ${DEMO_PASSWORD})`);
await sequelize.close();
