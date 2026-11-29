import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export function notFound(_req: Request, res: Response) {
  res.status(404).json({ success: false, error: 'No encontrado' });
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) return res.status(err.status).json({ success: false, error: err.message });
  if (err instanceof ZodError) return res.status(400).json({ success: false, error: 'Datos inválidos', details: err.issues });
  if (err instanceof SyntaxError) return res.status(400).json({ success: false, error: 'JSON inválido' });
  console.error(err);
  res.status(500).json({ success: false, error: 'Error interno' });
}
