import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { initDb, sequelize } from '../server/db.js';
import { app, auth, request } from './helpers.js';

beforeAll(async () => {
  await initDb({ reset: true });
});
afterAll(async () => {
  await sequelize.close();
});

describe('api', () => {
  it('responde el health check', async () => {
    const r = await request(app).get('/api/health');
    expect(r.body).toEqual({ success: true, data: { ok: true } });
  });

  it('devuelve 404 en español para rutas que no existen', async () => {
    const r = await request(app).get('/api/no-existe');
    expect(r.status).toBe(404);
    expect(r.body).toEqual({ success: false, error: 'No encontrado' });
  });
});

describe('cuentas', () => {
  let token = '';

  it('registra una cuenta y normaliza el correo', async () => {
    const r = await request(app).post('/api/auth/register').send({ name: 'Ana', email: 'Ana@Ejemplo.uy', password: 'secreta123' });
    expect(r.status).toBe(201);
    token = r.body.data.token;
    const me = await request(app).get('/api/auth/me').set(auth(token));
    expect(me.body.data.user).toMatchObject({ name: 'Ana', email: 'ana@ejemplo.uy' });
  });

  it('no permite registrar dos veces el mismo correo', async () => {
    const r = await request(app).post('/api/auth/register').send({ name: 'Ana', email: 'ana@ejemplo.uy', password: 'secreta123' });
    expect(r.status).toBe(409);
  });

  it('valida los datos con zod', async () => {
    const r = await request(app).post('/api/auth/register').send({ name: 'A', email: 'no', password: '1' });
    expect(r.status).toBe(400);
    expect(r.body.error).toBe('Datos inválidos');
  });

  it('inicia sesión y rechaza contraseña incorrecta', async () => {
    expect((await request(app).post('/api/auth/login').send({ email: 'ana@ejemplo.uy', password: 'secreta123' })).status).toBe(200);
    expect((await request(app).post('/api/auth/login').send({ email: 'ana@ejemplo.uy', password: 'mal' })).status).toBe(401);
  });

  it('exige sesión en /me', async () => {
    expect((await request(app).get('/api/auth/me')).status).toBe(401);
    expect((await request(app).get('/api/auth/me').set(auth('token-invalido'))).status).toBe(401);
  });
});
