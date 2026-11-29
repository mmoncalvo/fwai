import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { HttpError } from './errorHandler.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      userId?: string;
    }
  }
}

export function signToken(userId: string): string {
  return jwt.sign({ sub: userId }, config.jwtSecret, { expiresIn: '30d' });
}

/** Exige el token Bearer. Lo usan la web y la app Android por igual. */
export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const header = req.header('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) throw new HttpError(401, 'Falta iniciar sesión');
  try {
    const payload = jwt.verify(token, config.jwtSecret) as { sub: string };
    req.userId = payload.sub;
  } catch {
    throw new HttpError(401, 'Sesión vencida o inválida');
  }
  next();
}

/**
 * Para descargar archivos desde <img src> o un enlace, que no mandan el header:
 * acepta también ?token=. Usar solo en rutas GET de archivos.
 */
export function allowQueryToken(req: Request, _res: Response, next: NextFunction) {
  const token = typeof req.query.token === 'string' ? req.query.token : null;
  if (token && !req.header('authorization')) req.headers.authorization = `Bearer ${token}`;
  next();
}

export function currentUserId(req: Request): string {
  if (!req.userId) throw new HttpError(401, 'Falta iniciar sesión');
  return req.userId;
}
