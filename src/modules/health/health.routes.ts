import { Router, Request, Response, NextFunction } from 'express';
import { prisma } from '../../config/prisma';
import { sendSuccess } from '../../utils/response';
import { serviceUnavailable } from '../../utils/errors';

export const healthRouter = Router();

healthRouter.get('/', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    sendSuccess(
      res,
      {
        status: 'ok',
        database: 'connected',
        timestamp: new Date().toISOString(),
      },
      'Server dan koneksi database berjalan normal',
    );
  } catch {
    next(serviceUnavailable('Koneksi database sedang bermasalah.'));
  }
});
