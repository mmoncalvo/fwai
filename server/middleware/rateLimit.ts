import type { NextFunction, Request, Response } from 'express';
import { config } from '../config.js';

/** Límite simple en memoria por IP. Alcanza para un solo proceso (PM2 fork). */
export function rateLimit({ windowMs, max }: { windowMs: number; max: number }) {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return (req: Request, res: Response, next: NextFunction) => {
    if (config.isTest) return next();
    const key = req.ip ?? 'unknown';
    const now = Date.now();
    const entry = hits.get(key);
    if (!entry || entry.resetAt < now) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    entry.count += 1;
    if (entry.count > max) {
      return res.status(429).json({ success: false, error: 'Demasiados intentos, probá en un minuto' });
    }
    next();
  };
}
