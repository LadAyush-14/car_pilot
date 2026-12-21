import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { loginStaff, logoutSession } from './auth.service';

const loginSchema = z
  .object({
    userId: z.string().trim().min(1).optional(),
    email: z.string().trim().min(1).optional(),
    password: z.string().min(1),
  })
  .refine((v) => Boolean(v.userId || v.email), {
    message: 'User ID is required',
    path: ['userId'],
  });

export const authRouter = Router();

authRouter.post('/login', validateBody(loginSchema), async (req, res, next) => {
  try {
    const result = await loginStaff(
      req.body.userId || req.body.email,
      req.body.password,
      req.headers['user-agent'],
      req.ip
    );
    res.json(result);
  } catch (err) {
    next(err);
  }
});

authRouter.post('/logout', requireAuth, async (req, res, next) => {
  try {
    if (req.sessionId) {
      await logoutSession(req.sessionId);
    }
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});
