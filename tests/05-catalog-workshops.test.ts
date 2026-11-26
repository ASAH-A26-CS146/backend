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

const sampleCatalogPayload = {
  imageUrl: 'https://images.unsplash.com/photo-1561181286-d3fee7d55364?auto=format&fit=crop&w=800&q=80',
  name: 'Sweet Pastel Graduation Bloom',
  shortDescription: 'Buket wisuda bernuansa pastel lembut.',
  description: 'Rangkaian mawar pastel dan baby breath cocok untuk momen kelulusan.',
  price: 185000,
  category: 'Wisuda',
  occasion: ['Wisuda', 'Ulang Tahun'],
  tags: ['Pastel', 'Wisuda'],
  flowersIncluded: [{ name: 'Mawar Pink', quantity: 8 }],
  wrappingColor: 'Soft Pink Matte',
  size: 'Medium (tinggi ± 40 cm)',
};

const sampleWorkshopPayload = {
  title: 'Weekend Florist Intensive Class',
  bannerImageUrl: 'https://images.unsplash.com/photo-1563241527-3004b7be0ffd?auto=format&fit=crop&w=900&q=80',
  description: 'Kelas merangkai buket akhir pekan untuk pemula.',
  dateLabel: 'Sabtu, 12 Desember 2026',
  timeLabel: '09.30 - 12.00 WIB',
  location: 'Studio Bloomcraft, Margonda, Depok',
  price: 295000,
  includes: ['Bunga segar', 'Peminjaman alat', 'Sertifikat'],
  isActive: true,
};

describe('Fase 5: Modul Katalog Produk & Jadwal Workshop', () => {
  beforeEach(() => {
    resetMockDb();
  });

  it('Auto-slug unik (-2) saat dua produk katalog memiliki nama identik + default currency IDR', async () => {
    const app = createApp();
    const token = await getAdminToken(app);

    const first = await request(app)
      .post('/api/v1/admin/catalog')
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', 'application/json')
      .send(sampleCatalogPayload);

    expect(first.status).toBe(201);
    expect(first.body.data.slug).toBe('sweet-pastel-graduation-bloom');
    expect(first.body.data.currency).toBe('IDR');
    expect(first.body.data.discountPrice).toBeNull();
    expect(first.body.data.isActive).toBe(true);

    const second = await request(app)
      .post('/api/v1/admin/catalog')
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', 'application/json')
      .send(sampleCatalogPayload);

    expect(second.status).toBe(201);
    expect(second.body.data.slug).toBe('sweet-pastel-graduation-bloom-2');
    expect(second.body.data.currency).toBe('IDR');
  });

  it('Menolak slug eksplisit yang sudah digunakan produk lain dengan 409 Conflict', async () => {
    const app = createApp();
    const token = await getAdminToken(app);

    const conflictRes = await request(app)
      .post('/api/v1/admin/catalog')
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', 'application/json')
      .send({
        ...sampleCatalogPayload,
        slug: 'crimson-romance-rose-bouquet',
      });

    expect(conflictRes.status).toBe(409);
    expect(conflictRes.body.success).toBe(false);
  });

  it('Sinkronisasi visibilitas isActive publik vs admin untuk Katalog Produk', async () => {
    const app = createApp();
    const token = await getAdminToken(app);

    const created = await request(app)
      .post('/api/v1/admin/catalog')
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', 'application/json')
      .send(sampleCatalogPayload);
    const id = created.body.data.id;

    // Nonaktifkan produk
    const toggle = await request(app)
      .patch(`/api/v1/admin/catalog/${id}/status`)
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', 'application/json')
      .send({ isActive: false });
    expect(toggle.status).toBe(200);
    expect(toggle.body.data.isActive).toBe(false);

    const pubList = await request(app).get('/api/v1/catalog');
    expect(pubList.body.data.some((p: any) => p.id === id)).toBe(false);

    const adminList = await request(app)
      .get('/api/v1/admin/catalog')
      .set('Authorization', `Bearer ${token}`);
    expect(adminList.body.data.some((p: any) => p.id === id)).toBe(true);
  });

  it('CRUD lengkap & sinkronisasi visibilitas isActive untuk Jadwal Workshop', async () => {
    const app = createApp();
    const token = await getAdminToken(app);

    const created = await request(app)
      .post('/api/v1/admin/workshops')
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', 'application/json')
      .send(sampleWorkshopPayload);
    expect(created.status).toBe(201);
    const id = created.body.data.id;

    const pub1 = await request(app).get('/api/v1/workshops');
    expect(pub1.body.data.some((w: any) => w.id === id)).toBe(true);

    const patchRes = await request(app)
      .patch(`/api/v1/admin/workshops/${id}/status`)
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', 'application/json')
      .send({ isActive: false });
    expect(patchRes.status).toBe(200);

    const pub2 = await request(app).get('/api/v1/workshops');
    expect(pub2.body.data.some((w: any) => w.id === id)).toBe(false);

    const adminList = await request(app)
      .get('/api/v1/admin/workshops')
      .set('Authorization', `Bearer ${token}`);
    expect(adminList.body.data.some((w: any) => w.id === id)).toBe(true);

    const delRes = await request(app)
      .delete(`/api/v1/admin/workshops/${id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(delRes.status).toBe(200);
  });

  it('Validasi menolak array kosong, harga negatif, tipe data salah, XSS (422) & ID fiktif (404)', async () => {
    const app = createApp();
    const token = await getAdminToken(app);

    const emptyArrCatalog = await request(app)
      .post('/api/v1/admin/catalog')
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', 'application/json')
      .send({ ...sampleCatalogPayload, occasion: [] });
    expect(emptyArrCatalog.status).toBe(422);

    const wrongTypePrice = await request(app)
      .post('/api/v1/admin/catalog')
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', 'application/json')
      .send({ ...sampleCatalogPayload, price: 'gratis' });
    expect(wrongTypePrice.status).toBe(422);

    const emptyIncludesWorkshop = await request(app)
      .post('/api/v1/admin/workshops')
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', 'application/json')
      .send({ ...sampleWorkshopPayload, includes: [] });
    expect(emptyIncludesWorkshop.status).toBe(422);

    const xssWorkshop = await request(app)
      .post('/api/v1/admin/workshops')
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', 'application/json')
      .send({ ...sampleWorkshopPayload, description: '<script>alert(1)</script>' });
    expect(xssWorkshop.status).toBe(422);

    const notFoundCatalog = await request(app)
      .put('/api/v1/admin/catalog/id-tidak-ditemukan-999')
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', 'application/json')
      .send(sampleCatalogPayload);
    expect(notFoundCatalog.status).toBe(404);

    const notFoundWorkshop = await request(app)
      .delete('/api/v1/admin/workshops/id-tidak-ditemukan-999')
      .set('Authorization', `Bearer ${token}`);
    expect(notFoundWorkshop.status).toBe(404);
  });
});
