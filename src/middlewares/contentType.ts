import { Request, Response, NextFunction } from 'express';
import { env } from '../config/env';
import { unsupportedMediaType } from '../utils/errors';

const METHODS_REQUIRING_BODY = new Set(['POST', 'PUT', 'PATCH']);

export function enforceContentType(req: Request, _res: Response, next: NextFunction): void {
  if (!METHODS_REQUIRING_BODY.has(req.method.toUpperCase())) {
    next();
    return;
  }

  const uploadPath = `${env.API_PREFIX}/admin/media/upload`;
  const logoutPath = `${env.API_PREFIX}/admin/auth/logout`;
  const contentType = (req.headers['content-type'] || '').toLowerCase();

  if (req.path === uploadPath) {
    if (!contentType.includes('multipart/form-data')) {
      next(
        unsupportedMediaType(
          'Endpoint upload media mewajibkan header Content-Type: multipart/form-data.',
        ),
      );
      return;
    }
    next();
    return;
  }

  if (req.path === logoutPath) {
    const contentLength = Number(req.headers['content-length'] || 0);
    if (!contentType && contentLength === 0) {
      next();
      return;
    }
    if (contentType && !contentType.includes('application/json')) {
      next(
        unsupportedMediaType(
          'Header Content-Type tidak didukung. Gunakan application/json.',
        ),
      );
      return;
    }
    next();
    return;
  }

  if (!contentType.includes('application/json')) {
    next(
      unsupportedMediaType(
        'Header Content-Type wajib bernilai application/json untuk permintaan ini.',
      ),
    );
    return;
  }

  next();
}
