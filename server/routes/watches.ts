import { Router } from 'express';
import { Watch } from '../models/index.js';
import { HttpError } from '../middleware/errorHandler.js';
import { ok } from '../services/response.js';
import { toWatchDTO } from '../services/watches.js';

/** Stock público: lo que se ve en el chat (solo disponibles y reservados). */
export const watchRoutes = Router();

watchRoutes.get('/', async (_req, res) => {
  const rows = await Watch.findAll({ where: { status: ['available', 'reserved'] }, order: [['priceUsd', 'ASC']] });
  ok(res, rows.map(toWatchDTO));
});

watchRoutes.get('/:slug', async (req, res) => {
  const w = await Watch.findOne({ where: { slug: String(req.params.slug) } });
  if (!w || w.status === 'sold') throw new HttpError(404, 'No encontré ese reloj');
  ok(res, toWatchDTO(w));
});
