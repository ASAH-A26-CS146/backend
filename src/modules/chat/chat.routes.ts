import { Router, Request, Response, NextFunction } from 'express';
import { sendSuccess } from '../../utils/response';
import { chatRequestSchema, forwardChatToAiService } from './chat.service';

export const chatRouter = Router();

chatRouter.post('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const payload = chatRequestSchema.parse(req.body);
    const aiReply = await forwardChatToAiService(payload);
    sendSuccess(res, aiReply, 'Respons AI berhasil dibuat', 200);
  } catch (err) {
    next(err);
  }
});
