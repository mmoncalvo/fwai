// npm run db:seed — borra la base de desarrollo y carga datos de ejemplo.
import { sequelize } from '../server/db.js';
import { DEMO_PASSWORD, seed } from '../server/services/seed.js';

const { chunks } = await seed();
console.log(`Memoria semántica: ${chunks} fragmentos indexados`);
console.log(`Datos de ejemplo cargados: stock, fuentes y notas. Admin: admin@demo.uy (contraseña ${DEMO_PASSWORD})`);
await sequelize.close();
