import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { User } from '../models/index.js';
import { HttpError } from '../middleware/errorHandler.js';
import { currentUserId, requireAuth, signToken } from '../middleware/requireAuth.js';
import { rateLimit } from '../middleware/rateLimit.js';
import { ok } from '../services/response.js';
import { loginSchema, registerSchema } from '../../shared/schemas.js';
import type { Me } from '../../shared/types.js';

export const authRoutes = Router();

const toMe = (user: User): Me => ({ user: { id: user.id, name: user.name, email: user.email } });

authRoutes.post('/register', rateLimit({ windowMs: 60_000, max: 20 }), async (req, res) => {
  const body = registerSchema.parse(req.body);
  // El admin no es público: solo se puede crear la primera cuenta; las demás, desde una sesión.
  if ((await User.count()) > 0) throw new HttpError(403, 'El registro está cerrado. Pedile acceso a quien administra la tienda.');
  const existing = await User.findOne({ where: { email: body.email.toLowerCase() } });
  if (existing) throw new HttpError(409, 'Ya existe una cuenta con ese correo');
  const user = await User.create({ email: body.email, name: body.name, passwordHash: await bcrypt.hash(body.password, 10) });
  ok(res, { token: signToken(user.id), ...toMe(user) }, 201);
});

authRoutes.post('/login', rateLimit({ windowMs: 60_000, max: 30 }), async (req, res) => {
  const { email, password } = loginSchema.parse(req.body);
  const user = await User.unscoped().findOne({ where: { email: email.toLowerCase() } });
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    throw new HttpError(401, 'Correo o contraseña incorrectos');
  }
  ok(res, { token: signToken(user.id) });
});

authRoutes.get('/me', requireAuth, async (req, res) => {
  const user = await User.findByPk(currentUserId(req));
  if (!user) throw new HttpError(401, 'Sesión inválida');
  ok(res, toMe(user));
});
