import http from 'http';
import { describe, it, expect, afterEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { createMockAiApp } from '../mock-ai-service/src/server';

let mockAiServer: http.Server | null = null;

function startMockAiServer(
  handler: (req: http.IncomingMessage, res: http.ServerResponse) => void,
): Promise<void> {
  return new Promise((resolve) => {
    mockAiServer = http.createServer(handler);
    mockAiServer.listen(18999, '127.0.0.1', () => resolve());
  });
}

function stopMockAiServer(): Promise<void> {
  return new Promise((resolve) => {
    if (!mockAiServer) {
      resolve();
      return;
    }
    mockAiServer.close(() => {
      mockAiServer = null;
      resolve();
    });
  });
}

describe('Fase 7: Modul Proxy & Adapter ChatBot AI (POST /api/v1/chat)', () => {
  afterEach(async () => {
    await stopMockAiServer();
  });

  it('POST /api/v1/chat meneruskan request ke service AI dan mengembalikan 200 dengan ApiResponseEnvelope<ChatApiResponse>', async () => {
    await startMockAiServer((req, res) => {
      expect(req.headers['x-api-key']).toBe('test-ai-secret-key');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          replyText: 'Saya merekomendasikan Sweet Pastel Graduation Bloom untuk wisuda.',
          suggestedFollowUps: ['Bisa tambah kartu ucapan?', 'Berapa lama pembuatannya?'],
          recommendedProductIds: ['cat-001'],
        }),
      );
    });

    const app = createApp();
    const res = await request(app)
      .post('/api/v1/chat')
      .set('Content-Type', 'application/json')
      .send({
        messages: [
          { role: 'assistant', content: 'Halo! Ada momen spesial apa hari ini?' },
          { role: 'user', content: 'Saya cari buket wisuda' },
        ],
        prompt: 'Yang warnanya pastel dan di bawah 200 ribu ada?',
      });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      success: true,
      message: 'Respons AI berhasil dibuat',
      data: {
        replyText: 'Saya merekomendasikan Sweet Pastel Graduation Bloom untuk wisuda.',
        suggestedFollowUps: ['Bisa tambah kartu ucapan?', 'Berapa lama pembuatannya?'],
        recommendedProductIds: ['cat-001'],
      },
    });
  });

  it('POST /api/v1/chat menolak prompt kosong atau payload tidak valid dengan 422', async () => {
    const app = createApp();
    const res = await request(app)
      .post('/api/v1/chat')
      .set('Content-Type', 'application/json')
      .send({
        messages: [],
        prompt: '',
      });

    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);
  });

  it('POST /api/v1/chat mengembalikan 502 Bad Gateway saat service AI mati atau mengembalikan respons rusak', async () => {
    const app = createApp();

    // 1. Service AI mati (connection refused)
    const downRes = await request(app)
      .post('/api/v1/chat')
      .set('Content-Type', 'application/json')
      .send({
        messages: [],
        prompt: 'Rekomendasi buket mawar',
      });
    expect(downRes.status).toBe(502);
    expect(downRes.body.success).toBe(false);

    // 2. Service AI mengembalikan HTML / non-JSON
    await startMockAiServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<html>Bad response</html>');
    });

    const badJsonRes = await request(app)
      .post('/api/v1/chat')
      .set('Content-Type', 'application/json')
      .send({
        messages: [],
        prompt: 'Rekomendasi buket mawar',
      });
    expect(badJsonRes.status).toBe(502);
    expect(badJsonRes.body.success).toBe(false);
  });

  it('POST /api/v1/chat mengembalikan 504 Gateway Timeout saat service AI melebihi AI_SERVICE_TIMEOUT_MS', async () => {
    await startMockAiServer((_req, res) => {
      setTimeout(() => {
        if (!res.writableEnded) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ replyText: 'terlambat' }));
        }
      }, 3000);
    });

    const app = createApp();
    const res = await request(app)
      .post('/api/v1/chat')
      .set('Content-Type', 'application/json')
      .send({
        messages: [],
        prompt: 'Tes timeout AI',
      });

    expect(res.status).toBe(504);
    expect(res.headers['content-type']).toContain('application/json');
    expect(res.body.success).toBe(false);
  });

  it('Integrasi penuh dengan mock-ai-service: respons kontekstual wisuda (200) & __SIMULATE_ERROR__ (502)', async () => {
    const mockAiExpress = createMockAiApp();
    await new Promise<void>((resolve) => {
      mockAiServer = mockAiExpress.listen(18999, '127.0.0.1', () => resolve());
    });

    const app = createApp();
    const okRes = await request(app)
      .post('/api/v1/chat')
      .set('Content-Type', 'application/json')
      .send({
        messages: [],
        prompt: 'Saya cari buket bunga untuk wisuda teman di bawah 200 ribu',
      });

    expect(okRes.status).toBe(200);
    expect(okRes.body.success).toBe(true);
    expect(okRes.body.data.replyText).toContain('wisuda');
    expect(Array.isArray(okRes.body.data.suggestedFollowUps)).toBe(true);
    expect(Array.isArray(okRes.body.data.recommendedProductIds)).toBe(true);

    const errRes = await request(app)
      .post('/api/v1/chat')
      .set('Content-Type', 'application/json')
      .send({
        messages: [],
        prompt: '__SIMULATE_ERROR__',
      });

    expect(errRes.status).toBe(502);
    expect(errRes.body.success).toBe(false);
  });
});
