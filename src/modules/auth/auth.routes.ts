import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { createAuthRateLimiter } from '../../middlewares/rateLimiter';
import { AuthenticatedRequest, requireAdminAuth } from '../../middlewares/auth';
import { loginAdmin, revokeAdminToken } from './auth.service';
import { sendSuccess } from '../../utils/response';
import { unauthorized } from '../../utils/errors';

const SQLI_PATTERN = /('|--|;|\/\*|\*\/|\b(OR|AND|UNION|SELECT|DROP|INSERT|DELETE)\b\s+\d+\s*=\s*\d+)/i;

const loginSchema = z.object({
  email: z
    .string({
      required_error: 'Email wajib diisi',
      invalid_type_error: 'Email harus berupa teks',
    })
    .trim()
    .min(1, 'Email wajib diisi')
    .email('Format email tidak valid'),
  password: z
    .string({
      required_error: 'Kata sandi wajib diisi',
      invalid_type_error: 'Kata sandi harus berupa teks',
    })
    .min(1, 'Kata sandi wajib diisi'),
});

export function createAuthRouter(): Router {
  const router = Router();
  const authRateLimiter = createAuthRateLimiter();

  router.post('/login', authRateLimiter, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const rawEmail = typeof req.body?.email === 'string' ? req.body.email : '';
      const rawPassword = typeof req.body?.password === 'string' ? req.body.password : '';

      if (SQLI_PATTERN.test(rawEmail) || SQLI_PATTERN.test(rawPassword)) {
        throw unauthorized('Email atau kata sandi tidak valid.');
      }

      const parsed = loginSchema.parse(req.body);
      const result = await loginAdmin(parsed.email, parsed.password);
      sendSuccess(res, result, 'Berhasil masuk ke dashboard admin', 200);
    } catch (err) {
      next(err);
    }
  });

  router.get('/me', requireAdminAuth, (req: AuthenticatedRequest, res: Response) => {
    sendSuccess(res, { admin: req.admin }, 'Sesi admin masih aktif', 200);
  });

  router.post(
    '/logout',
    requireAdminAuth,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        if (req.authToken) {
          await revokeAdminToken(req.authToken, req.authTokenExp);
        }
        sendSuccess(res, null, 'Berhasil keluar', 200);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
