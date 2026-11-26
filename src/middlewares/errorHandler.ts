import { Request, Response, NextFunction } from 'express';
import { Prisma } from '@prisma/client';
import multer from 'multer';
import { ZodError } from 'zod';
import { logger } from '../config/logger';
import { AppError } from '../utils/errors';
import { sendError } from '../utils/response';

export function notFoundHandler(req: Request, res: Response): void {
  sendError(res, 404, `Endpoint ${req.method} ${req.originalUrl} tidak ditemukan.`);
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  // 1. Express JSON SyntaxError (body JSON rusak) -> 400
  if (
    err instanceof SyntaxError &&
    'status' in err &&
    (err as { status?: number }).status === 400 &&
    'body' in err
  ) {
    sendError(res, 400, 'Format body JSON tidak valid atau rusak.');
    return;
  }

  // 2. Multer upload error -> 413 / 400
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      sendError(res, 413, 'Ukuran file melebihi batas maksimal 5MB.');
      return;
    }
    sendError(res, 400, `Gagal memproses file unggahan: ${err.message}`);
    return;
  }

  // 3. Zod validation error -> 422
  if (err instanceof ZodError) {
    const firstIssue = err.issues[0];
    const message = firstIssue
      ? `${firstIssue.path.length > 0 ? `${firstIssue.path.join('.')}: ` : ''}${firstIssue.message}`
      : 'Data yang dikirim tidak memenuhi aturan validasi.';
    sendError(res, 422, message);
    return;
  }

  // 4. Custom operational AppError
  if (err instanceof AppError) {
    sendError(res, err.statusCode, err.message);
    return;
  }

  // 5. Prisma known request errors -> 404 / 409 / 422
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2025') {
      sendError(res, 404, 'Data yang diminta tidak ditemukan.');
      return;
    }
    if (err.code === 'P2002') {
      sendError(res, 409, 'Data duplikat terdeteksi. Nilai unik tersebut sudah digunakan.');
      return;
    }
    if (err.code === 'P2003') {
      sendError(res, 422, 'Referensi data terkait tidak valid.');
      return;
    }
  }

  // 6. Unexpected server error -> 500 (never leak stack trace or raw DB error)
  logger.error({ err }, 'Unhandled internal server error');
  sendError(res, 500, 'Terjadi kesalahan internal pada server. Silakan coba kembali nanti.');
}
