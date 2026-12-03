import { Router } from 'express';
import { config } from '../config.js';
import type { SiteInfo } from '../../shared/types.js';
import { ok } from '../services/response.js';
import { adminRoutes } from './admin.js';
import { authRoutes } from './auth.js';
import { chatRoutes } from './chat.js';
import { watchRoutes } from './watches.js';

export const apiRoutes = Router();
apiRoutes.get('/health', (_req, res) => {
  res.json({ success: true, data: { ok: true } });
});
/** Datos públicos del sitio que necesita la web (contacto por WhatsApp). */
apiRoutes.get('/site', (_req, res) => {
  const site: SiteInfo = { whatsappNumber: config.whatsappNumber || null, publicUrl: config.publicUrl || null };
  ok(res, site);
});
apiRoutes.use('/auth', authRoutes);
apiRoutes.use('/chat', chatRoutes);
apiRoutes.use('/watches', watchRoutes);
apiRoutes.use('/admin', adminRoutes);
