import { z } from 'zod';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { badGateway, gatewayTimeout } from '../../utils/errors';

const chatMessageSchema = z.object({
  role: z.enum(['user', 'assistant', 'system'], {
    errorMap: () => ({ message: 'role harus bernilai user, assistant, atau system' }),
  }),
  content: z
    .string({
      required_error: 'content pesan wajib diisi',
      invalid_type_error: 'content pesan harus berupa teks',
    })
    .trim()
    .min(1, 'content pesan tidak boleh kosong')
    .max(4000, 'content pesan maksimal 4000 karakter'),
});

export const chatRequestSchema = z.object({
  messages: z.array(chatMessageSchema, {
    required_error: 'messages wajib berupa array',
    invalid_type_error: 'messages harus berupa array riwayat percakapan',
  }),
  prompt: z
    .string({
      required_error: 'prompt wajib diisi',
      invalid_type_error: 'prompt harus berupa teks',
    })
    .trim()
    .min(1, 'prompt tidak boleh kosong')
    .max(2000, 'prompt maksimal 2000 karakter'),
});

export type ChatRequestPayload = z.infer<typeof chatRequestSchema>;

export interface ChatApiResponse {
  replyText: string;
  suggestedFollowUps: string[];
  recommendedProductIds: string[];
}

const aiResponsePayloadSchema = z.object({
  replyText: z.string().min(1),
  suggestedFollowUps: z.array(z.string()).default([]),
  recommendedProductIds: z.array(z.string()).default([]),
});

export async function forwardChatToAiService(
  payload: ChatRequestPayload,
): Promise<ChatApiResponse> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), env.AI_SERVICE_TIMEOUT_MS);

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };

  if (env.AI_SERVICE_API_KEY) {
    headers['X-API-Key'] = env.AI_SERVICE_API_KEY;
    headers.Authorization = `Bearer ${env.AI_SERVICE_API_KEY}`;
  }

  try {
    const response = await fetch(env.AI_SERVICE_INTERNAL_URL, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    if (!response.ok) {
      logger.warn(
        { status: response.status, url: env.AI_SERVICE_INTERNAL_URL },
        'Layanan AI mengembalikan status non-2xx',
      );
      throw badGateway(
        'Asisten AI sedang sibuk memproses permintaan, silakan coba beberapa saat lagi.',
      );
    }

    let jsonBody: unknown;
    try {
      jsonBody = await response.json();
    } catch {
      logger.warn('Layanan AI mengembalikan respons non-JSON');
      throw badGateway(
        'Asisten AI sedang sibuk memproses permintaan, silakan coba beberapa saat lagi.',
      );
    }

    const candidate =
      jsonBody &&
      typeof jsonBody === 'object' &&
      'data' in jsonBody &&
      (jsonBody as { data?: unknown }).data &&
      typeof (jsonBody as { data?: unknown }).data === 'object'
        ? (jsonBody as { data: unknown }).data
        : jsonBody;

    const parsed = aiResponsePayloadSchema.safeParse(candidate);
    if (!parsed.success) {
      logger.warn({ issues: parsed.error.issues }, 'Format respons layanan AI tidak sesuai kontrak');
      throw badGateway(
        'Asisten AI sedang sibuk memproses permintaan, silakan coba beberapa saat lagi.',
      );
    }

    return parsed.data;
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      logger.warn(
        { timeoutMs: env.AI_SERVICE_TIMEOUT_MS },
        'Permintaan ke layanan AI melebihi batas waktu (timeout)',
      );
      throw gatewayTimeout(
        'Asisten AI membutuhkan waktu terlalu lama untuk merespons, silakan coba beberapa saat lagi.',
      );
    }

    if (error && typeof error === 'object' && 'statusCode' in error) {
      throw error;
    }

    logger.error({ error }, 'Gagal terhubung ke layanan AI eksternal');
    throw badGateway(
      'Asisten AI sedang sibuk memproses permintaan, silakan coba beberapa saat lagi.',
    );
  } finally {
    clearTimeout(timeout);
  }
}
