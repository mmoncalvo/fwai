// Datos de ejemplo para desarrollo: borra la base y carga lo mínimo para entrar.
import bcrypt from 'bcryptjs';
import { initDb } from '../db.js';
import { User } from '../models/index.js';

export const DEMO_PASSWORD = 'demo12345';

export async function seed() {
  await initDb({ reset: true });
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  await User.create({ email: 'admin@demo.uy', name: 'Admin Demo', passwordHash });
}
