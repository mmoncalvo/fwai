// Validaciones compartidas: las usa la API y los formularios (react-hook-form).
import { z } from 'zod';

export const loginSchema = z.object({
  email: z.email('Escribí un correo válido'),
  password: z.string().min(1, 'Escribí tu contraseña'),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const registerSchema = z.object({
  name: z.string().trim().min(2, 'Escribí tu nombre'),
  email: z.email('Escribí un correo válido'),
  password: z.string().min(8, 'Al menos 8 caracteres'),
});
export type RegisterInput = z.infer<typeof registerSchema>;
