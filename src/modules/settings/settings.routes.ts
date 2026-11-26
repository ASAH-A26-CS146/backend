import { Router, Request, Response, NextFunction } from 'express';
import { requireAdminAuth } from '../../middlewares/auth';
import { sendSuccess } from '../../utils/response';
import {
  getStoreSettings,
  storeSettingsPayloadSchema,
  updateStoreSettings,
} from './settings.service';

export const publicSettingsRouter = Router();

publicSettingsRouter.get('/', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await getStoreSettings();
    sendSuccess(res, data, 'Pengaturan toko berhasil dimuat', 200);
  } catch (err) {
    next(err);
  }
});

export const adminSettingsRouter = Router();
adminSettingsRouter.use(requireAdminAuth);

adminSettingsRouter.get('/', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await getStoreSettings();
    sendSuccess(res, data, 'Pengaturan toko berhasil dimuat', 200);
  } catch (err) {
    next(err);
  }
});

adminSettingsRouter.put('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const payload = storeSettingsPayloadSchema.parse(req.body);
    const data = await updateStoreSettings(payload);
    sendSuccess(res, data, 'Pengaturan toko berhasil diperbarui', 200);
  } catch (err) {
    next(err);
  }
});
