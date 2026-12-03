import { Router, Request, Response, NextFunction } from 'express';
import { requireAdminAuth } from '../../middlewares/auth';
import { sendSuccess } from '../../utils/response';
import { statusToggleSchema } from '../../utils/validation';
import {
  createFiller,
  createFlower,
  createOther,
  createWrapping,
  deleteFiller,
  deleteFlower,
  deleteOther,
  deleteWrapping,
  fillerPayloadSchema,
  flowerPayloadSchema,
  listFillers,
  listFlowers,
  listOthers,
  listWrappings,
  otherPayloadSchema,
  toggleFillerStatus,
  toggleFlowerStatus,
  toggleOtherStatus,
  toggleWrappingStatus,
  updateFiller,
  updateFlower,
  updateOther,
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

publicAssetsRouter.get('/fillers', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await listFillers(true);
    sendSuccess(res, data, 'Daftar aset filler berhasil dimuat', 200);
  } catch (err) {
    next(err);
  }
});

publicAssetsRouter.get('/others', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await listOthers(true);
    sendSuccess(res, data, 'Daftar aset others berhasil dimuat', 200);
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

// --- ADMIN FILLERS ---
adminAssetsRouter.get('/fillers', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await listFillers(false);
    sendSuccess(res, data, 'Daftar aset filler berhasil dimuat', 200);
  } catch (err) {
    next(err);
  }
});

adminAssetsRouter.post('/fillers', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const payload = fillerPayloadSchema.parse(req.body);
    const data = await createFiller(payload);
    sendSuccess(res, data, 'Aset filler berhasil ditambahkan', 201);
  } catch (err) {
    next(err);
  }
});

adminAssetsRouter.put('/fillers/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const payload = fillerPayloadSchema.parse(req.body);
    const data = await updateFiller(String(req.params.id), payload);
    sendSuccess(res, data, 'Aset filler berhasil diperbarui', 200);
  } catch (err) {
    next(err);
  }
});

adminAssetsRouter.patch(
  '/fillers/:id/status',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { isActive } = statusToggleSchema.parse(req.body);
      const data = await toggleFillerStatus(String(req.params.id), isActive);
      sendSuccess(res, data, 'Status aset filler berhasil diperbarui', 200);
    } catch (err) {
      next(err);
    }
  },
);

adminAssetsRouter.delete('/fillers/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    await deleteFiller(String(req.params.id));
    sendSuccess(res, null, 'Aset filler berhasil dihapus', 200);
  } catch (err) {
    next(err);
  }
});

// --- ADMIN OTHERS ---
adminAssetsRouter.get('/others', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await listOthers(false);
    sendSuccess(res, data, 'Daftar aset others berhasil dimuat', 200);
  } catch (err) {
    next(err);
  }
});

adminAssetsRouter.post('/others', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const payload = otherPayloadSchema.parse(req.body);
    const data = await createOther(payload);
    sendSuccess(res, data, 'Aset other berhasil ditambahkan', 201);
  } catch (err) {
    next(err);
  }
});

adminAssetsRouter.put('/others/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const payload = otherPayloadSchema.parse(req.body);
    const data = await updateOther(String(req.params.id), payload);
    sendSuccess(res, data, 'Aset other berhasil diperbarui', 200);
  } catch (err) {
    next(err);
  }
});

adminAssetsRouter.patch(
  '/others/:id/status',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { isActive } = statusToggleSchema.parse(req.body);
      const data = await toggleOtherStatus(String(req.params.id), isActive);
      sendSuccess(res, data, 'Status aset other berhasil diperbarui', 200);
    } catch (err) {
      next(err);
    }
  },
);

adminAssetsRouter.delete('/others/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    await deleteOther(String(req.params.id));
    sendSuccess(res, null, 'Aset other berhasil dihapus', 200);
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
