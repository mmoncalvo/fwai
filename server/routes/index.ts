import { Router } from 'express';
import { adminRoutes } from './admin.js';
import { authRoutes } from './auth.js';
import { chatRoutes } from './chat.js';
import { watchRoutes } from './watches.js';

export const apiRoutes = Router();
apiRoutes.get('/health', (_req, res) => {
  res.json({ success: true, data: { ok: true } });
});
apiRoutes.use('/auth', authRoutes);
apiRoutes.use('/chat', chatRoutes);
apiRoutes.use('/watches', watchRoutes);
apiRoutes.use('/admin', adminRoutes);
