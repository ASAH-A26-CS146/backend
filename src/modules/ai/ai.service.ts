import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { prisma } from '../../config/prisma';
import { serializeCatalogProduct } from '../catalog/catalog.service';
import { getStoreSettings } from '../settings/settings.service';

export const aiChatRequestSchema = z.object({
  message: z
    .string({
      required_error: 'Pesan wajib diisi',
      invalid_type_error: 'Pesan harus berupa teks',
    })
    .trim()
    .min(1, 'Pesan tidak boleh kosong')
    .max(300, 'Pesan maksimal 300 karakter'),
  slots: z
    .record(z.unknown(), {
      invalid_type_error: 'slots harus berupa objek',
    })
    .optional(),
  sessionId: z
    .string({
      invalid_type_error: 'sessionId harus berupa teks',
    })
    .trim()
    .min(1, 'sessionId tidak boleh kosong')
    .max(200, 'sessionId maksimal 200 karakter')
    .optional(),
  turnCount: z
    .number({
      invalid_type_error: 'turnCount harus berupa angka',
    })
    .int('turnCount harus berupa bilangan bulat')
    .min(0, 'turnCount tidak boleh negatif')
    .optional(),
});

export const aiSelectionRequestSchema = z.object({
  field: z.enum(['acara', 'anggaran', 'warna'], {
    errorMap: () => ({ message: 'field harus bernilai acara, anggaran, atau warna' }),
  }),
  value: z.union(
    [
      z
        .string({ invalid_type_error: 'value tidak valid' })
        .trim()
        .min(1, 'value tidak boleh kosong'),
      z
        .number({ invalid_type_error: 'value tidak valid' })
        .finite('value harus berupa angka yang valid'),
    ],
    {
      errorMap: () => ({ message: 'value wajib diisi dan tidak boleh kosong' }),
    },
  ),
  slots: z
    .record(z.unknown(), {
      invalid_type_error: 'slots harus berupa objek',
    })
    .optional(),
  sessionId: z
    .string({
      invalid_type_error: 'sessionId harus berupa teks',
    })
    .trim()
    .min(1, 'sessionId tidak boleh kosong')
    .max(200, 'sessionId maksimal 200 karakter')
    .optional(),
});

export type AiChatRequestPayload = z.infer<typeof aiChatRequestSchema>;
export type AiSelectionRequestPayload = z.infer<typeof aiSelectionRequestSchema>;

export interface AiGatewayResult {
  statusCode: number;
  retryAfter?: string;
  body: Record<string, unknown>;
}

function extractUpstreamErrorMessage(parsed: unknown, fallback: string): string {
  if (!parsed || typeof parsed !== 'object') return fallback;
  const obj = parsed as Record<string, unknown>;
  if (typeof obj.message === 'string' && obj.message.trim()) {
    return obj.message.trim();
  }
  if (typeof obj.detail === 'string' && obj.detail.trim()) {
    return obj.detail.trim();
  }
  if (Array.isArray(obj.detail) && obj.detail.length > 0) {
    const first = obj.detail[0] as Record<string, unknown> | undefined;
    if (first && typeof first.msg === 'string' && first.msg.trim()) {
      return first.msg.trim();
    }
  }
  return fallback;
}

async function buildWhatsappFallbackCta(): Promise<Record<string, unknown> | null> {
  try {
    const settings = await getStoreSettings();
    const profile =
      settings.storeProfile && typeof settings.storeProfile === 'object'
        ? (settings.storeProfile as Record<string, unknown>)
        : null;
    const rawWa = typeof profile?.whatsappNumber === 'string' ? profile.whatsappNumber : '';
    const waNumber = rawWa.replace(/\D/g, '');
    if (!waNumber) return null;

    const templateMessage =
      'Halo BloomCraft, saya ingin konsultasi rekomendasi buket bunga secara langsung.';
    return {
      whatsapp: {
        enabled: true,
        label: 'Hubungi Admin via WhatsApp',
        templateMessage,
        prefilledUrl: `https://wa.me/${waNumber}?text=${encodeURIComponent(templateMessage)}`,
      },
    };
  } catch (err) {
    logger.warn({ err }, 'Gagal memuat nomor WhatsApp untuk fallback CTA AI');
    return null;
  }
}

async function enrichRecommendedProducts(
  data: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const rawIds = Array.isArray(data.recommendedProductIds)
    ? data.recommendedProductIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
    : [];

  if (rawIds.length === 0) {
    return {
      ...data,
      recommendedProducts: [],
    };
  }

  try {
    const rows = await prisma.catalogProduct.findMany({
      where: {
        id: { in: rawIds },
        isActive: true,
      },
    });

    const byId = new Map(rows.map((row) => [row.id, serializeCatalogProduct(row)]));
    const orderedProducts = rawIds
      .map((id) => byId.get(id))
      .filter((item): item is ReturnType<typeof serializeCatalogProduct> => Boolean(item));

    // Sinkronkan builderPreset dari baseProductId ke cta.canvasBuilder.initialConfig
    let enrichedCta = data.cta;
    if (
      data.cta &&
      typeof data.cta === 'object' &&
      'canvasBuilder' in data.cta &&
      (data.cta as Record<string, unknown>).canvasBuilder &&
      typeof (data.cta as Record<string, unknown>).canvasBuilder === 'object'
    ) {
      const ctaObj = data.cta as Record<string, unknown>;
      const canvasBuilder = ctaObj.canvasBuilder as Record<string, unknown>;
      const initialConfig =
        canvasBuilder.initialConfig && typeof canvasBuilder.initialConfig === 'object'
          ? (canvasBuilder.initialConfig as Record<string, unknown>)
          : {};
      const baseProductId =
        typeof initialConfig.baseProductId === 'string'
          ? initialConfig.baseProductId
          : orderedProducts[0]?.id;
      const baseProduct = baseProductId ? byId.get(baseProductId) : undefined;

      enrichedCta = {
        ...ctaObj,
        canvasBuilder: {
          ...canvasBuilder,
          initialConfig: {
            ...initialConfig,
            builderPreset: baseProduct?.builderPreset ?? null,
          },
        },
      };
    }

    return {
      ...data,
      ...(enrichedCta !== undefined ? { cta: enrichedCta } : {}),
      recommendedProducts: orderedProducts,
    };
  } catch (err) {
    logger.warn({ err }, 'Gagal melakukan enrichment recommendedProducts dari database katalog');
    return {
      ...data,
      recommendedProducts: [],
    };
  }
}

async function callAiServiceEndpoint(
  endpointPath: '/api/v1/chat' | '/api/v1/selection',
  payload: Record<string, unknown>,
  clientIp: string,
): Promise<AiGatewayResult> {
  const targetUrl = `${env.AI_SERVICE_BASE_URL}${endpointPath}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), env.AI_SERVICE_TIMEOUT_MS);

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'X-Forwarded-For': clientIp,
  };

  if (env.AI_SERVICE_API_KEY) {
    headers['X-API-Key'] = env.AI_SERVICE_API_KEY;
    headers.Authorization = `Bearer ${env.AI_SERVICE_API_KEY}`;
  }

  try {
    const response = await fetch(targetUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const retryAfter = response.headers.get('retry-after') ?? undefined;

    let jsonBody: unknown = null;
    try {
      jsonBody = await response.json();
    } catch {
      jsonBody = null;
    }

    if (response.status === 400 || response.status === 422) {
      return {
        statusCode: response.status,
        body: {
          success: false,
          message: extractUpstreamErrorMessage(
            jsonBody,
            'Data yang dikirim tidak memenuhi aturan validasi asisten AI.',
          ),
        },
      };
    }

    if (response.status === 429) {
      return {
        statusCode: 429,
        retryAfter,
        body: {
          success: false,
          message: extractUpstreamErrorMessage(
            jsonBody,
            'Terlalu banyak permintaan ke asisten AI. Silakan tunggu beberapa saat lagi.',
          ),
        },
      };
    }

    if (!response.ok || !jsonBody || typeof jsonBody !== 'object') {
      logger.warn(
        { status: response.status, endpointPath },
        'ai-service mengembalikan respons error atau format tidak valid',
      );
      const fallbackCta = await buildWhatsappFallbackCta();
      return {
        statusCode: 503,
        body: {
          success: false,
          message:
            'Asisten AI sedang tidak tersedia sementara waktu. Silakan coba lagi atau hubungi admin kami melalui WhatsApp.',
          ...(fallbackCta ? { data: { cta: fallbackCta } } : {}),
        },
      };
    }

    const upstreamObj = jsonBody as Record<string, unknown>;
    const rawData =
      upstreamObj.data && typeof upstreamObj.data === 'object'
        ? (upstreamObj.data as Record<string, unknown>)
        : upstreamObj;

    const enrichedData = await enrichRecommendedProducts(rawData);
    const message =
      typeof upstreamObj.message === 'string' && upstreamObj.message.trim()
        ? upstreamObj.message.trim()
        : 'Respons AI berhasil dibuat';

    await saveAiChatHistory({
      endpointType: endpointPath === '/api/v1/chat' ? 'chat' : 'selection',
      payload,
      responseData: enrichedData,
      statusCode: 200,
    });

    return {
      statusCode: 200,
      body: {
        success: true,
        message,
        data: enrichedData,
      },
    };
  } catch (error) {
    const isTimeout = error instanceof Error && error.name === 'AbortError';
    logger.error(
      { endpointPath, isTimeout, errName: error instanceof Error ? error.name : 'UnknownError' },
      isTimeout
        ? 'Permintaan ke ai-service melebihi batas waktu (timeout)'
        : 'Gagal terhubung ke ai-service',
    );
    const fallbackCta = await buildWhatsappFallbackCta();
    return {
      statusCode: 503,
      body: {
        success: false,
        message: isTimeout
          ? 'Asisten AI membutuhkan waktu terlalu lama untuk merespons. Silakan coba lagi atau hubungi admin via WhatsApp.'
          : 'Asisten AI sedang tidak tersedia sementara waktu. Silakan coba lagi atau hubungi admin via WhatsApp.',
        ...(fallbackCta ? { data: { cta: fallbackCta } } : {}),
      },
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function saveAiChatHistory(params: {
  endpointType: 'chat' | 'selection';
  payload: Record<string, unknown>;
  responseData: Record<string, unknown>;
  statusCode: number;
}): Promise<void> {
  try {
    const { endpointType, payload, responseData, statusCode } = params;
    const sessionId =
      typeof payload.sessionId === 'string' && payload.sessionId.trim().length > 0
        ? payload.sessionId.trim()
        : null;
    const userMessage =
      endpointType === 'chat'
        ? String(payload.message ?? '')
        : `${String(payload.field ?? '')}: ${String(payload.value ?? '')}`;
    const replyText =
      typeof responseData.replyText === 'string' ? responseData.replyText : '';
    const nextAction =
      typeof responseData.nextAction === 'string' && responseData.nextAction.trim().length > 0
        ? responseData.nextAction.trim()
        : null;
    const recommendedProductIds = Array.isArray(responseData.recommendedProductIds)
      ? responseData.recommendedProductIds.filter(
          (id): id is string => typeof id === 'string' && id.trim().length > 0,
        )
      : [];

    await prisma.aiChatHistory.create({
      data: {
        sessionId,
        endpointType,
        userMessage,
        requestSlots:
          payload.slots !== undefined
            ? (payload.slots as Prisma.InputJsonValue)
            : Prisma.JsonNull,
        replyText,
        nextAction,
        responseSlots:
          responseData.slots !== undefined
            ? (responseData.slots as Prisma.InputJsonValue)
            : Prisma.JsonNull,
        recommendedProductIds,
        statusCode,
      },
    });
  } catch (err) {
    logger.warn({ err }, 'Gagal menyimpan riwayat percakapan AI ke database');
  }
}

export async function listAiChatHistory(options?: {
  sessionId?: string;
  limit?: number;
}) {
  const limit = Math.min(Math.max(options?.limit ?? 50, 1), 200);
  const sessionId = options?.sessionId?.trim();

  const rows = await prisma.aiChatHistory.findMany({
    where: sessionId ? { sessionId } : undefined,
    orderBy: { createdAt: 'desc' },
    take: limit,
  });

  return rows.map((row) => ({
    id: row.id,
    sessionId: row.sessionId,
    endpointType: row.endpointType,
    userMessage: row.userMessage,
    requestSlots: row.requestSlots,
    replyText: row.replyText,
    nextAction: row.nextAction,
    responseSlots: row.responseSlots,
    recommendedProductIds: row.recommendedProductIds,
    statusCode: row.statusCode,
    createdAt: row.createdAt.toISOString(),
  }));
}

export async function forwardAiChat(
  payload: AiChatRequestPayload,
  clientIp: string,
): Promise<AiGatewayResult> {
  return callAiServiceEndpoint('/api/v1/chat', payload, clientIp);
}

export async function forwardAiSelection(
  payload: AiSelectionRequestPayload,
  clientIp: string,
): Promise<AiGatewayResult> {
  return callAiServiceEndpoint('/api/v1/selection', payload, clientIp);
}

export async function checkAiServiceHealth(): Promise<AiGatewayResult> {
  const targetUrl = `${env.AI_SERVICE_BASE_URL}/health`;
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    Math.min(env.AI_SERVICE_TIMEOUT_MS, 5000),
  );

  try {
    const response = await fetch(targetUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });

    let jsonBody: unknown = null;
    try {
      jsonBody = await response.json();
    } catch {
      jsonBody = null;
    }

    if (!response.ok || !jsonBody || typeof jsonBody !== 'object') {
      return {
        statusCode: 503,
        body: {
          success: false,
          message: 'Layanan AI sedang tidak sehat atau tidak dapat dijangkau.',
        },
      };
    }

    return {
      statusCode: 200,
      body: {
        success: true,
        message: 'Layanan AI berjalan normal',
        data: jsonBody,
      },
    };
  } catch (error) {
    logger.warn(
      { errName: error instanceof Error ? error.name : 'UnknownError' },
      'Health check ke ai-service gagal',
    );
    return {
      statusCode: 503,
      body: {
        success: false,
        message: 'Layanan AI tidak dapat dijangkau.',
      },
    };
  } finally {
    clearTimeout(timeout);
  }
}
