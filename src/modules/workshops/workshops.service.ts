import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { cleanupUnusedMediaUrl } from '../media/media.service';
import { notFound } from '../../utils/errors';
import { nonNegativeInt, safeString, safeUrl } from '../../utils/validation';

export const workshopPayloadSchema = z.object({
  title: safeString('title', 1, 200),
  bannerImageUrl: safeUrl('bannerImageUrl'),
  description: safeString('description', 1, 3000),
  dateLabel: safeString('dateLabel', 1, 150),
  timeLabel: safeString('timeLabel', 1, 150),
  location: safeString('location', 1, 300),
  price: nonNegativeInt('price'),
  includes: z
    .array(safeString('includes', 1, 250), {
      required_error: 'includes wajib berupa array',
      invalid_type_error: 'includes harus berupa array teks',
    })
    .min(1, 'includes minimal memiliki 1 item'),
  isActive: z.boolean().optional().default(true),
});

export type WorkshopPayload = z.infer<typeof workshopPayloadSchema>;

export function serializeWorkshop(row: {
  id: string;
  title: string;
  bannerImageUrl: string;
  description: string;
  dateLabel: string;
  timeLabel: string;
  location: string;
  price: number;
  includes: string[];
  isActive: boolean;
  updatedAt: Date;
}) {
  return {
    id: row.id,
    title: row.title,
    bannerImageUrl: row.bannerImageUrl,
    description: row.description,
    dateLabel: row.dateLabel,
    timeLabel: row.timeLabel,
    location: row.location,
    price: row.price,
    includes: row.includes,
    isActive: row.isActive,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listWorkshops(onlyActive: boolean) {
  const rows = await prisma.workshopSession.findMany({
    where: onlyActive ? { isActive: true } : undefined,
    orderBy: { createdAt: onlyActive ? 'asc' : 'desc' },
  });
  return rows.map(serializeWorkshop);
}

export async function createWorkshop(payload: WorkshopPayload) {
  const created = await prisma.workshopSession.create({
    data: {
      title: payload.title,
      bannerImageUrl: payload.bannerImageUrl,
      description: payload.description,
      dateLabel: payload.dateLabel,
      timeLabel: payload.timeLabel,
      location: payload.location,
      price: payload.price,
      includes: payload.includes,
      isActive: payload.isActive ?? true,
    },
  });
  return serializeWorkshop(created);
}

export async function updateWorkshop(id: string, payload: WorkshopPayload) {
  const existing = await prisma.workshopSession.findUnique({ where: { id } });
  if (!existing) {
    throw notFound('Jadwal workshop tidak ditemukan.');
  }

  const updated = await prisma.workshopSession.update({
    where: { id },
    data: {
      title: payload.title,
      bannerImageUrl: payload.bannerImageUrl,
      description: payload.description,
      dateLabel: payload.dateLabel,
      timeLabel: payload.timeLabel,
      location: payload.location,
      price: payload.price,
      includes: payload.includes,
      isActive: payload.isActive ?? existing.isActive,
    },
  });

  if (existing.bannerImageUrl !== updated.bannerImageUrl) {
    await cleanupUnusedMediaUrl(existing.bannerImageUrl);
  }

  return serializeWorkshop(updated);
}

export async function toggleWorkshopStatus(id: string, isActive: boolean) {
  const updated = await prisma.workshopSession.update({
    where: { id },
    data: { isActive },
  });
  return serializeWorkshop(updated);
}

export async function deleteWorkshop(id: string) {
  const existing = await prisma.workshopSession.findUnique({ where: { id } });
  if (!existing) {
    throw notFound('Jadwal workshop tidak ditemukan.');
  }

  await prisma.workshopSession.delete({ where: { id } });
  await cleanupUnusedMediaUrl(existing.bannerImageUrl);
}
