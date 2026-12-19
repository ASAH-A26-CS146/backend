import http from 'http';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { mockDbState, resetMockDb } from './helpers/mockPrisma';

let fakeAiServer: http.Server | null = null;

function startFakeAiServer(
  handler: (req: http.IncomingMessage, res: http.ServerResponse) => void,
): Promise<void> {
  return new Promise((resolve) => {
    fakeAiServer = http.createServer(handler);
    fakeAiServer.listen(18999, '127.0.0.1', () => resolve());
  });
}

function stopFakeAiServer(): Promise<void> {
  return new Promise((resolve) => {
    if (!fakeAiServer) {
      resolve();
      return;
    }
    fakeAiServer.close(() => {
      fakeAiServer = null;
      resolve();
    });
  });
}

describe('Integrasi BloomCraft AI Service (/api/v1/ai/*)', () => {
  beforeEach(() => {
    resetMockDb();
    // Tambahkan produk kedua agar uji urutan enrichment recommendedProducts terverifikasi
    const now = new Date();
    mockDbState.catalogProducts.push({
      id: 'cat-002',
      imageUrl: 'https://cdn.bloomcraft.id/assets/catalog/pastel-grad.jpg',
      name: 'Sweet Pastel Graduation Bloom',
      slug: 'sweet-pastel-graduation-bloom',
      shortDescription: 'Buket wisuda nuansa pastel lembut.',
      description: 'Buket wisuda warna pastel lembut cocok untuk momen kelulusan.',
      price: 195000,
      discountPrice: null,
      currency: 'IDR',
      category: 'Wisuda',
      occasion: ['Wisuda'],
      tags: ['Pastel', 'Wisuda'],
      flowersIncluded: [{ name: 'Mawar Pink', quantity: 8 }],
      wrappingColor: 'Soft Pink',
      size: 'Medium',
      builderPreset: {
        wrappingId: 'wrp-pink',
        items: [
          { type: 'flower', assetId: 'flw-001', x: 240, y: 180, scale: 1.0, rotation: -10, zIndex: 2 },
          { type: 'filler', assetId: 'flr-001', x: 200, y: 210, scale: 0.9, rotation: 15, zIndex: 1 },
        ],
      },
      isActive: true,
      createdAt: now,
      updatedAt: now,
    });
  });

  afterEach(async () => {
    await stopFakeAiServer();
  });

  it('POST /api/v1/ai/chat sukses (200), meneruskan X-Forwarded-For, dan melakukan enrichment recommendedProducts sesuai urutan', async () => {
    let receivedXff = '';
    let receivedUrl = '';

    await startFakeAiServer((req, res) => {
      receivedXff = String(req.headers['x-forwarded-for'] || '');
      receivedUrl = String(req.url || '');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          success: true,
          message: 'Respons AI berhasil dibuat',
          data: {
            replyText: 'Untuk wisuda pastel budget 200rb, saya sarankan Sweet Pastel Graduation Bloom.',
            suggestedFollowUps: ['Bisa tambah kartu ucapan?'],
            recommendedProductIds: ['cat-002', 'cat-001'],
            cta: {
              whatsapp: {
                enabled: true,
                label: 'Pesan Langsung via WhatsApp',
                templateMessage: 'Halo, saya mau pesan buket wisuda',
                prefilledUrl: 'https://wa.me/6281234567890?text=Halo',
              },
              canvasBuilder: {
                enabled: true,
                label: 'Kustomisasi di 2D Bouquet Builder',
                actionRoute: '/builder',
                initialConfig: {
                  occasion: 'wisuda',
                  colorPalette: 'pastel',
                  maxBudget: 200000,
                  baseProductId: 'cat-002',
                },
              },
            },
            nextAction: 'tampilkan_rekomendasi',
            slots: { acara: 'wisuda', anggaran: 200000, warna: 'pastel' },
          },
        }),
      );
    });

    const app = createApp();
    const res = await request(app)
      .post('/api/v1/ai/chat')
      .set('Content-Type', 'application/json')
      .set('X-Forwarded-For', '203.0.113.45, 10.0.0.1')
      .send({
        message: 'Halo kak, mau cari buket wisuda warna pastel budget 200rb',
        slots: { acara: null, anggaran: null, warna: null },
        sessionId: 'sess-001',
        turnCount: 0,
      });

    expect(res.status).toBe(200);
    expect(receivedUrl).toBe('/api/v1/chat');
    expect(receivedXff).toBe('203.0.113.45');
    expect(res.body.success).toBe(true);
    expect(res.body.data.recommendedProductIds).toEqual(['cat-002', 'cat-001']);
    expect(res.body.data.recommendedProducts).toHaveLength(2);
    // Urutan dipertahankan sesuai recommendedProductIds
    expect(res.body.data.recommendedProducts[0].id).toBe('cat-002');
    expect(res.body.data.recommendedProducts[0].name).toBe('Sweet Pastel Graduation Bloom');
    expect(res.body.data.recommendedProducts[1].id).toBe('cat-001');
    expect(res.body.data.nextAction).toBe('tampilkan_rekomendasi');
    expect(res.body.data.cta.whatsapp.enabled).toBe(true);
    expect(res.body.data.cta.canvasBuilder.initialConfig.builderPreset).toEqual({
      wrappingId: 'wrp-pink',
      items: [
        { type: 'flower', assetId: 'flw-001', x: 240, y: 180, scale: 1.0, rotation: -10, zIndex: 2 },
        { type: 'filler', assetId: 'flr-001', x: 200, y: 210, scale: 0.9, rotation: 15, zIndex: 1 },
      ],
    });
  });

  it('POST /api/v1/ai/selection sukses (200) dengan recommendedProducts kosong jika belum ada rekomendasi', async () => {
    let receivedUrl = '';

    await startFakeAiServer((req, res) => {
      receivedUrl = String(req.url || '');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          success: true,
          message: 'Slot berhasil diperbarui',
          data: {
            replyText: 'Baik, budget Rp 200.000 sudah dicatat. Warna favoritnya apa kak?',
            suggestedFollowUps: ['Pastel', 'Merah Klasik'],
            recommendedProductIds: [],
            nextAction: 'tanya_warna',
            slots: { acara: 'wisuda', anggaran: 200000, warna: null },
          },
        }),
      );
    });

    const app = createApp();
    const res = await request(app)
      .post('/api/v1/ai/selection')
      .set('Content-Type', 'application/json')
      .send({
        field: 'anggaran',
        value: 200000,
        slots: { acara: 'wisuda', anggaran: null, warna: null },
        sessionId: 'sess-001',
      });

    expect(res.status).toBe(200);
    expect(receivedUrl).toBe('/api/v1/selection');
    expect(res.body.success).toBe(true);
    expect(res.body.data.recommendedProducts).toEqual([]);
    expect(res.body.data.nextAction).toBe('tanya_warna');
  });

  it('Validasi Express menolak pesan kosong, > 300 karakter, dan selection field tidak valid dengan 422', async () => {
    const app = createApp();

    const emptyRes = await request(app)
      .post('/api/v1/ai/chat')
      .set('Content-Type', 'application/json')
      .send({ message: '   ' });
    expect(emptyRes.status).toBe(422);
    expect(emptyRes.body.success).toBe(false);

    const longRes = await request(app)
      .post('/api/v1/ai/chat')
      .set('Content-Type', 'application/json')
      .send({ message: 'a'.repeat(301) });
    expect(longRes.status).toBe(422);
    expect(longRes.body.success).toBe(false);

    const badSelectionRes = await request(app)
      .post('/api/v1/ai/selection')
      .set('Content-Type', 'application/json')
      .send({ field: 'ukuran', value: 'besar' });
    expect(badSelectionRes.status).toBe(422);
    expect(badSelectionRes.body.success).toBe(false);
  });

  it('Meneruskan status 429 Too Many Requests dan header Retry-After dari ai-service', async () => {
    await startFakeAiServer((_req, res) => {
      res.writeHead(429, {
        'Content-Type': 'application/json',
        'Retry-After': '45',
      });
      res.end(
        JSON.stringify({
          success: false,
          message: 'Batas permintaan chat tercapai. Coba lagi dalam 45 detik.',
        }),
      );
    });

    const app = createApp();
    const res = await request(app)
      .post('/api/v1/ai/chat')
      .set('Content-Type', 'application/json')
      .send({ message: 'Halo kak' });

    expect(res.status).toBe(429);
    expect(res.headers['retry-after']).toBe('45');
    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('45 detik');
  });

  it('Menangani ai-service mati (connection refused) dan timeout secara graceful dengan 503 + fallback CTA WhatsApp', async () => {
    const app = createApp();

    // 1. Connection refused (server tidak menyala)
    const downRes = await request(app)
      .post('/api/v1/ai/chat')
      .set('Content-Type', 'application/json')
      .send({ message: 'Cari buket mawar' });

    expect(downRes.status).toBe(503);
    expect(downRes.body.success).toBe(false);
    expect(downRes.body.data?.cta?.whatsapp?.prefilledUrl).toContain('https://wa.me/6281234567890');

    // 2. Timeout melebihi AI_SERVICE_TIMEOUT_MS (1500ms di setup.ts)
    await startFakeAiServer((_req, res) => {
      setTimeout(() => {
        if (!res.writableEnded) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ success: true, data: {} }));
        }
      }, 3000);
    });

    const timeoutRes = await request(app)
      .post('/api/v1/ai/chat')
      .set('Content-Type', 'application/json')
      .send({ message: 'Tes timeout' });

    expect(timeoutRes.status).toBe(503);
    expect(timeoutRes.body.success).toBe(false);
    expect(timeoutRes.body.data?.cta?.whatsapp?.enabled).toBe(true);
  });

  it('GET /api/v1/ai/health mengembalikan 200 saat ai-service sehat dan 503 saat mati', async () => {
    const app = createApp();

    const downHealth = await request(app).get('/api/v1/ai/health');
    expect(downHealth.status).toBe(503);

    await startFakeAiServer((req, res) => {
      expect(req.url).toBe('/health');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          success: true,
          status: 'healthy',
          service: 'BloomCraft AI',
          model_loaded: true,
        }),
      );
    });

    const okHealth = await request(app).get('/api/v1/ai/health');
    expect(okHealth.status).toBe(200);
    expect(okHealth.body.success).toBe(true);
    expect(okHealth.body.data.model_loaded).toBe(true);
  });

  it('Menyimpan riwayat hasil layanan Gen AI ke database dan dapat diakses admin via GET /api/v1/admin/ai/history', async () => {
    await startFakeAiServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          success: true,
          message: 'Respons AI berhasil dibuat',
          data: {
            replyText: 'Rekomendasi buket ulang tahun warna pink tersedia.',
            suggestedFollowUps: ['Mau lihat ukuran medium?'],
            recommendedProductIds: ['cat-001'],
            nextAction: 'tampilkan_rekomendasi',
            slots: { acara: 'ulang tahun', anggaran: 200000, warna: 'pink' },
          },
        }),
      );
    });

    const app = createApp();
    const chatRes = await request(app)
      .post('/api/v1/ai/chat')
      .set('Content-Type', 'application/json')
      .send({
        message: 'Cari buket ulang tahun warna pink',
        slots: { acara: null, anggaran: null, warna: null },
        sessionId: 'sess-history-01',
        turnCount: 1,
      });

    expect(chatRes.status).toBe(200);
    expect(mockDbState.aiChatHistories.length).toBe(1);
    expect(mockDbState.aiChatHistories[0].sessionId).toBe('sess-history-01');
    expect(mockDbState.aiChatHistories[0].endpointType).toBe('chat');
    expect(mockDbState.aiChatHistories[0].recommendedProductIds).toEqual(['cat-001']);

    // Tanpa token admin ditolak 401
    const unauthRes = await request(app).get('/api/v1/admin/ai/history');
    expect(unauthRes.status).toBe(401);

    // Login admin lalu baca riwayat AI
    const loginRes = await request(app)
      .post('/api/v1/admin/auth/login')
      .set('Content-Type', 'application/json')
      .send({ email: 'owner@bloomcraft.id', password: 'bloomcraft123' });
    expect(loginRes.status).toBe(200);

    const historyRes = await request(app)
      .get('/api/v1/admin/ai/history?sessionId=sess-history-01&limit=10')
      .set('Authorization', `Bearer ${loginRes.body.data.token}`);

    expect(historyRes.status).toBe(200);
    expect(historyRes.body.success).toBe(true);
    expect(historyRes.body.data).toHaveLength(1);
    expect(historyRes.body.data[0].replyText).toBe(
      'Rekomendasi buket ulang tahun warna pink tersedia.',
    );
  });
});
