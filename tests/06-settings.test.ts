import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { resetMockDb } from './helpers/mockPrisma';

async function getAdminToken(app: ReturnType<typeof createApp>): Promise<string> {
  const res = await request(app)
    .post('/api/v1/admin/auth/login')
    .set('Content-Type', 'application/json')
    .send({ email: 'owner@bloomcraft.id', password: 'bloomcraft123' });
  return res.body.data.token;
}

describe('Fase 6: Modul Pengaturan Toko & Konfigurasi AI (/settings & /admin/settings)', () => {
  beforeEach(() => {
    resetMockDb();
  });

  it('GET /api/v1/admin/settings menolak akses tanpa token (401) dan mengembalikan data dengan token valid (200)', async () => {
    const app = createApp();

    const unauth = await request(app).get('/api/v1/admin/settings');
    expect(unauth.status).toBe(401);

    const token = await getAdminToken(app);
    const authRes = await request(app)
      .get('/api/v1/admin/settings')
      .set('Authorization', `Bearer ${token}`);

    expect(authRes.status).toBe(200);
    expect(authRes.body.success).toBe(true);
    expect(authRes.body.data).toMatchObject({
      storeProfile: expect.objectContaining({
        brandName: 'Bloomcraft AI',
        whatsappNumber: expect.any(String),
      }),
      pricingRules: expect.objectContaining({
        baseArrangementFee: 20000,
      }),
      aiAssistantConfig: expect.objectContaining({
        welcomeMessage: expect.any(String),
        defaultSuggestedFollowUps: expect.any(Array),
      }),
      updatedAt: expect.any(String),
    });
  });

  it('PUT /api/v1/admin/settings memperbarui pengaturan dan langsung sinkron ke GET /api/v1/settings publik', async () => {
    const app = createApp();
    const token = await getAdminToken(app);

    const updatedPayload = {
      storeProfile: {
        brandName: 'Bloomcraft AI Studio',
        whatsappNumber: '6289988776655',
        studioAddress: 'Jl. Margonda Raya No. 99, Depok',
        operationalHours: 'Senin - Sabtu, 08.00 - 21.00 WIB',
      },
      pricingRules: {
        baseArrangementFee: 25000,
        smallScaleMax: 0.9,
        mediumScaleMax: 1.2,
        smallWrappingMultiplier: 0.85,
        mediumWrappingMultiplier: 1.0,
        largeWrappingMultiplier: 1.3,
        priceRangeTolerancePercent: 12,
      },
      aiAssistantConfig: {
        welcomeMessage: 'Selamat datang di Bloomcraft AI! Ada buket yang bisa kami bantu?',
        defaultSuggestedFollowUps: ['Buket wisuda pastel?', 'Buket anniversary romantis?'],
      },
    };

    const putRes = await request(app)
      .put('/api/v1/admin/settings')
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', 'application/json')
      .send(updatedPayload);

    expect(putRes.status).toBe(200);
    expect(putRes.body.data.storeProfile.whatsappNumber).toBe('6289988776655');

    const pubRes = await request(app).get('/api/v1/settings');
    expect(pubRes.status).toBe(200);
    expect(pubRes.body.data).toMatchObject(updatedPayload);
  });

  it('PUT /api/v1/admin/settings menolak payload tidak valid (biaya negatif / WA bukan angka) dengan 422', async () => {
    const app = createApp();
    const token = await getAdminToken(app);

    const res = await request(app)
      .put('/api/v1/admin/settings')
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', 'application/json')
      .send({
        storeProfile: {
          brandName: 'Bloomcraft AI',
          whatsappNumber: 'bukan-nomor',
          studioAddress: 'Depok',
          operationalHours: '09.00 - 20.00',
        },
        pricingRules: {
          baseArrangementFee: -1000,
          smallScaleMax: 0.9,
          mediumScaleMax: 1.15,
          smallWrappingMultiplier: 0.85,
          mediumWrappingMultiplier: 1.0,
          largeWrappingMultiplier: 1.25,
          priceRangeTolerancePercent: 10,
        },
        aiAssistantConfig: {
          welcomeMessage: 'Halo',
          defaultSuggestedFollowUps: ['Tes'],
        },
      });

    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);
  });
});
