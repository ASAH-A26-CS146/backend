import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { cleanupUnusedMediaUrl } from '../media/media.service';
import { toSlug } from '../../utils/slug';
import { conflict, notFound } from '../../utils/errors';
import { nonNegativeInt, positiveInt, safeString, safeUrl } from '../../utils/validation';

const flowerIncludedSchema = z.object({
  name: safeString('flowersIncluded.name', 1, 150),
  quantity: positiveInt('flowersIncluded.quantity'),
});

export const builderPresetItemSchema = z.object({
  type: z.enum(['flower', 'filler', 'other'], {
    errorMap: () => ({ message: 'builderPreset.items.type harus flower, filler, atau other' }),
  }),
  assetId: safeString('builderPreset.items.assetId', 1, 100),
  x: z.number({ invalid_type_error: 'x harus berupa angka' }).finite('x harus angka valid'),
  y: z.number({ invalid_type_error: 'y harus berupa angka' }).finite('y harus angka valid'),
  scale: z
    .number({ invalid_type_error: 'scale harus berupa angka' })
    .finite('scale harus angka valid')
    .positive('scale harus lebih besar dari 0')
    .optional()
    .default(1),
  rotation: z
    .number({ invalid_type_error: 'rotation harus berupa angka' })
    .finite('rotation harus angka valid')
    .optional()
    .default(0),
  zIndex: z.number().int('zIndex harus bilangan bulat').optional(),
});

export const builderPresetSchema = z.object({
  wrappingId: safeString('builderPreset.wrappingId', 1, 100).nullable().optional(),
  items: z.array(builderPresetItemSchema).default([]),
});

export const catalogPayloadSchema = z.object({
  imageUrl: safeUrl('imageUrl'),
  name: safeString('name', 1, 200),
  slug: z
    .string({ invalid_type_error: 'slug harus berupa teks' })
    .trim()
    .max(200, 'slug maksimal 200 karakter')
    .optional(),
  shortDescription: safeString('shortDescription', 1, 500),
  description: safeString('description', 1, 3000),
  price: nonNegativeInt('price'),
  discountPrice: nonNegativeInt('discountPrice').nullable().optional(),
  currency: safeString('currency', 1, 10).optional().default('IDR'),
  category: safeString('category', 1, 100),
  occasion: z
    .array(safeString('occasion', 1, 100), {
      required_error: 'occasion wajib berupa array',
      invalid_type_error: 'occasion harus berupa array teks',
    })
    .min(1, 'occasion minimal memiliki 1 item'),
  tags: z
    .array(safeString('tags', 1, 100), {
      required_error: 'tags wajib berupa array',
      invalid_type_error: 'tags harus berupa array teks',
    })
    .min(1, 'tags minimal memiliki 1 item'),
  flowersIncluded: z
    .array(flowerIncludedSchema, {
      required_error: 'flowersIncluded wajib berupa array',
      invalid_type_error: 'flowersIncluded harus berupa array objek bunga',
    })
    .min(1, 'flowersIncluded minimal memiliki 1 item'),
  wrappingColor: safeString('wrappingColor', 1, 150),
  size: safeString('size', 1, 150),
  builderPreset: builderPresetSchema.nullable().optional(),
  isActive: z.boolean().optional().default(true),
});

export type CatalogPayload = z.infer<typeof catalogPayloadSchema>;

export function serializeCatalogProduct(row: {
  id: string;
  imageUrl: string;
  name: string;
  slug: string;
  shortDescription: string;
  description: string;
  price: number;
  discountPrice: number | null;
  currency: string;
  category: string;
  occasion: string[];
  tags: string[];
  flowersIncluded: unknown;
  wrappingColor: string;
  size: string;
  builderPreset?: unknown;
  isActive: boolean;
  updatedAt: Date;
}) {
  return {
    id: row.id,
    imageUrl: row.imageUrl,
    name: row.name,
    slug: row.slug,
    shortDescription: row.shortDescription,
    description: row.description,
    price: row.price,
    discountPrice: row.discountPrice ?? null,
    currency: row.currency || 'IDR',
    category: row.category,
    occasion: row.occasion,
    tags: row.tags,
    flowersIncluded: Array.isArray(row.flowersIncluded) ? row.flowersIncluded : [],
    wrappingColor: row.wrappingColor,
    size: row.size,
    builderPreset: row.builderPreset ?? null,
    isActive: row.isActive,
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function resolveUniqueCatalogSlug(
  name: string,
  explicitSlug?: string,
  excludeId?: string,
): Promise<string> {
  const trimmedExplicit = explicitSlug?.trim();

  if (trimmedExplicit) {
    const normalized = toSlug(trimmedExplicit);
    const existing = await prisma.catalogProduct.findFirst({
      where: excludeId
        ? { slug: normalized, id: { not: excludeId } }
        : { slug: normalized },
    });
    if (existing) {
      throw conflict(`Slug "${normalized}" sudah digunakan oleh produk katalog lain.`);
    }
    return normalized;
  }

  const baseSlug = toSlug(name);
  let candidate = baseSlug;
  let counter = 2;

  while (true) {
    const existing = await prisma.catalogProduct.findFirst({
      where: excludeId
        ? { slug: candidate, id: { not: excludeId } }
        : { slug: candidate },
    });
    if (!existing) {
      return candidate;
    }
    candidate = `${baseSlug}-${counter}`;
    counter += 1;
  }
}

export async function listCatalogProducts(onlyActive: boolean) {
  const rows = await prisma.catalogProduct.findMany({
    where: onlyActive ? { isActive: true } : undefined,
    orderBy: { createdAt: onlyActive ? 'asc' : 'desc' },
  });
  return rows.map(serializeCatalogProduct);
}

export async function createCatalogProduct(payload: CatalogPayload) {
  const slug = await resolveUniqueCatalogSlug(payload.name, payload.slug);

  const created = await prisma.catalogProduct.create({
    data: {
      imageUrl: payload.imageUrl,
      name: payload.name,
      slug,
      shortDescription: payload.shortDescription,
      description: payload.description,
      price: payload.price,
      discountPrice: payload.discountPrice ?? null,
      currency: payload.currency || 'IDR',
      category: payload.category,
      occasion: payload.occasion,
      tags: payload.tags,
      flowersIncluded: payload.flowersIncluded,
      wrappingColor: payload.wrappingColor,
      size: payload.size,
      builderPreset:
        payload.builderPreset === undefined || payload.builderPreset === null
          ? Prisma.DbNull
          : (payload.builderPreset as Prisma.InputJsonValue),
      isActive: payload.isActive ?? true,
    },
  });

  return serializeCatalogProduct(created);
}

export async function updateCatalogProduct(id: string, payload: CatalogPayload) {
  const existing = await prisma.catalogProduct.findUnique({ where: { id } });
  if (!existing) {
    throw notFound('Produk katalog tidak ditemukan.');
  }

  const slug = await resolveUniqueCatalogSlug(payload.name, payload.slug, id);

  const updated = await prisma.catalogProduct.update({
    where: { id },
    data: {
      imageUrl: payload.imageUrl,
      name: payload.name,
      slug,
      shortDescription: payload.shortDescription,
      description: payload.description,
      price: payload.price,
      discountPrice: payload.discountPrice ?? null,
      currency: payload.currency || 'IDR',
      category: payload.category,
      occasion: payload.occasion,
      tags: payload.tags,
      flowersIncluded: payload.flowersIncluded,
      wrappingColor: payload.wrappingColor,
      size: payload.size,
      ...(payload.builderPreset !== undefined
        ? {
            builderPreset:
              payload.builderPreset === null
                ? Prisma.DbNull
                : (payload.builderPreset as Prisma.InputJsonValue),
          }
        : {}),
      isActive: payload.isActive ?? existing.isActive,
    },
  });

  if (existing.imageUrl !== updated.imageUrl) {
    await cleanupUnusedMediaUrl(existing.imageUrl);
  }

  return serializeCatalogProduct(updated);
}

export async function toggleCatalogProductStatus(id: string, isActive: boolean) {
  const updated = await prisma.catalogProduct.update({
    where: { id },
    data: { isActive },
  });
  return serializeCatalogProduct(updated);
}

export async function deleteCatalogProduct(id: string) {
  const existing = await prisma.catalogProduct.findUnique({ where: { id } });
  if (!existing) {
    throw notFound('Produk katalog tidak ditemukan.');
  }

  await prisma.catalogProduct.delete({ where: { id } });
  await cleanupUnusedMediaUrl(existing.imageUrl);
}
