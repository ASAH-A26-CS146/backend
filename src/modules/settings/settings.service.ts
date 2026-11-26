import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { nonNegativeInt, safeString } from '../../utils/validation';

export const DEFAULT_STORE_SETTINGS = {
  storeProfile: {
    brandName: 'Bloomcraft AI',
    whatsappNumber: '6281234567890',
    studioAddress: 'Studio Bloomcraft, Jl. Margonda Raya No. 88, Depok',
    operationalHours: 'Senin - Minggu, 09.00 - 20.00 WIB',
  },
  pricingRules: {
    baseArrangementFee: 20000,
    smallScaleMax: 0.9,
    mediumScaleMax: 1.15,
    smallWrappingMultiplier: 0.85,
    mediumWrappingMultiplier: 1.0,
    largeWrappingMultiplier: 1.25,
    priceRangeTolerancePercent: 10,
  },
  aiAssistantConfig: {
    welcomeMessage:
      'Halo! Ada momen spesial apa yang ingin dirayakan hari ini? Saya siap membantu memilihkan buket bunga yang pas.',
    defaultSuggestedFollowUps: [
      'Rekomendasi buket untuk wisuda?',
      'Pilihan buket romantis untuk anniversary',
      'Buket dengan budget di bawah Rp200.000',
    ],
  },
};

export const storeSettingsPayloadSchema = z.object({
  storeProfile: z.object({
    brandName: safeString('storeProfile.brandName', 1, 150),
    whatsappNumber: z
      .string({
        required_error: 'storeProfile.whatsappNumber wajib diisi',
        invalid_type_error: 'storeProfile.whatsappNumber harus berupa teks',
      })
      .trim()
      .regex(/^\d{8,20}$/, 'storeProfile.whatsappNumber harus berupa angka 8-20 digit (format 62...)'),
    studioAddress: safeString('storeProfile.studioAddress', 1, 500),
    operationalHours: safeString('storeProfile.operationalHours', 1, 200),
  }),
  pricingRules: z.object({
    baseArrangementFee: nonNegativeInt('pricingRules.baseArrangementFee'),
    smallScaleMax: z.number().positive('pricingRules.smallScaleMax harus lebih dari 0'),
    mediumScaleMax: z.number().positive('pricingRules.mediumScaleMax harus lebih dari 0'),
    smallWrappingMultiplier: z
      .number()
      .positive('pricingRules.smallWrappingMultiplier harus lebih dari 0'),
    mediumWrappingMultiplier: z
      .number()
      .positive('pricingRules.mediumWrappingMultiplier harus lebih dari 0'),
    largeWrappingMultiplier: z
      .number()
      .positive('pricingRules.largeWrappingMultiplier harus lebih dari 0'),
    priceRangeTolerancePercent: z
      .number()
      .min(0, 'pricingRules.priceRangeTolerancePercent tidak boleh negatif')
      .max(100, 'pricingRules.priceRangeTolerancePercent maksimal 100'),
  }),
  aiAssistantConfig: z.object({
    welcomeMessage: safeString('aiAssistantConfig.welcomeMessage', 1, 1000),
    defaultSuggestedFollowUps: z
      .array(safeString('aiAssistantConfig.defaultSuggestedFollowUps', 1, 200))
      .min(1, 'aiAssistantConfig.defaultSuggestedFollowUps minimal 1 item'),
  }),
});

export type StoreSettingsPayload = z.infer<typeof storeSettingsPayloadSchema>;

function serializeStoreSetting(row: {
  storeProfile: unknown;
  pricingRules: unknown;
  aiAssistantConfig: unknown;
  updatedAt: Date;
}) {
  return {
    storeProfile: row.storeProfile,
    pricingRules: row.pricingRules,
    aiAssistantConfig: row.aiAssistantConfig,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function getStoreSettings() {
  const existing = await prisma.storeSetting.findUnique({ where: { id: 'default' } });
  if (existing) {
    return serializeStoreSetting(existing);
  }

  const created = await prisma.storeSetting.create({
    data: {
      id: 'default',
      ...DEFAULT_STORE_SETTINGS,
    },
  });
  return serializeStoreSetting(created);
}

export async function updateStoreSettings(payload: StoreSettingsPayload) {
  const updated = await prisma.storeSetting.upsert({
    where: { id: 'default' },
    update: {
      storeProfile: payload.storeProfile,
      pricingRules: payload.pricingRules,
      aiAssistantConfig: payload.aiAssistantConfig,
    },
    create: {
      id: 'default',
      storeProfile: payload.storeProfile,
      pricingRules: payload.pricingRules,
      aiAssistantConfig: payload.aiAssistantConfig,
    },
  });
  return serializeStoreSetting(updated);
}
