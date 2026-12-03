import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import sharp from 'sharp';
import { createApp } from '../src/app';
import { mockDbState, resetMockDb } from './helpers/mockPrisma';

async function createTestPng(width = 400, height = 500): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 220, g: 38, b: 38, alpha: 0.5 },
    },
  })
    .png()
    .toBuffer();
}

async function createTestJpeg(width = 600, height = 400): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 255, g: 200, b: 200 },
    },
  })
    .jpeg()
    .toBuffer();
}

async function getAdminToken(app: ReturnType<typeof createApp>): Promise<string> {
  const res = await request(app)
    .post('/api/v1/admin/auth/login')
    .set('Content-Type', 'application/json')
    .send({ email: 'owner@bloomcraft.id', password: 'bloomcraft123' });
  return res.body.data.token;
}

describe('Fase 3: Modul Upload Media, Validasi Magic-Bytes & S3 Storage', () => {
  beforeEach(() => {
    resetMockDb();
  });

  it('POST /api/v1/admin/media/upload berhasil mengunggah PNG transparan ke folder flowers (201) dan menyimpan MediaAsset', async () => {
    const app = createApp();
    const token = await getAdminToken(app);
    const pngBuffer = await createTestPng(400, 500);

    const res = await request(app)
      .post('/api/v1/admin/media/upload')
      .set('Authorization', `Bearer ${token}`)
      .field('folder', 'flowers')
      .attach('file', pngBuffer, 'mawar-merah.png');

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toMatchObject({
      url: expect.stringContaining('/assets/flowers/'),
      width: 400,
      height: 500,
      mimeType: 'image/png',
      sizeBytes: pngBuffer.length,
    });
    expect(mockDbState.mediaAssets.length).toBe(1);
    expect(mockDbState.mediaAssets[0].url).toBe(res.body.data.url);
  });

  it('POST /api/v1/admin/media/upload mengizinkan JPEG valid pada folder catalog (201)', async () => {
    const app = createApp();
    const token = await getAdminToken(app);
    const jpegBuffer = await createTestJpeg(600, 400);

    const res = await request(app)
      .post('/api/v1/admin/media/upload')
      .set('Authorization', `Bearer ${token}`)
      .field('folder', 'catalog')
      .attach('file', jpegBuffer, 'bouquet.jpg');

    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      width: 600,
      height: 400,
      mimeType: 'image/jpeg',
    });
  });

  it('POST /api/v1/admin/media/upload menolak serangan MIME spoofing (.txt diubah jadi .png) dengan 415', async () => {
    const app = createApp();
    const token = await getAdminToken(app);
    const fakePng = Buffer.from('<script>alert("xss")</script> ini bukan gambar PNG');

    const res = await request(app)
      .post('/api/v1/admin/media/upload')
      .set('Authorization', `Bearer ${token}`)
      .field('folder', 'flowers')
      .attach('file', fakePng, { filename: 'malicious.png', contentType: 'image/png' });

    expect(res.status).toBe(415);
    expect(res.body.success).toBe(false);
  });

  it('POST /api/v1/admin/media/upload menolak JPEG pada folder kanvas flowers/fillers/others/wrappings dengan 415 dan mengizinkan PNG pada fillers/others (201)', async () => {
    const app = createApp();
    const token = await getAdminToken(app);
    const jpegBuffer = await createTestJpeg(400, 400);
    const pngBuffer = await createTestPng(250, 350);

    for (const folder of ['flowers', 'fillers', 'others', 'wrappings']) {
      const resJpeg = await request(app)
        .post('/api/v1/admin/media/upload')
        .set('Authorization', `Bearer ${token}`)
        .field('folder', folder)
        .attach('file', jpegBuffer, `${folder}.jpg`);
      expect(resJpeg.status).toBe(415);
    }

    for (const folder of ['fillers', 'others']) {
      const resPng = await request(app)
        .post('/api/v1/admin/media/upload')
        .set('Authorization', `Bearer ${token}`)
        .field('folder', folder)
        .attach('file', pngBuffer, `${folder}.png`);
      expect(resPng.status).toBe(201);
      expect(resPng.body.data.url).toContain(`/assets/${folder}/`);
    }
  });

  it('POST /api/v1/admin/media/upload menolak file melebihi 5MB dengan 413 Payload Too Large JSON envelope', async () => {
    const app = createApp();
    const token = await getAdminToken(app);
    const oversizedBuffer = Buffer.alloc(5 * 1024 * 1024 + 1024, 0x41);

    const res = await request(app)
      .post('/api/v1/admin/media/upload')
      .set('Authorization', `Bearer ${token}`)
      .field('folder', 'catalog')
      .attach('file', oversizedBuffer, 'terlalu-besar.png');

    expect(res.status).toBe(413);
    expect(res.headers['content-type']).toContain('application/json');
    expect(res.body.success).toBe(false);
  });

  it('POST /api/v1/admin/media/upload menolak serangan Path Traversal pada folder dengan 422', async () => {
    const app = createApp();
    const token = await getAdminToken(app);
    const pngBuffer = await createTestPng(100, 100);

    const res = await request(app)
      .post('/api/v1/admin/media/upload')
      .set('Authorization', `Bearer ${token}`)
      .field('folder', '../../etc')
      .attach('file', pngBuffer, 'hack.png');

    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);
  });
});
