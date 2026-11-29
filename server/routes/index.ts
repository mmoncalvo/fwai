import { Router } from 'express';
import { authRoutes } from './auth.js';

export const apiRoutes = Router();
apiRoutes.get('/health', (_req, res) => {
  res.json({ success: true, data: { ok: true } });
});
apiRoutes.use('/auth', authRoutes);
