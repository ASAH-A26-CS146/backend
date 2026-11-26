import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { Prisma } from '@prisma/client';
import { createApp } from '../src/app';
import { parseEnv } from '../src/config/env';
import { mockDbState, resetMockDb } from './helpers/mockPrisma';

describe('Fase 1: Fondasi Proyek, Env, Middleware Inti & Health Check', () => {
  const app = createApp();

  beforeEach(() => {
    resetMockDb();
  });

  it('GET /api/v1/health mengembalikan 200 OK dengan format ApiResponseEnvelope saat DB sehat', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('application/json');
    expect(res.body).toMatchObject({
      success: true,
      message: expect.any(String),
      data: {
        status: 'ok',
        database: 'connected',
      },
    });
  });

  it('GET /api/v1/health/ (dengan trailing slash) tetap menormalkan route dan mengembalikan 200 OK', async () => {
    const res = await request(app).get('/api/v1/health/');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  it('GET /api/v1/health mengembalikan 503 Service Unavailable dengan JSON envelope saat DB bermasalah', async () => {
    mockDbState.dbHealthy = false;
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(503);
    expect(res.headers['content-type']).toContain('application/json');
    expect(res.body).toEqual({
      success: false,
      message: expect.any(String),
    });
  });

  it('Route tidak terdaftar mengembalikan 404 Not Found dengan JSON envelope (bukan HTML)', async () => {
    const res = await request(app).get('/api/v1/endpoint-tidak-ada');
    expect(res.status).toBe(404);
    expect(res.headers['content-type']).toContain('application/json');
    expect(res.body.success).toBe(false);
    expect(typeof res.body.message).toBe('string');
  });

  it('POST dengan Content-Type: text/plain ditolak dengan 415 Unsupported Media Type', async () => {
    const res = await request(app)
      .post('/api/v1/test-content-type')
      .set('Content-Type', 'text/plain')
      .send('halo dunia');
    expect(res.status).toBe(415);
    expect(res.headers['content-type']).toContain('application/json');
    expect(res.body.success).toBe(false);
  });

  it('POST dengan body JSON rusak ditolak dengan 400 Bad Request (bukan 500/HTML)', async () => {
    const res = await request(app)
      .post('/api/v1/test-bad-json')
      .set('Content-Type', 'application/json')
      .send('{ json rusak');
    expect(res.status).toBe(400);
    expect(res.headers['content-type']).toContain('application/json');
    expect(res.body).toEqual({
      success: false,
      message: expect.stringContaining('JSON'),
    });
  });

  it('Validasi env fail-fast menolak konfigurasi jika DATABASE_URL atau JWT_SECRET tidak valid', () => {
    expect(() =>
      parseEnv({
        DATABASE_URL: '',
        JWT_SECRET: 'pendek',
      }),
    ).toThrow(/Konfigurasi environment tidak valid/);
  });

  it('Prisma error handler memetakan P2025 -> 404 dan P2002 -> 409', async () => {
    const testApp = createApp();
    // Mount temporary routes before error handler via a fresh express instance using errorHandler directly
    const express = (await import('express')).default;
    const { errorHandler } = await import('../src/middlewares/errorHandler');
    const miniApp = express();

    miniApp.get('/p2025', (_req, _res, next) => {
      next(
        new Prisma.PrismaClientKnownRequestError('Record not found', {
          code: 'P2025',
          clientVersion: '6.6.0',
        }),
      );
    });
    miniApp.get('/p2002', (_req, _res, next) => {
      next(
        new Prisma.PrismaClientKnownRequestError('Unique violation', {
          code: 'P2002',
          clientVersion: '6.6.0',
        }),
      );
    });
    miniApp.use(errorHandler);

    expect(testApp.get('trust proxy')).toBe(1);

    const res404 = await request(miniApp).get('/p2025');
    expect(res404.status).toBe(404);
    expect(res404.body.success).toBe(false);

    const res409 = await request(miniApp).get('/p2002');
    expect(res409.status).toBe(409);
    expect(res409.body.success).toBe(false);
  });
});
