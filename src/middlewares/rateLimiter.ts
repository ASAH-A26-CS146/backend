import rateLimit from 'express-rate-limit';
import { env } from '../config/env';

export function createPublicRateLimiter() {
  return rateLimit({
    windowMs: env.RATE_LIMIT_WINDOW_MS,
    max: env.RATE_LIMIT_PUBLIC_MAX,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        success: false,
        message: 'Terlalu banyak permintaan. Silakan coba kembali beberapa saat lagi.',
      });
    },
  });
}

export function createAuthRateLimiter() {
  return rateLimit({
    windowMs: env.RATE_LIMIT_WINDOW_MS,
    max: env.RATE_LIMIT_AUTH_MAX,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        success: false,
        message:
          'Terlalu banyak percobaan login. Silakan tunggu satu menit sebelum mencoba kembali.',
      });
    },
  });
}
