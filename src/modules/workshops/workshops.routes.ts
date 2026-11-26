import { Router, Request, Response, NextFunction } from 'express';
import { requireAdminAuth } from '../../middlewares/auth';
import { sendSuccess } from '../../utils/response';
import { statusToggleSchema } from '../../utils/validation';
import {
  createWorkshop,
  deleteWorkshop,
  listWorkshops,
  toggleWorkshopStatus,
  updateWorkshop,
  workshopPayloadSchema,
} from './workshops.service';

export const publicWorkshopsRouter = Router();

publicWorkshopsRouter.get('/', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await listWorkshops(true);
    sendSuccess(res, data, 'Daftar jadwal workshop berhasil dimuat', 200);
  } catch (err) {
    next(err);
  }
});

export const adminWorkshopsRouter = Router();
adminWorkshopsRouter.use(requireAdminAuth);

adminWorkshopsRouter.get('/', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await listWorkshops(false);
    sendSuccess(res, data, 'Daftar jadwal workshop berhasil dimuat', 200);
  } catch (err) {
    next(err);
  }
});

adminWorkshopsRouter.post('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const payload = workshopPayloadSchema.parse(req.body);
    const data = await createWorkshop(payload);
    sendSuccess(res, data, 'Jadwal workshop berhasil ditambahkan', 201);
  } catch (err) {
    next(err);
  }
});

adminWorkshopsRouter.put('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const payload = workshopPayloadSchema.parse(req.body);
    const data = await updateWorkshop(String(req.params.id), payload);
    sendSuccess(res, data, 'Jadwal workshop berhasil diperbarui', 200);
  } catch (err) {
    next(err);
  }
});

adminWorkshopsRouter.patch(
  '/:id/status',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { isActive } = statusToggleSchema.parse(req.body);
      const data = await toggleWorkshopStatus(String(req.params.id), isActive);
      sendSuccess(res, data, 'Status jadwal workshop berhasil diperbarui', 200);
    } catch (err) {
      next(err);
    }
  },
);

adminWorkshopsRouter.delete('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    await deleteWorkshop(String(req.params.id));
    sendSuccess(res, null, 'Jadwal workshop berhasil dihapus', 200);
  } catch (err) {
    next(err);
  }
});
