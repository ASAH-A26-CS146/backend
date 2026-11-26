import { Router, Request, Response, NextFunction } from 'express';
import { requireAdminAuth } from '../../middlewares/auth';
import { sendSuccess } from '../../utils/response';
import { statusToggleSchema } from '../../utils/validation';
import {
  catalogPayloadSchema,
  createCatalogProduct,
  deleteCatalogProduct,
  listCatalogProducts,
  toggleCatalogProductStatus,
  updateCatalogProduct,
} from './catalog.service';

export const publicCatalogRouter = Router();

publicCatalogRouter.get('/', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await listCatalogProducts(true);
    sendSuccess(res, data, 'Daftar produk katalog berhasil dimuat', 200);
  } catch (err) {
    next(err);
  }
});

export const adminCatalogRouter = Router();
adminCatalogRouter.use(requireAdminAuth);

adminCatalogRouter.get('/', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await listCatalogProducts(false);
    sendSuccess(res, data, 'Daftar produk katalog berhasil dimuat', 200);
  } catch (err) {
    next(err);
  }
});

adminCatalogRouter.post('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const payload = catalogPayloadSchema.parse(req.body);
    const data = await createCatalogProduct(payload);
    sendSuccess(res, data, 'Produk katalog berhasil ditambahkan', 201);
  } catch (err) {
    next(err);
  }
});

adminCatalogRouter.put('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const payload = catalogPayloadSchema.parse(req.body);
    const data = await updateCatalogProduct(String(req.params.id), payload);
    sendSuccess(res, data, 'Produk katalog berhasil diperbarui', 200);
  } catch (err) {
    next(err);
  }
});

adminCatalogRouter.patch(
  '/:id/status',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { isActive } = statusToggleSchema.parse(req.body);
      const data = await toggleCatalogProductStatus(String(req.params.id), isActive);
      sendSuccess(res, data, 'Status produk katalog berhasil diperbarui', 200);
    } catch (err) {
      next(err);
    }
  },
);

adminCatalogRouter.delete('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    await deleteCatalogProduct(String(req.params.id));
    sendSuccess(res, null, 'Produk katalog berhasil dihapus', 200);
  } catch (err) {
    next(err);
  }
});
