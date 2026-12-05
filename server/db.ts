import 'reflect-metadata';
import fs from 'node:fs';
import path from 'node:path';
import { Sequelize } from 'sequelize-typescript';
import { config } from './config.js';
import { models } from './models/index.js';

const db = config.database;
if (db.dialect === 'sqlite') fs.mkdirSync(path.dirname(db.storage), { recursive: true });

export const isPostgres = db.dialect === 'postgres';

export const sequelize =
  db.dialect === 'postgres'
    ? new Sequelize(db.url, { dialect: 'postgres', logging: false, models, define: { underscored: true } })
    : new Sequelize({ dialect: 'sqlite', storage: db.storage, logging: false, models, define: { underscored: true } });

/**
 * Crea las tablas que faltan. En Postgres además ajusta columnas (alter); en
 * SQLite no, porque alter recrea tablas y rompe claves foráneas: si cambia un
 * modelo se resetea la base con `npm run db:seed -- --force` (la SQLite se crea sola).
 */
export async function initDb(opts: { reset?: boolean } = {}) {
  await sequelize.authenticate();
  if (opts.reset) return void (await sequelize.sync({ force: true }));
  await sequelize.sync(isPostgres ? { alter: true } : {});
}
