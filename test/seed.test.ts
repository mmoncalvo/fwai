import { afterAll, describe, expect, it } from 'vitest';
import { sequelize } from '../server/db.js';
import { DEMO_PASSWORD, seed } from '../server/services/seed.js';
import { app, request } from './helpers.js';

afterAll(async () => {
  await sequelize.close();
});

describe('datos de ejemplo', () => {
  it('el usuario demo entra con su contraseña', async () => {
    await seed();
    const r = await request(app).post('/api/auth/login').send({ email: 'admin@demo.uy', password: DEMO_PASSWORD });
    expect(r.status).toBe(200);
    expect(r.body.data.token).toBeTruthy();
  });
});
