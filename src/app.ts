import path from 'path';
import express, { Express } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { env } from './config/env';
import { httpLogger } from './config/logger';
import { normalizeTrailingSlash } from './middlewares/trailingSlash';
import { enforceContentType } from './middlewares/contentType';
import { createPublicRateLimiter } from './middlewares/rateLimiter';
import { errorHandler, notFoundHandler } from './middlewares/errorHandler';
import { healthRouter } from './modules/health/health.routes';
import { createAuthRouter } from './modules/auth/auth.routes';
import { mediaRouter } from './modules/media/media.routes';
import { adminAssetsRouter, publicAssetsRouter } from './modules/assets/assets.routes';
import { adminCatalogRouter, publicCatalogRouter } from './modules/catalog/catalog.routes';
import { adminWorkshopsRouter, publicWorkshopsRouter } from './modules/workshops/workshops.routes';
import { adminSettingsRouter, publicSettingsRouter } from './modules/settings/settings.routes';
import { chatRouter } from './modules/chat/chat.routes';
import { adminAiRouter, aiRouter } from './modules/ai/ai.routes';

export function createApp(): Express {
  const app = express();

  app.set('trust proxy', env.TRUST_PROXY_HOPS);

  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) {
          callback(null, true);
          return;
        }
        if (
          env.CORS_ALLOWED_ORIGINS.includes('*') ||
          env.CORS_ALLOWED_ORIGINS.includes(origin)
        ) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
    }),
  );

  app.use(httpLogger);
  app.use(normalizeTrailingSlash);

  if (env.STORAGE_DRIVER === 'local') {
    app.use(
      '/uploads',
      (_req, res, next) => {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        next();
      },
      express.static(path.resolve(process.cwd(), env.LOCAL_UPLOAD_DIR)),
    );
  }

  app.use(enforceContentType);
  app.use(express.json({ limit: '1mb' }));
  app.use(createPublicRateLimiter());

  const api = express.Router();
  api.use('/health', healthRouter);
  api.use('/assets', publicAssetsRouter);
  api.use('/catalog', publicCatalogRouter);
  api.use('/workshops', publicWorkshopsRouter);
  api.use('/settings', publicSettingsRouter);
  api.use('/chat', chatRouter);
  api.use('/ai', aiRouter);
  api.use('/admin/auth', createAuthRouter());
  api.use('/admin/media', mediaRouter);
  api.use('/admin/assets', adminAssetsRouter);
  api.use('/admin/catalog', adminCatalogRouter);
  api.use('/admin/workshops', adminWorkshopsRouter);
  api.use('/admin/settings', adminSettingsRouter);
  api.use('/admin/ai', adminAiRouter);

  app.use(env.API_PREFIX, api);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

export const app = createApp();
