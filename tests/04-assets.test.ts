import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import sharp from 'sharp';
import { createApp } from '../src/app';
import { mockDbState, resetMockDb } from './helpers/mockPrisma';

async function createPng(width: number, height: number): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 255, g: 182, b: 193, alpha: 0.9 },
    },
  })
    .png()
    .toBuffer();
}

async function getAdminToken(app: ReturnType<typeof createApp>): Promise<string> {
  const res = await request(app)
    .post('/api/v1/admin/auth/login')
    .set('Content-Type', 'application/json')
    .send({ email: 'owner@bloomcraft.id', password: 'bloomcraft123' });
  return res.body.data.token;
}

describe('Fase 4: Modul Aset Kanvas — Bunga & Wrapping + Proteksi Anti-SSRF', () => {
  beforeEach(() => {
    resetMockDb();
  });

  it('CRUD lengkap aset bunga + defaultHeightPx=150 + sinkronisasi publik vs admin + auto-delete S3', async () => {
    const app = createApp();
    const token = await getAdminToken(app);

    // Upload image first so MediaAsset is recorded
    const png = await createPng(300, 300);
    const uploadRes = await request(app)
      .post('/api/v1/admin/media/upload')
      .set('Authorization', `Bearer ${token}`)
      .field('folder', 'flowers')
      .attach('file', png, 'tulip.png');
    expect(uploadRes.status).toBe(201);
    const uploadedUrl = uploadRes.body.data.url;

    // Create flower without defaultHeightPx and thumbnailUrl
    const createRes = await request(app)
      .post('/api/v1/admin/assets/flowers')
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', 'application/json')
      .send({
        name: 'Tulip Kuning',
        imageUrl: uploadedUrl,
        unitPrice: 18000,
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.data).toMatchObject({
      name: 'Tulip Kuning',
      imageUrl: uploadedUrl,
      thumbnailUrl: null,
      unitPrice: 18000,
      defaultHeightPx: 150,
      isActive: true,
    });
    const flowerId = createRes.body.data.id;

    // Public list includes active flower
    const pub1 = await request(app).get('/api/v1/assets/flowers');
    expect(pub1.status).toBe(200);
    expect(pub1.body.data.some((f: any) => f.id === flowerId)).toBe(true);

    // Deactivate flower via PATCH /status
    const patchRes = await request(app)
      .patch(`/api/v1/admin/assets/flowers/${flowerId}/status`)
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', 'application/json')
      .send({ isActive: false });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.isActive).toBe(false);

    // Public list hides inactive flower, admin list still shows it
    const pub2 = await request(app).get('/api/v1/assets/flowers');
    expect(pub2.body.data.some((f: any) => f.id === flowerId)).toBe(false);

    const adminList = await request(app)
      .get('/api/v1/admin/assets/flowers')
      .set('Authorization', `Bearer ${token}`);
    expect(adminList.body.data.some((f: any) => f.id === flowerId)).toBe(true);

    // Delete flower -> cleans up MediaAsset & S3 object
    const delRes = await request(app)
      .delete(`/api/v1/admin/assets/flowers/${flowerId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(delRes.status).toBe(200);
    expect(mockDbState.mediaAssets.some((m) => m.url === uploadedUrl)).toBe(false);
  });

  it('CRUD lengkap aset filler (defaultHeightPx=140) dan others (defaultHeightPx=120) + sinkronisasi publik vs admin + auto-delete media', async () => {
    const app = createApp();
    const token = await getAdminToken(app);
    const png = await createPng(250, 350);

    // --- FILLER ---
    const fillerUpload = await request(app)
      .post('/api/v1/admin/media/upload')
      .set('Authorization', `Bearer ${token}`)
      .field('folder', 'fillers')
      .attach('file', png, 'eucalyptus.png');
    expect(fillerUpload.status).toBe(201);
    const fillerUrl = fillerUpload.body.data.url;

    const createFillerRes = await request(app)
      .post('/api/v1/admin/assets/fillers')
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', 'application/json')
      .send({
        name: 'Baby Breath Putih',
        imageUrl: fillerUrl,
        unitPrice: 9000,
      });
    expect(createFillerRes.status).toBe(201);
    expect(createFillerRes.body.data).toMatchObject({
      name: 'Baby Breath Putih',
      imageUrl: fillerUrl,
      thumbnailUrl: null,
      unitPrice: 9000,
      defaultHeightPx: 140,
      isActive: true,
    });
    const fillerId = createFillerRes.body.data.id;

    const pubFillers1 = await request(app).get('/api/v1/assets/fillers');
    expect(pubFillers1.status).toBe(200);
    expect(pubFillers1.body.data.some((f: any) => f.id === fillerId)).toBe(true);

    const updateFillerRes = await request(app)
      .put(`/api/v1/admin/assets/fillers/${fillerId}`)
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', 'application/json')
      .send({
        name: 'Baby Breath Premium',
        imageUrl: fillerUrl,
        unitPrice: 12000,
        defaultHeightPx: 145,
        isActive: true,
      });
    expect(updateFillerRes.status).toBe(200);
    expect(updateFillerRes.body.data.unitPrice).toBe(12000);

    const patchFillerRes = await request(app)
      .patch(`/api/v1/admin/assets/fillers/${fillerId}/status`)
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', 'application/json')
      .send({ isActive: false });
    expect(patchFillerRes.status).toBe(200);

    const pubFillers2 = await request(app).get('/api/v1/assets/fillers');
    expect(pubFillers2.body.data.some((f: any) => f.id === fillerId)).toBe(false);

    const delFillerRes = await request(app)
      .delete(`/api/v1/admin/assets/fillers/${fillerId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(delFillerRes.status).toBe(200);
    expect(mockDbState.mediaAssets.some((m) => m.url === fillerUrl)).toBe(false);

    // --- OTHERS ---
    const otherUpload = await request(app)
      .post('/api/v1/admin/media/upload')
      .set('Authorization', `Bearer ${token}`)
      .field('folder', 'others')
      .attach('file', png, 'pita.png');
    expect(otherUpload.status).toBe(201);
    const otherUrl = otherUpload.body.data.url;

    const createOtherRes = await request(app)
      .post('/api/v1/admin/assets/others')
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', 'application/json')
      .send({
        name: 'Topper Wisuda',
        imageUrl: otherUrl,
        unitPrice: 7500,
      });
    expect(createOtherRes.status).toBe(201);
    expect(createOtherRes.body.data).toMatchObject({
      name: 'Topper Wisuda',
      imageUrl: otherUrl,
      thumbnailUrl: null,
      unitPrice: 7500,
      defaultHeightPx: 120,
      isActive: true,
    });
    const otherId = createOtherRes.body.data.id;

    const pubOthers1 = await request(app).get('/api/v1/assets/others');
    expect(pubOthers1.status).toBe(200);
    expect(pubOthers1.body.data.some((o: any) => o.id === otherId)).toBe(true);

    const delOtherRes = await request(app)
      .delete(`/api/v1/admin/assets/others/${otherId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(delOtherRes.status).toBe(200);
    expect(mockDbState.mediaAssets.some((m) => m.url === otherUrl)).toBe(false);
  });

  it('Wrapping menolak dimensi frontImageUrl & backImageUrl yang berbeda dengan 422 beserta ukuran piksel', async () => {
    const app = createApp();
    const token = await getAdminToken(app);

    const frontUpload = await request(app)
      .post('/api/v1/admin/media/upload')
      .set('Authorization', `Bearer ${token}`)
      .field('folder', 'wrappings')
      .attach('file', await createPng(800, 1000), 'depan.png');
    const backUpload = await request(app)
      .post('/api/v1/admin/media/upload')
      .set('Authorization', `Bearer ${token}`)
      .field('folder', 'wrappings')
      .attach('file', await createPng(800, 950), 'belakang.png');

    const res = await request(app)
      .post('/api/v1/admin/assets/wrappings')
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', 'application/json')
      .send({
        name: 'Lavender Mist',
        frontImageUrl: frontUpload.body.data.url,
        backImageUrl: backUpload.body.data.url,
        basePrice: 28000,
        isActive: true,
      });

    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('800x1000');
    expect(res.body.message).toContain('800x950');
  });

  it('Wrapping menerima dimensi identik (201), default & custom frontLayerOpacity, update via PUT, dan tolak opacity di luar 0-1 (422)', async () => {
    const app = createApp();
    const token = await getAdminToken(app);

    const frontUpload = await request(app)
      .post('/api/v1/admin/media/upload')
      .set('Authorization', `Bearer ${token}`)
      .field('folder', 'wrappings')
      .attach('file', await createPng(800, 1000), 'depan.png');
    const backUpload = await request(app)
      .post('/api/v1/admin/media/upload')
      .set('Authorization', `Bearer ${token}`)
      .field('folder', 'wrappings')
      .attach('file', await createPng(800, 1000), 'belakang.png');

    // 1. Default frontLayerOpacity = 1 saat tidak dikirim
    const defaultCreateRes = await request(app)
      .post('/api/v1/admin/assets/wrappings')
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', 'application/json')
      .send({
        name: 'Sage Green',
        frontImageUrl: frontUpload.body.data.url,
        backImageUrl: backUpload.body.data.url,
        basePrice: 27000,
        isActive: true,
      });

    expect(defaultCreateRes.status).toBe(201);
    expect(defaultCreateRes.body.data.frontLayerOpacity).toBe(1);
    const wrappingId = defaultCreateRes.body.data.id;

    // 2. Explicit frontLayerOpacity = 0.65
    const customCreateRes = await request(app)
      .post('/api/v1/admin/assets/wrappings')
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', 'application/json')
      .send({
        name: 'Translucent Pearl',
        frontImageUrl: frontUpload.body.data.url,
        backImageUrl: backUpload.body.data.url,
        frontLayerOpacity: 0.65,
        basePrice: 29000,
        isActive: true,
      });

    expect(customCreateRes.status).toBe(201);
    expect(customCreateRes.body.data.frontLayerOpacity).toBe(0.65);
    const customWrappingId = customCreateRes.body.data.id;

    // 3. Sinkron dengan endpoint publik customer
    const pubRes = await request(app).get('/api/v1/assets/wrappings');
    expect(pubRes.status).toBe(200);
    const defaultWrap = pubRes.body.data.find((w: any) => w.id === wrappingId);
    const customWrap = pubRes.body.data.find((w: any) => w.id === customWrappingId);
    expect(defaultWrap?.frontLayerOpacity).toBe(1);
    expect(customWrap?.frontLayerOpacity).toBe(0.65);

    // 4. Update frontLayerOpacity via PUT
    const updateRes = await request(app)
      .put(`/api/v1/admin/assets/wrappings/${customWrappingId}`)
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', 'application/json')
      .send({
        name: 'Translucent Pearl Updated',
        frontImageUrl: frontUpload.body.data.url,
        backImageUrl: backUpload.body.data.url,
        frontLayerOpacity: 0.85,
        basePrice: 31000,
        isActive: true,
      });

    expect(updateRes.status).toBe(200);
    expect(updateRes.body.data.frontLayerOpacity).toBe(0.85);

    // 5. Validasi tolak frontLayerOpacity di luar 0-1 atau bukan angka (422)
    for (const invalidOpacity of [-0.1, 1.05, '0.5']) {
      const invalidRes = await request(app)
        .post('/api/v1/admin/assets/wrappings')
        .set('Authorization', `Bearer ${token}`)
        .set('Content-Type', 'application/json')
        .send({
          name: 'Invalid Opacity',
          frontImageUrl: frontUpload.body.data.url,
          backImageUrl: backUpload.body.data.url,
          frontLayerOpacity: invalidOpacity,
          basePrice: 25000,
        });
      expect(invalidRes.status).toBe(422);
      expect(invalidRes.body.success).toBe(false);
    }
  });

  it('Proteksi Anti-SSRF menolak URL metadata AWS EC2, loopback 127.0.0.1, dan localhost dengan 422', async () => {
    const app = createApp();
    const token = await getAdminToken(app);

    const ssrfTargets = [
      'http://169.254.169.254/latest/meta-data/',
      'https://169.254.169.254/latest/meta-data/',
      'http://127.0.0.1:3000/api/v1/health',
      'https://localhost/secret.png',
      'https://10.0.0.1/internal.png',
    ];

    for (const url of ssrfTargets) {
      const res = await request(app)
        .post('/api/v1/admin/assets/wrappings')
        .set('Authorization', `Bearer ${token}`)
        .set('Content-Type', 'application/json')
        .send({
          name: 'SSRF Test',
          frontImageUrl: url,
          backImageUrl: url,
          basePrice: 25000,
        });

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
    }
  });

  it('Validasi menolak nilai negatif, payload XSS (422), dan ID fiktif (404)', async () => {
    const app = createApp();
    const token = await getAdminToken(app);

    const negRes = await request(app)
      .post('/api/v1/admin/assets/flowers')
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', 'application/json')
      .send({
        name: 'Bunga Negatif',
        imageUrl: 'https://cdn.bloomcraft.id/assets/flowers/test.png',
        unitPrice: -5000,
      });
    expect(negRes.status).toBe(422);

    const xssRes = await request(app)
      .post('/api/v1/admin/assets/flowers')
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', 'application/json')
      .send({
        name: '<script>alert(1)</script>',
        imageUrl: 'https://cdn.bloomcraft.id/assets/flowers/test.png',
        unitPrice: 15000,
      });
    expect(xssRes.status).toBe(422);

    const notFoundRes = await request(app)
      .delete('/api/v1/admin/assets/flowers/id-tidak-ditemukan-999')
      .set('Authorization', `Bearer ${token}`);
    expect(notFoundRes.status).toBe(404);
  });
});
