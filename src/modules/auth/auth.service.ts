import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt, { SignOptions } from 'jsonwebtoken';
import { prisma } from '../../config/prisma';
import { env } from '../../config/env';
import { unauthorized } from '../../utils/errors';

export interface AdminProfile {
  id: string;
  name: string;
  email: string;
  role: string;
}

export interface JwtPayloadData {
  sub: string;
  email: string;
  role: string;
  jti: string;
  exp?: number;
  iat?: number;
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function serializeAdmin(admin: {
  id: string;
  name: string;
  email: string;
  role: string;
}): AdminProfile {
  return {
    id: admin.id,
    name: admin.name,
    email: admin.email,
    role: admin.role,
  };
}

export async function loginAdmin(email: string, password: string) {
  const normalizedEmail = email.trim().toLowerCase();
  const admin = await prisma.admin.findUnique({
    where: { email: normalizedEmail },
  });

  if (!admin) {
    throw unauthorized('Email atau kata sandi tidak valid.');
  }

  const isPasswordValid = await bcrypt.compare(password, admin.passwordHash);
  if (!isPasswordValid) {
    throw unauthorized('Email atau kata sandi tidak valid.');
  }

  const jti = crypto.randomUUID();
  const token = jwt.sign(
    {
      sub: admin.id,
      email: admin.email,
      role: admin.role,
      jti,
    },
    env.JWT_SECRET,
    {
      algorithm: 'HS256',
      expiresIn: env.JWT_EXPIRES_IN as SignOptions['expiresIn'],
    },
  );

  const decoded = jwt.decode(token) as JwtPayloadData | null;
  const expiresAt = decoded?.exp
    ? new Date(decoded.exp * 1000).toISOString()
    : new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

  return {
    token,
    expiresAt,
    admin: serializeAdmin(admin),
  };
}

export async function verifyAdminToken(token: string): Promise<{
  admin: AdminProfile;
  payload: JwtPayloadData;
}> {
  let decoded: JwtPayloadData;
  try {
    decoded = jwt.verify(token, env.JWT_SECRET, {
      algorithms: ['HS256'],
    }) as JwtPayloadData;
  } catch {
    throw unauthorized('Token autentikasi tidak valid atau telah kedaluwarsa.');
  }

  if (!decoded || typeof decoded !== 'object' || !decoded.sub) {
    throw unauthorized('Token autentikasi tidak valid.');
  }

  const tokenHash = hashToken(token);
  const revoked = await prisma.revokedToken.findUnique({
    where: { tokenHash },
  });

  if (revoked) {
    throw unauthorized('Sesi telah berakhir. Silakan masuk kembali.');
  }

  const admin = await prisma.admin.findUnique({
    where: { id: decoded.sub },
  });

  if (!admin) {
    throw unauthorized('Akun admin tidak ditemukan atau tidak aktif.');
  }

  return {
    admin: serializeAdmin(admin),
    payload: decoded,
  };
}

export async function revokeAdminToken(token: string, exp?: number): Promise<void> {
  const tokenHash = hashToken(token);
  const expiresAt = exp
    ? new Date(exp * 1000)
    : new Date(Date.now() + 24 * 60 * 60 * 1000);

  await prisma.revokedToken.upsert({
    where: { tokenHash },
    update: { expiresAt },
    create: {
      tokenHash,
      expiresAt,
    },
  });
}
