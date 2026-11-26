import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { resetMockDb } from './helpers/mockPrisma';

describe('Fase 2: Modul Autentikasi Admin & Keamanan Sesi (/admin/auth/*)', () => {
  beforeEach(() => {
    resetMockDb();
  });

  it('POST /api/v1/admin/auth/login berhasil dengan kredensial owner valid (200)', async () => {
    const app = createApp();
    const res = await request(app)
      .post('/api/v1/admin/auth/login')
      .set('Content-Type', 'application/json')
      .send({ email: 'owner@bloomcraft.id', password: 'bloomcraft123' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toMatchObject({
      token: expect.any(String),
      expiresAt: expect.any(String),
      admin: {
        id: 'adm-001',
        name: 'Owner Bloomcraft',
        email: 'owner@bloomcraft.id',
        role: 'owner',
      },
    });
  });

  it('POST /api/v1/admin/auth/login menolak password salah dan email tidak terdaftar dengan 401', async () => {
    const app = createApp();
    const resWrongPass = await request(app)
      .post('/api/v1/admin/auth/login')
      .set('Content-Type', 'application/json')
      .send({ email: 'owner@bloomcraft.id', password: 'salahpassword' });

    expect(resWrongPass.status).toBe(401);
    expect(resWrongPass.body.success).toBe(false);

    const resUnknownEmail = await request(app)
      .post('/api/v1/admin/auth/login')
      .set('Content-Type', 'application/json')
      .send({ email: 'tidakada@bloomcraft.id', password: 'bloomcraft123' });

    expect(resUnknownEmail.status).toBe(401);
    expect(resUnknownEmail.body.success).toBe(false);
    expect(resWrongPass.body.message).toBe(resUnknownEmail.body.message);
  });

  it('POST /api/v1/admin/auth/login menolak field kosong atau format email tidak valid dengan 422', async () => {
    const app = createApp();
    const res = await request(app)
      .post('/api/v1/admin/auth/login')
      .set('Content-Type', 'application/json')
      .send({ email: 'bukan-email', password: '' });

    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);
  });

  it('POST /api/v1/admin/auth/login menolak percobaan SQL Injection dengan 401 (tidak pernah 500)', async () => {
    const app = createApp();
    const res = await request(app)
      .post('/api/v1/admin/auth/login')
      .set('Content-Type', 'application/json')
      .send({ email: "' OR 1=1 --", password: "' OR 1=1 --" });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it('GET /api/v1/admin/auth/me mengembalikan profil admin dengan Bearer token valid dan menolak token kosong/manipulasi (401)', async () => {
    const app = createApp();
    const loginRes = await request(app)
      .post('/api/v1/admin/auth/login')
      .set('Content-Type', 'application/json')
      .send({ email: 'owner@bloomcraft.id', password: 'bloomcraft123' });

    const token = loginRes.body.data.token;

    const meRes = await request(app)
      .get('/api/v1/admin/auth/me')
      .set('Authorization', `Bearer ${token}`);

    expect(meRes.status).toBe(200);
    expect(meRes.body.data.admin).toMatchObject({
      id: 'adm-001',
      email: 'owner@bloomcraft.id',
      role: 'owner',
    });

    const noTokenRes = await request(app).get('/api/v1/admin/auth/me');
    expect(noTokenRes.status).toBe(401);

    // Manipulated JWT with alg: none
    const algNoneHeader = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const fakePayload = Buffer.from(JSON.stringify({ sub: 'adm-001', role: 'owner' })).toString('base64url');
    const tamperedRes = await request(app)
      .get('/api/v1/admin/auth/me')
      .set('Authorization', `Bearer ${algNoneHeader}.${fakePayload}.`);
    expect(tamperedRes.status).toBe(401);
  });

  it('POST /api/v1/admin/auth/logout mencabut token secara sejati sehingga penggunaan ulang ditolak 401', async () => {
    const app = createApp();
    const loginRes = await request(app)
      .post('/api/v1/admin/auth/login')
      .set('Content-Type', 'application/json')
      .send({ email: 'owner@bloomcraft.id', password: 'bloomcraft123' });

    const token = loginRes.body.data.token;

    const logoutRes = await request(app)
      .post('/api/v1/admin/auth/logout')
      .set('Authorization', `Bearer ${token}`);

    expect(logoutRes.status).toBe(200);
    expect(logoutRes.body).toEqual({
      success: true,
      message: 'Berhasil keluar',
      data: null,
    });

    const reuseRes = await request(app)
      .get('/api/v1/admin/auth/me')
      .set('Authorization', `Bearer ${token}`);

    expect(reuseRes.status).toBe(401);
    expect(reuseRes.body.success).toBe(false);
  });

  // Pengujian Brute-Force Rate Limiting diletakkan paling akhir
  it('POST /api/v1/admin/auth/login memicu 429 Too Many Requests setelah melebihi RATE_LIMIT_AUTH_MAX', async () => {
    const app = createApp();
    const maxAttempts = Number(process.env.RATE_LIMIT_AUTH_MAX || 15);

    for (let i = 0; i < maxAttempts; i++) {
      const attempt = await request(app)
        .post('/api/v1/admin/auth/login')
        .set('Content-Type', 'application/json')
        .set('X-Forwarded-For', '203.0.113.99')
        .send({ email: 'owner@bloomcraft.id', password: 'salah' });
      expect(attempt.status).toBe(401);
    }

    const blocked = await request(app)
      .post('/api/v1/admin/auth/login')
      .set('Content-Type', 'application/json')
      .set('X-Forwarded-For', '203.0.113.99')
      .send({ email: 'owner@bloomcraft.id', password: 'salah' });

    expect(blocked.status).toBe(429);
    expect(blocked.headers['content-type']).toContain('application/json');
    expect(blocked.body.success).toBe(false);
  });
});
