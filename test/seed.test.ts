import { afterAll, describe, expect, it } from 'vitest';
import { sequelize } from '../server/db.js';
import { User, Watch } from '../server/models/index.js';
import { DEMO_PASSWORD, seed } from '../server/services/seed.js';
import { app, request } from './helpers.js';

afterAll(async () => {
  await sequelize.close();
});

describe('datos de ejemplo', () => {
  it('el usuario demo entra con su contraseña', async () => {
    await seed({ force: true });
    const r = await request(app).post('/api/auth/login').send({ email: 'admin@demo.uy', password: DEMO_PASSWORD });
    expect(r.status).toBe(200);
    expect(r.body.data.token).toBeTruthy();
  });

  it('sin force no borra una base con datos (deploy seguro)', async () => {
    await seed({ force: true });
    await Watch.update({ model: 'Editado a mano' }, { where: {} });
    const users = await User.count();
    expect(await seed()).toEqual({ skipped: true });
    expect(await User.count()).toBe(users);
    expect(await Watch.count({ where: { model: 'Editado a mano' } })).toBeGreaterThan(0);
  });
});
