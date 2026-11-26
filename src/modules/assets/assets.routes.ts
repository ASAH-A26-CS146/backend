import { Router, Request, Response, NextFunction } from 'express';
import { requireAdminAuth } from '../../middlewares/auth';
import { sendSuccess } from '../../utils/response';
import { statusToggleSchema } from '../../utils/validation';
import {
  createFlower,
  createWrapping,
  deleteFlower,
  deleteWrapping,
  flowerPayloadSchema,
  listFlowers,
  listWrappings,
  toggleFlowerStatus,
  toggleWrappingStatus,
  updateFlower,
  updateWrapping,
  wrappingPayloadSchema,
} from './assets.service';

export const publicAssetsRouter = Router();

publicAssetsRouter.get('/flowers', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await listFlowers(true);
    sendSuccess(res, data, 'Daftar aset bunga berhasil dimuat', 200);
  } catch (err) {
    next(err);
  }
});

publicAssetsRouter.get('/wrappings', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await listWrappings(true);
    sendSuccess(res, data, 'Daftar aset wrapping berhasil dimuat', 200);
  } catch (err) {
    next(err);
  }
});

export const adminAssetsRouter = Router();
adminAssetsRouter.use(requireAdminAuth);

// --- ADMIN FLOWERS ---
adminAssetsRouter.get('/flowers', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await listFlowers(false);
    sendSuccess(res, data, 'Daftar aset bunga berhasil dimuat', 200);
  } catch (err) {
    next(err);
  }
});

adminAssetsRouter.post('/flowers', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const payload = flowerPayloadSchema.parse(req.body);
    const data = await createFlower(payload);
    sendSuccess(res, data, 'Aset bunga berhasil ditambahkan', 201);
  } catch (err) {
    next(err);
  }
});

adminAssetsRouter.put('/flowers/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const payload = flowerPayloadSchema.parse(req.body);
    const data = await updateFlower(String(req.params.id), payload);
    sendSuccess(res, data, 'Aset bunga berhasil diperbarui', 200);
  } catch (err) {
    next(err);
  }
});

adminAssetsRouter.patch(
  '/flowers/:id/status',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { isActive } = statusToggleSchema.parse(req.body);
      const data = await toggleFlowerStatus(String(req.params.id), isActive);
      sendSuccess(res, data, 'Status aset bunga berhasil diperbarui', 200);
    } catch (err) {
      next(err);
    }
  },
);

adminAssetsRouter.delete('/flowers/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    await deleteFlower(String(req.params.id));
    sendSuccess(res, null, 'Aset bunga berhasil dihapus', 200);
  } catch (err) {
    next(err);
  }
});

// --- ADMIN WRAPPINGS ---
adminAssetsRouter.get('/wrappings', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await listWrappings(false);
    sendSuccess(res, data, 'Daftar aset wrapping berhasil dimuat', 200);
  } catch (err) {
    next(err);
  }
});

adminAssetsRouter.post('/wrappings', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const payload = wrappingPayloadSchema.parse(req.body);
    const data = await createWrapping(payload);
    sendSuccess(res, data, 'Aset wrapping berhasil ditambahkan', 201);
  } catch (err) {
    next(err);
  }
});

adminAssetsRouter.put('/wrappings/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const payload = wrappingPayloadSchema.parse(req.body);
    const data = await updateWrapping(String(req.params.id), payload);
    sendSuccess(res, data, 'Aset wrapping berhasil diperbarui', 200);
  } catch (err) {
    next(err);
  }
});

adminAssetsRouter.patch(
  '/wrappings/:id/status',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { isActive } = statusToggleSchema.parse(req.body);
      const data = await toggleWrappingStatus(String(req.params.id), isActive);
      sendSuccess(res, data, 'Status aset wrapping berhasil diperbarui', 200);
    } catch (err) {
      next(err);
    }
  },
);

adminAssetsRouter.delete(
  '/wrappings/:id',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      await deleteWrapping(String(req.params.id));
      sendSuccess(res, null, 'Aset wrapping berhasil dihapus', 200);
    } catch (err) {
      next(err);
    }
  },
);
