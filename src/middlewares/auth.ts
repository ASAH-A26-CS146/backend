import { Request, Response, NextFunction } from 'express';
import { AdminProfile, verifyAdminToken } from '../modules/auth/auth.service';
import { unauthorized } from '../utils/errors';

export interface AuthenticatedRequest extends Request {
  admin?: AdminProfile;
  authToken?: string;
  authTokenExp?: number;
}

export async function requireAdminAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw unauthorized('Header Authorization Bearer token wajib disertakan.');
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      throw unauthorized('Token autentikasi tidak boleh kosong.');
    }

    const { admin, payload } = await verifyAdminToken(token);
    req.admin = admin;
    req.authToken = token;
    req.authTokenExp = payload.exp;

    next();
  } catch (err) {
    next(err);
  }
}
