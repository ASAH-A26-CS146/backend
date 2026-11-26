import { Router, Request, Response, NextFunction } from 'express';
import { requireAdminAuth } from '../../middlewares/auth';
import { memoryUpload } from '../../middlewares/upload';
import { processAndUploadMedia } from './media.service';
import { sendSuccess } from '../../utils/response';

export const mediaRouter = Router();

mediaRouter.post(
  '/upload',
  requireAdminAuth,
  memoryUpload.single('file'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await processAndUploadMedia({
        file: req.file,
        folder: req.body?.folder,
      });
      sendSuccess(res, result, 'Gambar berhasil diunggah', 201);
    } catch (err) {
      next(err);
    }
  },
);
