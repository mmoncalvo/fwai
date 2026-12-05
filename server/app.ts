import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import { config } from './config.js';
import { apiRoutes } from './routes/index.js';
import { ogRoutes, pageRoutes, type IndexHtml } from './routes/pages.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import { wireLiveEvents } from './services/live.js';

/**
 * Arma la app de Express con la API. server.ts le agrega Vite o los estáticos; con `indexHtml`
 * también sirve las páginas públicas de los relojes con sus metadatos para compartir.
 */
export function createApp(opts: { indexHtml?: IndexHtml } = {}) {
  wireLiveEvents();
  const app = express();
  app.disable('x-powered-by');
  // if (!config.isProduction && !config.isTest) app.use(morgan('dev'));
  app.use(morgan('dev'));
  // La web se sirve desde el mismo origen; CORS es para clientes de otros orígenes (CORS_ORIGINS).
  app.use('/api', cors({ origin: config.isProduction ? config.corsOrigins : true }));
  app.use(express.json({ limit: '1mb' }));
  // Fotos del stock: las de ejemplo (en git) y las subidas desde el admin.
  app.use('/data/images', express.static(config.imagesDir, { maxAge: '7d', fallthrough: false }));
  app.use('/data/uploads', express.static(config.uploadsDir, { maxAge: '7d', fallthrough: false }));
  app.use('/og', ogRoutes);
  if (opts.indexHtml) app.use(pageRoutes(opts.indexHtml));
  app.use('/api', apiRoutes);
  app.use('/api', notFound);
  app.use('/api', errorHandler);
  return app;
}
