import 'dotenv/config';
import { z } from 'zod';

const rawEnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    API_PREFIX: z
      .string()
      .min(1)
      .default('/api/v1')
      .transform((val) => (val.endsWith('/') && val.length > 1 ? val.slice(0, -1) : val)),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(1),
    APP_BASE_URL: z
      .string()
      .url('APP_BASE_URL harus berupa URL yang valid')
      .default('http://localhost:3000')
      .transform((val) => (val.endsWith('/') ? val.slice(0, -1) : val)),
    CORS_ORIGIN: z.string().optional(),
    CORS_ALLOWED_ORIGINS: z.string().optional(),

    DATABASE_URL: z.string().min(1, 'DATABASE_URL wajib diisi'),

    JWT_SECRET: z
      .string()
      .min(32, 'JWT_SECRET wajib minimal 32 karakter demi keamanan token'),
    JWT_EXPIRES_IN: z.string().min(1).default('24h'),

    STORAGE_DRIVER: z.enum(['s3', 'minio', 'local']).default('local'),
    LOCAL_UPLOAD_DIR: z.string().min(1).default('./uploads'),
    AWS_REGION: z.string().optional().default('ap-southeast-1'),
    AWS_S3_BUCKET_NAME: z.string().optional().default(''),
    AWS_S3_BUCKET: z.string().optional().default(''),
    AWS_S3_PUBLIC_BASE_URL: z.string().optional().default(''),
    AWS_S3_BACKUP_BUCKET: z.string().optional().default(''),
    AWS_ACCESS_KEY_ID: z.string().optional().default(''),
    AWS_SECRET_ACCESS_KEY: z.string().optional().default(''),
    S3_ENDPOINT: z.string().optional().default(''),

    AI_SERVICE_URL: z.string().optional(),
    AI_SERVICE_INTERNAL_URL: z.string().optional(),
    AI_SERVICE_API_KEY: z.string().optional().default(''),
    AI_SERVICE_TIMEOUT_MS: z.coerce.number().int().min(100).max(120000).default(20000),

    MAX_UPLOAD_SIZE_BYTES: z.coerce.number().int().min(1024).default(5242880),
    RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).default(60000),
    RATE_LIMIT_GLOBAL_MAX: z.coerce.number().int().min(1).optional(),
    RATE_LIMIT_PUBLIC_MAX: z.coerce.number().int().min(1).optional(),
    RATE_LIMIT_AUTH_MAX: z.coerce.number().int().min(1).default(5),
  })
  .superRefine((data, ctx) => {
    const bucketName = data.AWS_S3_BUCKET_NAME || data.AWS_S3_BUCKET;
    if (data.STORAGE_DRIVER === 's3') {
      if (!data.AWS_REGION || data.AWS_REGION.trim().length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['AWS_REGION'],
          message: 'AWS_REGION wajib diisi saat STORAGE_DRIVER=s3',
        });
      }
      if (!bucketName || bucketName.trim().length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['AWS_S3_BUCKET_NAME'],
          message: 'AWS_S3_BUCKET_NAME wajib diisi saat STORAGE_DRIVER=s3',
        });
      }
      if (!data.AWS_S3_PUBLIC_BASE_URL || !/^https?:\/\//.test(data.AWS_S3_PUBLIC_BASE_URL)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['AWS_S3_PUBLIC_BASE_URL'],
          message: 'AWS_S3_PUBLIC_BASE_URL wajib berupa URL valid saat STORAGE_DRIVER=s3',
        });
      }
    }

    const aiUrl = data.AI_SERVICE_URL || data.AI_SERVICE_INTERNAL_URL || 'http://localhost:8000/api/v1/chat';
    if (!/^https?:\/\//.test(aiUrl)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['AI_SERVICE_URL'],
        message: 'AI_SERVICE_URL harus berupa URL HTTP/HTTPS yang valid',
      });
    }
  });

export interface AppEnv {
  NODE_ENV: 'development' | 'test' | 'production';
  PORT: number;
  API_PREFIX: string;
  LOG_LEVEL: 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace' | 'silent';
  TRUST_PROXY_HOPS: number;
  APP_BASE_URL: string;
  CORS_ALLOWED_ORIGINS: string[];
  DATABASE_URL: string;
  JWT_SECRET: string;
  JWT_EXPIRES_IN: string;
  STORAGE_DRIVER: 's3' | 'minio' | 'local';
  LOCAL_UPLOAD_DIR: string;
  AWS_REGION: string;
  AWS_S3_BUCKET: string;
  AWS_S3_PUBLIC_BASE_URL: string;
  AWS_S3_BACKUP_BUCKET: string;
  AWS_ACCESS_KEY_ID: string;
  AWS_SECRET_ACCESS_KEY: string;
  S3_ENDPOINT: string;
  AI_SERVICE_BASE_URL: string;
  AI_SERVICE_INTERNAL_URL: string;
  AI_SERVICE_API_KEY: string;
  AI_SERVICE_TIMEOUT_MS: number;
  MAX_UPLOAD_SIZE_BYTES: number;
  RATE_LIMIT_WINDOW_MS: number;
  RATE_LIMIT_PUBLIC_MAX: number;
  RATE_LIMIT_AUTH_MAX: number;
}

export function parseEnv(rawEnv: NodeJS.ProcessEnv = process.env): AppEnv {
  const result = rawEnvSchema.safeParse(rawEnv);
  if (!result.success) {
    const formatted = result.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Konfigurasi environment tidak valid:\n${formatted}`);
  }

  const d = result.data;
  const corsRaw = d.CORS_ORIGIN ?? d.CORS_ALLOWED_ORIGINS ?? '*';
  const corsOrigins = corsRaw
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  const s3BaseUrlRaw = d.AWS_S3_PUBLIC_BASE_URL || `${d.APP_BASE_URL}/uploads`;
  const s3BaseUrl = s3BaseUrlRaw.endsWith('/') ? s3BaseUrlRaw.slice(0, -1) : s3BaseUrlRaw;

  const rawAiUrl = (
    d.AI_SERVICE_URL ||
    d.AI_SERVICE_INTERNAL_URL ||
    'http://127.0.0.1:8000'
  ).replace(/\/+$/, '');
  const aiServiceBaseUrl = rawAiUrl.replace(/\/api\/v1\/chat$/i, '');
  const aiServiceInternalUrl = /\/api\/v1\/chat$/i.test(rawAiUrl)
    ? rawAiUrl
    : `${aiServiceBaseUrl}/api/v1/chat`;

  const resolved: AppEnv = {
    NODE_ENV: d.NODE_ENV,
    PORT: d.PORT,
    API_PREFIX: d.API_PREFIX,
    LOG_LEVEL: d.LOG_LEVEL,
    TRUST_PROXY_HOPS: d.TRUST_PROXY_HOPS,
    APP_BASE_URL: d.APP_BASE_URL,
    CORS_ALLOWED_ORIGINS: corsOrigins,
    DATABASE_URL: d.DATABASE_URL,
    JWT_SECRET: d.JWT_SECRET,
    JWT_EXPIRES_IN: d.JWT_EXPIRES_IN,
    STORAGE_DRIVER: d.STORAGE_DRIVER,
    LOCAL_UPLOAD_DIR: d.LOCAL_UPLOAD_DIR,
    AWS_REGION: d.AWS_REGION,
    AWS_S3_BUCKET: d.AWS_S3_BUCKET_NAME || d.AWS_S3_BUCKET || 'bloomcraft-media-assets',
    AWS_S3_PUBLIC_BASE_URL: s3BaseUrl,
    AWS_S3_BACKUP_BUCKET: d.AWS_S3_BACKUP_BUCKET,
    AWS_ACCESS_KEY_ID: d.AWS_ACCESS_KEY_ID,
    AWS_SECRET_ACCESS_KEY: d.AWS_SECRET_ACCESS_KEY,
    S3_ENDPOINT: d.S3_ENDPOINT,
    AI_SERVICE_BASE_URL: aiServiceBaseUrl,
    AI_SERVICE_INTERNAL_URL: aiServiceInternalUrl,
    AI_SERVICE_API_KEY: d.AI_SERVICE_API_KEY,
    AI_SERVICE_TIMEOUT_MS: d.AI_SERVICE_TIMEOUT_MS,
    MAX_UPLOAD_SIZE_BYTES: d.MAX_UPLOAD_SIZE_BYTES,
    RATE_LIMIT_WINDOW_MS: d.RATE_LIMIT_WINDOW_MS,
    RATE_LIMIT_PUBLIC_MAX: d.RATE_LIMIT_GLOBAL_MAX ?? d.RATE_LIMIT_PUBLIC_MAX ?? 120,
    RATE_LIMIT_AUTH_MAX: d.RATE_LIMIT_AUTH_MAX,
  };

  return Object.freeze(resolved);
}

export const env: AppEnv = parseEnv();
