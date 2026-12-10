import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { cleanupUnusedMediaUrl } from '../media/media.service';
import { fetchExternalImageDimensions } from '../../utils/ssrfGuard';
import { notFound, unprocessableEntity } from '../../utils/errors';
import { nonNegativeInt, positiveInt, safeString, safeUrl } from '../../utils/validation';

export const flowerPayloadSchema = z.object({
  name: safeString('name', 1, 150),
  imageUrl: safeUrl('imageUrl'),
  thumbnailUrl: safeUrl('thumbnailUrl').nullable().optional(),
  unitPrice: nonNegativeInt('unitPrice'),
  defaultHeightPx: positiveInt('defaultHeightPx').optional().default(150),
  isActive: z.boolean().optional().default(true),
});

export const fillerPayloadSchema = z.object({
  name: safeString('name', 1, 150),
  imageUrl: safeUrl('imageUrl'),
  thumbnailUrl: safeUrl('thumbnailUrl').nullable().optional(),
  unitPrice: nonNegativeInt('unitPrice'),
  defaultHeightPx: positiveInt('defaultHeightPx').optional().default(140),
  isActive: z.boolean().optional().default(true),
});

export const otherPayloadSchema = z.object({
  name: safeString('name', 1, 150),
  imageUrl: safeUrl('imageUrl'),
  thumbnailUrl: safeUrl('thumbnailUrl').nullable().optional(),
  unitPrice: nonNegativeInt('unitPrice'),
  defaultHeightPx: positiveInt('defaultHeightPx').optional().default(120),
  isActive: z.boolean().optional().default(true),
});

export const wrappingPayloadSchema = z.object({
  name: safeString('name', 1, 150),
  frontImageUrl: safeUrl('frontImageUrl'),
  backImageUrl: safeUrl('backImageUrl'),
  thumbnailUrl: safeUrl('thumbnailUrl').nullable().optional(),
  frontLayerOpacity: z
    .number({
      invalid_type_error: 'frontLayerOpacity harus berupa angka',
    })
    .finite('frontLayerOpacity harus berupa angka yang valid')
    .min(0, 'frontLayerOpacity harus berada pada rentang 0 sampai 1')
    .max(1, 'frontLayerOpacity harus berada pada rentang 0 sampai 1')
    .optional(),
  basePrice: nonNegativeInt('basePrice'),
  isActive: z.boolean().optional().default(true),
});

export type FlowerPayload = z.infer<typeof flowerPayloadSchema>;
export type FillerPayload = z.infer<typeof fillerPayloadSchema>;
export type OtherPayload = z.infer<typeof otherPayloadSchema>;
export type WrappingPayload = z.infer<typeof wrappingPayloadSchema>;

export function serializeFlower(row: {
  id: string;
  name: string;
  imageUrl: string;
  thumbnailUrl: string | null;
  unitPrice: number;
  defaultHeightPx: number;
  isActive: boolean;
  updatedAt: Date;
}) {
  return {
    id: row.id,
    name: row.name,
    imageUrl: row.imageUrl,
    thumbnailUrl: row.thumbnailUrl ?? null,
    unitPrice: row.unitPrice,
    defaultHeightPx: row.defaultHeightPx ?? 150,
    isActive: row.isActive,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function serializeFiller(row: {
  id: string;
  name: string;
  imageUrl: string;
  thumbnailUrl: string | null;
  unitPrice: number;
  defaultHeightPx: number;
  isActive: boolean;
  updatedAt: Date;
}) {
  return {
    id: row.id,
    name: row.name,
    imageUrl: row.imageUrl,
    thumbnailUrl: row.thumbnailUrl ?? null,
    unitPrice: row.unitPrice,
    defaultHeightPx: row.defaultHeightPx ?? 140,
    isActive: row.isActive,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function serializeOther(row: {
  id: string;
  name: string;
  imageUrl: string;
  thumbnailUrl: string | null;
  unitPrice: number;
  defaultHeightPx: number;
  isActive: boolean;
  updatedAt: Date;
}) {
  return {
    id: row.id,
    name: row.name,
    imageUrl: row.imageUrl,
    thumbnailUrl: row.thumbnailUrl ?? null,
    unitPrice: row.unitPrice,
    defaultHeightPx: row.defaultHeightPx ?? 120,
    isActive: row.isActive,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function serializeWrapping(row: {
  id: string;
  name: string;
  frontImageUrl: string;
  backImageUrl: string;
  thumbnailUrl?: string | null;
  frontLayerOpacity: number;
  basePrice: number;
  isActive: boolean;
  updatedAt: Date;
}) {
  return {
    id: row.id,
    name: row.name,
    frontImageUrl: row.frontImageUrl,
    backImageUrl: row.backImageUrl,
    thumbnailUrl: row.thumbnailUrl ?? null,
    frontLayerOpacity: row.frontLayerOpacity ?? 1,
    basePrice: row.basePrice,
    isActive: row.isActive,
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function resolveImageDimensions(url: string): Promise<{ width: number; height: number }> {
  const media = await prisma.mediaAsset.findUnique({ where: { url } });
  if (media) {
    return { width: media.width, height: media.height };
  }
  return fetchExternalImageDimensions(url);
}

export async function validateIdenticalWrappingDimensions(
  frontImageUrl: string,
  backImageUrl: string,
): Promise<void> {
  const [frontDim, backDim] = await Promise.all([
    resolveImageDimensions(frontImageUrl),
    resolveImageDimensions(backImageUrl),
  ]);

  if (frontDim.width !== backDim.width || frontDim.height !== backDim.height) {
    throw unprocessableEntity(
      `Dimensi gambar depan (${frontDim.width}x${frontDim.height} px) dan gambar belakang (${backDim.width}x${backDim.height} px) wajib identik agar tampilan kanvas presisi.`,
    );
  }
}

// --- FLOWERS ---

export async function listFlowers(onlyActive: boolean) {
  const rows = await prisma.flowerAsset.findMany({
    where: onlyActive ? { isActive: true } : undefined,
    orderBy: { createdAt: onlyActive ? 'asc' : 'desc' },
  });
  return rows.map(serializeFlower);
}

export async function createFlower(payload: FlowerPayload) {
  const created = await prisma.flowerAsset.create({
    data: {
      name: payload.name,
      imageUrl: payload.imageUrl,
      thumbnailUrl: payload.thumbnailUrl ?? null,
      unitPrice: payload.unitPrice,
      defaultHeightPx: payload.defaultHeightPx ?? 150,
      isActive: payload.isActive ?? true,
    },
  });
  return serializeFlower(created);
}

export async function updateFlower(id: string, payload: FlowerPayload) {
  const existing = await prisma.flowerAsset.findUnique({ where: { id } });
  if (!existing) {
    throw notFound('Aset bunga tidak ditemukan.');
  }

  const updated = await prisma.flowerAsset.update({
    where: { id },
    data: {
      name: payload.name,
      imageUrl: payload.imageUrl,
      thumbnailUrl: payload.thumbnailUrl ?? null,
      unitPrice: payload.unitPrice,
      defaultHeightPx: payload.defaultHeightPx ?? 150,
      isActive: payload.isActive ?? existing.isActive,
    },
  });

  if (existing.imageUrl !== updated.imageUrl) {
    await cleanupUnusedMediaUrl(existing.imageUrl);
  }
  if (existing.thumbnailUrl && existing.thumbnailUrl !== updated.thumbnailUrl) {
    await cleanupUnusedMediaUrl(existing.thumbnailUrl);
  }

  return serializeFlower(updated);
}

export async function toggleFlowerStatus(id: string, isActive: boolean) {
  const updated = await prisma.flowerAsset.update({
    where: { id },
    data: { isActive },
  });
  return serializeFlower(updated);
}

export async function deleteFlower(id: string) {
  const existing = await prisma.flowerAsset.findUnique({ where: { id } });
  if (!existing) {
    throw notFound('Aset bunga tidak ditemukan.');
  }

  await prisma.flowerAsset.delete({ where: { id } });
  await cleanupUnusedMediaUrl(existing.imageUrl);
  await cleanupUnusedMediaUrl(existing.thumbnailUrl);
}

// --- FILLERS ---

export async function listFillers(onlyActive: boolean) {
  const rows = await prisma.fillerAsset.findMany({
    where: onlyActive ? { isActive: true } : undefined,
    orderBy: { createdAt: onlyActive ? 'asc' : 'desc' },
  });
  return rows.map(serializeFiller);
}

export async function createFiller(payload: FillerPayload) {
  const created = await prisma.fillerAsset.create({
    data: {
      name: payload.name,
      imageUrl: payload.imageUrl,
      thumbnailUrl: payload.thumbnailUrl ?? null,
      unitPrice: payload.unitPrice,
      defaultHeightPx: payload.defaultHeightPx ?? 140,
      isActive: payload.isActive ?? true,
    },
  });
  return serializeFiller(created);
}

export async function updateFiller(id: string, payload: FillerPayload) {
  const existing = await prisma.fillerAsset.findUnique({ where: { id } });
  if (!existing) {
    throw notFound('Aset filler tidak ditemukan.');
  }

  const updated = await prisma.fillerAsset.update({
    where: { id },
    data: {
      name: payload.name,
      imageUrl: payload.imageUrl,
      thumbnailUrl: payload.thumbnailUrl ?? null,
      unitPrice: payload.unitPrice,
      defaultHeightPx: payload.defaultHeightPx ?? 140,
      isActive: payload.isActive ?? existing.isActive,
    },
  });

  if (existing.imageUrl !== updated.imageUrl) {
    await cleanupUnusedMediaUrl(existing.imageUrl);
  }
  if (existing.thumbnailUrl && existing.thumbnailUrl !== updated.thumbnailUrl) {
    await cleanupUnusedMediaUrl(existing.thumbnailUrl);
  }

  return serializeFiller(updated);
}

export async function toggleFillerStatus(id: string, isActive: boolean) {
  const updated = await prisma.fillerAsset.update({
    where: { id },
    data: { isActive },
  });
  return serializeFiller(updated);
}

export async function deleteFiller(id: string) {
  const existing = await prisma.fillerAsset.findUnique({ where: { id } });
  if (!existing) {
    throw notFound('Aset filler tidak ditemukan.');
  }

  await prisma.fillerAsset.delete({ where: { id } });
  await cleanupUnusedMediaUrl(existing.imageUrl);
  await cleanupUnusedMediaUrl(existing.thumbnailUrl);
}

// --- OTHERS ---

export async function listOthers(onlyActive: boolean) {
  const rows = await prisma.otherAsset.findMany({
    where: onlyActive ? { isActive: true } : undefined,
    orderBy: { createdAt: onlyActive ? 'asc' : 'desc' },
  });
  return rows.map(serializeOther);
}

export async function createOther(payload: OtherPayload) {
  const created = await prisma.otherAsset.create({
    data: {
      name: payload.name,
      imageUrl: payload.imageUrl,
      thumbnailUrl: payload.thumbnailUrl ?? null,
      unitPrice: payload.unitPrice,
      defaultHeightPx: payload.defaultHeightPx ?? 120,
      isActive: payload.isActive ?? true,
    },
  });
  return serializeOther(created);
}

export async function updateOther(id: string, payload: OtherPayload) {
  const existing = await prisma.otherAsset.findUnique({ where: { id } });
  if (!existing) {
    throw notFound('Aset other tidak ditemukan.');
  }

  const updated = await prisma.otherAsset.update({
    where: { id },
    data: {
      name: payload.name,
      imageUrl: payload.imageUrl,
      thumbnailUrl: payload.thumbnailUrl ?? null,
      unitPrice: payload.unitPrice,
      defaultHeightPx: payload.defaultHeightPx ?? 120,
      isActive: payload.isActive ?? existing.isActive,
    },
  });

  if (existing.imageUrl !== updated.imageUrl) {
    await cleanupUnusedMediaUrl(existing.imageUrl);
  }
  if (existing.thumbnailUrl && existing.thumbnailUrl !== updated.thumbnailUrl) {
    await cleanupUnusedMediaUrl(existing.thumbnailUrl);
  }

  return serializeOther(updated);
}

export async function toggleOtherStatus(id: string, isActive: boolean) {
  const updated = await prisma.otherAsset.update({
    where: { id },
    data: { isActive },
  });
  return serializeOther(updated);
}

export async function deleteOther(id: string) {
  const existing = await prisma.otherAsset.findUnique({ where: { id } });
  if (!existing) {
    throw notFound('Aset other tidak ditemukan.');
  }

  await prisma.otherAsset.delete({ where: { id } });
  await cleanupUnusedMediaUrl(existing.imageUrl);
  await cleanupUnusedMediaUrl(existing.thumbnailUrl);
}

// --- WRAPPINGS ---

export async function listWrappings(onlyActive: boolean) {
  const rows = await prisma.wrappingAsset.findMany({
    where: onlyActive ? { isActive: true } : undefined,
    orderBy: { createdAt: onlyActive ? 'asc' : 'desc' },
  });
  return rows.map(serializeWrapping);
}

export async function createWrapping(payload: WrappingPayload) {
  await validateIdenticalWrappingDimensions(payload.frontImageUrl, payload.backImageUrl);

  const created = await prisma.wrappingAsset.create({
    data: {
      name: payload.name,
      frontImageUrl: payload.frontImageUrl,
      backImageUrl: payload.backImageUrl,
      thumbnailUrl: payload.thumbnailUrl ?? null,
      frontLayerOpacity: payload.frontLayerOpacity ?? 1,
      basePrice: payload.basePrice,
      isActive: payload.isActive ?? true,
    },
  });
  return serializeWrapping(created);
}

export async function updateWrapping(id: string, payload: WrappingPayload) {
  const existing = await prisma.wrappingAsset.findUnique({ where: { id } });
  if (!existing) {
    throw notFound('Aset wrapping tidak ditemukan.');
  }

  await validateIdenticalWrappingDimensions(payload.frontImageUrl, payload.backImageUrl);

  const updated = await prisma.wrappingAsset.update({
    where: { id },
    data: {
      name: payload.name,
      frontImageUrl: payload.frontImageUrl,
      backImageUrl: payload.backImageUrl,
      thumbnailUrl: payload.thumbnailUrl !== undefined ? payload.thumbnailUrl : existing.thumbnailUrl,
      frontLayerOpacity: payload.frontLayerOpacity ?? existing.frontLayerOpacity,
      basePrice: payload.basePrice,
      isActive: payload.isActive ?? existing.isActive,
    },
  });

  if (existing.frontImageUrl !== updated.frontImageUrl) {
    await cleanupUnusedMediaUrl(existing.frontImageUrl);
  }
  if (existing.backImageUrl !== updated.backImageUrl) {
    await cleanupUnusedMediaUrl(existing.backImageUrl);
  }
  if (existing.thumbnailUrl && existing.thumbnailUrl !== updated.thumbnailUrl) {
    await cleanupUnusedMediaUrl(existing.thumbnailUrl);
  }

  return serializeWrapping(updated);
}

export async function toggleWrappingStatus(id: string, isActive: boolean) {
  const updated = await prisma.wrappingAsset.update({
    where: { id },
    data: { isActive },
  });
  return serializeWrapping(updated);
}

export async function deleteWrapping(id: string) {
  const existing = await prisma.wrappingAsset.findUnique({ where: { id } });
  if (!existing) {
    throw notFound('Aset wrapping tidak ditemukan.');
  }

  await prisma.wrappingAsset.delete({ where: { id } });
  await cleanupUnusedMediaUrl(existing.frontImageUrl);
  await cleanupUnusedMediaUrl(existing.backImageUrl);
  await cleanupUnusedMediaUrl(existing.thumbnailUrl);
}
