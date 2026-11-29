// Centraliza la configuración que viene del .env. Si falta algo usa un valor
// por defecto y lo avisa con el prefijo [config]. Es el único lugar que lee process.env.
import 'dotenv/config';
import os from 'node:os';
import path from 'node:path';

const isProduction = process.env.NODE_ENV === 'production';
const isTest = process.env.NODE_ENV === 'test' || !!process.env.VITEST;

function read(name: string, fallback: string, opts: { requiredInProduction?: boolean } = {}): string {
  const value = process.env[name];
  if (value) return value;
  if (isProduction && opts.requiredInProduction) throw new Error(`[config] Falta ${name} en producción`);
  if (!isTest) console.warn(`[config] ${name} no está definido; uso el valor por defecto`);
  return fallback;
}

// ------------------------------------------------------------- base de datos
// Mismo criterio que los otros proyectos: si DATABASE_URL es una URL de Postgres
// se usa Postgres (producción); si no, SQLite en ./database.sqlite (o DATABASE_PATH),
// que se crea sola. Las pruebas usan una SQLite temporal, o Postgres con TEST_POSTGRES=1.
const POSTGRES_URL = /^postgres(ql)?:\/\//i;

function database(): { dialect: 'postgres'; url: string } | { dialect: 'sqlite'; storage: string } {
  if (isTest) {
    if (process.env.TEST_POSTGRES === '1') {
      return { dialect: 'postgres', url: process.env.TEST_DATABASE_URL ?? 'postgres://fwai:fwai@localhost:5432/fwai_test' };
    }
    return { dialect: 'sqlite', storage: path.join(os.tmpdir(), `fwai-test-${process.pid}.sqlite`) };
  }
  const url = process.env.DATABASE_URL?.trim();
  if (url && POSTGRES_URL.test(url)) return { dialect: 'postgres', url };
  if (isProduction) throw new Error('[config] En producción hace falta DATABASE_URL con la URL de Postgres (postgres://…)');
  if (url) console.warn('[config] DATABASE_URL no es una URL de Postgres: uso SQLite local');
  return { dialect: 'sqlite', storage: path.resolve(process.env.DATABASE_PATH?.trim() || 'database.sqlite') };
}

export const config = {
  isProduction,
  isTest,
  port: Number(read('PORT', '3000')),
  database: database(),
  jwtSecret: read('JWT_SECRET', 'dev-secret-cambiar', { requiredInProduction: true }),
  /** Orígenes extra que pueden llamar a la API en producción. */
  corsOrigins: (process.env.CORS_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean),
};
