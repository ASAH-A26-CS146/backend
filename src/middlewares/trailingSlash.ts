import { Request, Response, NextFunction } from 'express';

export function normalizeTrailingSlash(req: Request, _res: Response, next: NextFunction): void {
  if (req.url.length > 1) {
    const queryIndex = req.url.indexOf('?');
    const pathPart = queryIndex >= 0 ? req.url.slice(0, queryIndex) : req.url;
    const queryPart = queryIndex >= 0 ? req.url.slice(queryIndex) : '';

    if (pathPart.length > 1 && pathPart.endsWith('/')) {
      const normalizedPath = pathPart.replace(/\/+$/, '');
      req.url = `${normalizedPath}${queryPart}`;
    }
  }
  next();
}
