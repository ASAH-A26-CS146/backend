import { vi } from 'vitest';

// Set required environment variables before any app module loads
process.env.NODE_ENV = 'test';
process.env.PORT = '3001';
process.env.API_PREFIX = '/api/v1';
process.env.LOG_LEVEL = 'silent';
process.env.TRUST_PROXY_HOPS = '1';
process.env.CORS_ALLOWED_ORIGINS = 'http://localhost:5173,http://localhost:5174';
process.env.DATABASE_URL = 'postgresql://bloomcraft:test@localhost:5432/bloomcraft_test?schema=public';
process.env.JWT_SECRET = 'bloomcraft-test-super-secret-jwt-key-32-chars-min';
process.env.JWT_EXPIRES_IN = '24h';
process.env.STORAGE_DRIVER = 'local';
process.env.LOCAL_UPLOAD_DIR = '.local-storage';
process.env.AWS_REGION = 'ap-southeast-3';
process.env.AWS_S3_BUCKET = 'bloomcraft-media-assets';
process.env.AWS_S3_PUBLIC_BASE_URL = 'https://bloomcraft-media-assets.s3.ap-southeast-3.amazonaws.com';
process.env.AI_SERVICE_INTERNAL_URL = 'http://127.0.0.1:18999/api/v1/chat';
process.env.AI_SERVICE_API_KEY = 'test-ai-secret-key';
process.env.AI_SERVICE_TIMEOUT_MS = '1500';
process.env.MAX_UPLOAD_SIZE_BYTES = '5242880';
process.env.RATE_LIMIT_WINDOW_MS = '60000';
process.env.RATE_LIMIT_PUBLIC_MAX = '500';
process.env.RATE_LIMIT_AUTH_MAX = '15';

if (process.env.TEST_USE_REAL_DB !== 'true') {
  vi.mock('../src/config/prisma', async () => {
    const { mockPrismaClient } = await import('./helpers/mockPrisma');
    return { prisma: mockPrismaClient };
  });
}
