import { Router, Request, Response, NextFunction } from 'express';
import { requireAdminAuth } from '../../middlewares/auth';
import { sendSuccess } from '../../utils/response';
import {
  aiChatRequestSchema,
  aiSelectionRequestSchema,
  checkAiServiceHealth,
  forwardAiChat,
  forwardAiSelection,
  listAiChatHistory,
} from './ai.service';

export const aiRouter = Router();

function extractClientIp(req: Request): string {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim().length > 0) {
    const first = xff.split(',')[0]?.trim();
    if (first) return first;
  } else if (Array.isArray(xff) && xff.length > 0) {
    const first = xff[0]?.split(',')[0]?.trim();
    if (first) return first;
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

aiRouter.get('/health', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await checkAiServiceHealth();
    res.status(result.statusCode).json(result.body);
  } catch (err) {
    next(err);
  }
});

aiRouter.post('/chat', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const payload = aiChatRequestSchema.parse(req.body);
    const clientIp = extractClientIp(req);
    const result = await forwardAiChat(payload, clientIp);

    if (result.retryAfter) {
      res.setHeader('Retry-After', result.retryAfter);
    }
    res.status(result.statusCode).json(result.body);
  } catch (err) {
    next(err);
  }
});

aiRouter.post('/selection', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const payload = aiSelectionRequestSchema.parse(req.body);
    const clientIp = extractClientIp(req);
    const result = await forwardAiSelection(payload, clientIp);

    if (result.retryAfter) {
      res.setHeader('Retry-After', result.retryAfter);
    }
    res.status(result.statusCode).json(result.body);
  } catch (err) {
    next(err);
  }
});

export const adminAiRouter = Router();
adminAiRouter.use(requireAdminAuth);

adminAiRouter.get('/history', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const rawLimit =
      typeof req.query.limit === 'string' ? Number.parseInt(req.query.limit, 10) : 50;
    const limit = Number.isFinite(rawLimit) ? rawLimit : 50;
    const sessionId =
      typeof req.query.sessionId === 'string' ? req.query.sessionId : undefined;
    const data = await listAiChatHistory({ sessionId, limit });
    sendSuccess(res, data, 'Riwayat layanan AI berhasil dimuat', 200);
  } catch (err) {
    next(err);
  }
});
