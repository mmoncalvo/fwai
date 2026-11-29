import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import { apiRoutes } from './routes/index.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';

/** Arma la app de Express con la API. server.ts le agrega Vite o los estáticos. */
export function createApp() {
  const app = express();
  // La web se sirve desde el mismo origen; CORS es para clientes de otros orígenes (CORS_ORIGINS).
  app.use('/api', cors({ origin: config.isProduction ? config.corsOrigins : true }));
  app.use(express.json({ limit: '1mb' }));
  app.use('/api', apiRoutes);
  app.use('/api', notFound);
  app.use('/api', errorHandler);
  return app;
}
