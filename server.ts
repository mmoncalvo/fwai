// Punto de entrada: Express con la API en /api y la web en el mismo puerto.
// En desarrollo monta Vite como middleware; en producción sirve dist/.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { config } from './server/config.js';
import { initDb } from './server/db.js';
import { createApp } from './server/app.js';
import { startSyncSchedule } from './server/services/sync.js';

const root = path.dirname(fileURLToPath(import.meta.url));

async function main() {
  await initDb();
  const db = config.database;
  console.log(`[db] ${db.dialect === 'postgres' ? `Postgres en ${new URL(db.url).host}` : `SQLite en ${db.storage}`}`);

  if (config.isProduction) {
    const dist = path.join(root, 'dist');
    const html = await fs.readFile(path.join(dist, 'index.html'), 'utf8');
    const app = createApp({ indexHtml: async () => html });
    app.use(express.static(dist));
    app.get(/^(?!\/(api|data|og)(\/|$)).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
    listen(app);
  } else {
    const { createServer } = await import('vite');
    // Vite rechaza los Host desconocidos: se permiten los túneles habituales (para probar desde el
    // celular o la vista previa de WhatsApp) y el dominio de PUBLIC_URL.
    const tunnels = ['.trycloudflare.com', '.ngrok-free.app', '.ngrok.app', '.ngrok.io', '.loca.lt'];
    const allowedHosts = config.publicUrl ? [...tunnels, new URL(config.publicUrl).hostname] : tunnels;
    const vite = await createServer({ server: { middlewareMode: true, allowedHosts }, appType: 'spa' });
    // Las páginas de los relojes pasan por Vite igual que el resto, con los metadatos ya puestos.
    const indexHtml = async (url: string) => vite.transformIndexHtml(url, await fs.readFile(path.join(root, 'index.html'), 'utf8'));
    const app = createApp({ indexHtml });
    app.use(vite.middlewares);
    listen(app);
  }
}

function listen(app: express.Express) {
  startSyncSchedule(config.syncIntervalMinutes);
  app.listen(config.port, () => {
    console.log(`fwai escuchando en http://localhost:${config.port}`);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
