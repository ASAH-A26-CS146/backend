import multer from 'multer';
import { env } from '../config/env';

export const memoryUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: env.MAX_UPLOAD_SIZE_BYTES,
    files: 1,
  },
});
