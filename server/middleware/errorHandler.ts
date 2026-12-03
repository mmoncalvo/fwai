import type { NextFunction, Request, Response } from 'express';
import { MulterError } from 'multer';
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
  if (err instanceof MulterError) {
    const message = err.code === 'LIMIT_FILE_SIZE' ? 'La foto supera los 10 MB' : err.code === 'LIMIT_FILE_COUNT' ? 'Demasiadas fotos en una sola subida' : 'No se pudo recibir el archivo';
    return res.status(400).json({ success: false, error: message });
  }
  // body-parser: cuerpo más grande que el límite de la ruta (JSON o audio del dictado)
  if ((err as { type?: string }).type === 'entity.too.large') return res.status(413).json({ success: false, error: 'El envío es demasiado grande' });
  if (err instanceof SyntaxError) return res.status(400).json({ success: false, error: 'JSON inválido' });
  console.error(err);
  res.status(500).json({ success: false, error: 'Error interno' });
}
