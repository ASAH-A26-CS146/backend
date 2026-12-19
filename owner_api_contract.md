# Owner & Admin API Contract - Bloomcraft AI

Kontrak endpoint REST API untuk panel admin (`admin-dashboard`) terhadap server backend (`backend`).

- **Base URL Production:** `https://apibloom.perdfolio.space/api/v1`
- **Base URL Local:** `http://localhost:3000/api/v1`

## Format Response

Semua endpoint mengembalikan format JSON seragam:

```json
{
  "success": true,
  "message": "Pesan status",
  "data": {}
}
```

Jika terjadi error (`4xx` / `5xx`):

```json
{
  "success": false,
  "message": "Pesan error"
}
```

## Autentikasi

Semua endpoint di bawah `/admin/*` (kecuali `/admin/auth/login`) memerlukan header:

```http
Authorization: Bearer <jwt_token>
Accept: application/json
Content-Type: application/json
```

Untuk upload file (`POST /admin/media/upload`), gunakan `Content-Type: multipart/form-data`.

---

## 1. Auth (`/admin/auth`)

### `POST /admin/auth/login`

Request:

```json
{
  "email": "owner@bloomcraft.id",
  "password": "********"
}
```

Response `200 OK`:

```json
{
  "success": true,
  "message": "Berhasil masuk ke dashboard admin",
  "data": {
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "expiresAt": "2026-12-15T10:00:00.000Z",
    "admin": {
      "id": "adm-001",
      "name": "Owner Bloomcraft",
      "email": "owner@bloomcraft.id",
      "role": "owner"
    }
  }
}
```

### `GET /admin/auth/me`

Memverifikasi token aktif dan mengembalikan `{ "admin": { id, name, email, role } }`.

### `POST /admin/auth/logout`

Mencabut token aktif (disimpan ke tabel `revoked_tokens`) dan mengembalikan `data: null`.

---

## 2. Media Upload (`/admin/media/upload`)

Mengunggah gambar ke storage (AWS S3 di production, `./uploads` di local). Ukuran maksimal `5 MB`.

- **Method & Path:** `POST /admin/media/upload`
- **Form Data:**
  - `file`: file gambar (`PNG` / `WEBP` untuk aset kanvas; `PNG` / `WEBP` / `JPG` untuk katalog & workshop)
  - `folder`: `flowers` | `fillers` | `others` | `wrappings` | `catalog` | `workshops`

Response `201 Created`:

```json
{
  "success": true,
  "message": "Gambar berhasil diunggah",
  "data": {
    "url": "https://cdn.bloomcraft.id/flowers/mawar-merah.png",
    "width": 800,
    "height": 800,
    "mimeType": "image/png",
    "sizeBytes": 245120
  }
}
```

Status error umum: `413` (ukuran > 5 MB), `415` (format tidak didukung / MIME spoofing), `422` (folder tidak valid).

---

## 3. Aset Kanvas (`/admin/assets/*`)

Resource yang tersedia:
- Flowers: `/admin/assets/flowers` (default tinggi `150` px)
- Fillers: `/admin/assets/fillers` (default tinggi `140` px)
- Others: `/admin/assets/others` (default tinggi `120` px)
- Wrappings: `/admin/assets/wrappings`

### Pola Endpoint (berlaku untuk keempat resource)

| Method | Path | Keterangan |
| :--- | :--- | :--- |
| `GET` | `/admin/assets/{type}` | Ambil semua item (aktif dan nonaktif) |
| `POST` | `/admin/assets/{type}` | Tambah item baru (`201`) |
| `PUT` | `/admin/assets/{type}/:id` | Perbarui item |
| `PATCH` | `/admin/assets/{type}/:id/status` | Ubah status aktif (`{ "isActive": boolean }`) |
| `DELETE` | `/admin/assets/{type}/:id` | Hapus item permanen |

### Payload `flowers` / `fillers` / `others`

```json
{
  "name": "Mawar Merah",
  "imageUrl": "https://cdn.bloomcraft.id/flowers/mawar-merah.png",
  "thumbnailUrl": null,
  "unitPrice": 15000,
  "defaultHeightPx": 150,
  "isActive": true
}
```

### Payload `wrappings`

Dimensi piksel `frontImageUrl` dan `backImageUrl` harus identik (divalidasi server, error `422` jika berbeda).

```json
{
  "name": "Soft Pink",
  "frontImageUrl": "https://cdn.bloomcraft.id/wrappings/soft-pink-front.png",
  "backImageUrl": "https://cdn.bloomcraft.id/wrappings/soft-pink-back.png",
  "thumbnailUrl": "https://cdn.bloomcraft.id/wrappings/soft-pink-thumb.png",
  "frontLayerOpacity": 0.9,
  "basePrice": 25000,
  "isActive": true
}
```

---

## 4. Katalog Produk (`/admin/catalog`)

| Method | Path | Keterangan |
| :--- | :--- | :--- |
| `GET` | `/admin/catalog` | Ambil seluruh produk katalog |
| `POST` | `/admin/catalog` | Tambah produk baru (`201`), slug dibuat unik otomatis jika kosong |
| `PUT` | `/admin/catalog/:id` | Perbarui produk |
| `PATCH` | `/admin/catalog/:id/status` | Toggle `isActive` |
| `DELETE` | `/admin/catalog/:id` | Hapus produk |

Payload request:

```json
{
  "name": "Blush Peony Graduation",
  "slug": "blush-peony-graduation",
  "imageUrl": "https://cdn.bloomcraft.id/catalog/blush-peony.webp",
  "shortDescription": "Buket kawat bulu bernuansa blush untuk wisuda.",
  "description": "Rangkaian bunga peony kawat bulu dengan wrapping cream.",
  "price": 150000,
  "discountPrice": 135000,
  "currency": "IDR",
  "category": "Wisuda",
  "occasion": ["wisuda", "ulang tahun"],
  "tags": ["pastel", "pink", "kawat bulu"],
  "flowersIncluded": [
    { "name": "Peony Pink", "qty": 3 }
  ],
  "wrappingColor": "Cream Blush",
  "size": "Medium",
  "builderPreset": {
    "wrappingId": "wrp-001",
    "items": [
      { "type": "flower", "assetId": "flw-001", "x": 260, "y": 240, "scale": 1, "rotation": 0 }
    ]
  },
  "isActive": true
}
```

---

## 5. Workshop (`/admin/workshops`)

| Method | Path | Keterangan |
| :--- | :--- | :--- |
| `GET` | `/admin/workshops` | Ambil seluruh jadwal workshop |
| `POST` | `/admin/workshops` | Tambah jadwal workshop (`201`) |
| `PUT` | `/admin/workshops/:id` | Perbarui jadwal workshop |
| `PATCH` | `/admin/workshops/:id/status` | Toggle `isActive` |
| `DELETE` | `/admin/workshops/:id` | Hapus jadwal workshop |

Payload request:

```json
{
  "title": "Kelas Melilit Buket Kawat Bulu",
  "bannerImageUrl": "https://cdn.bloomcraft.id/workshops/kelas-kawat.jpg",
  "description": "Belajar teknik dasar membuat kelopak dan merangkai buket.",
  "dateLabel": "Sabtu, 20 Desember 2026",
  "timeLabel": "13.00 - 16.00 WIB",
  "location": "Studio Kembang Berseri, Depok",
  "price": 185000,
  "includes": ["Alat & kawat bulu", "Kertas wrapping", "Snack & minuman"],
  "isActive": true
}
```

---

## 6. Pengaturan Toko & AI Health (`/admin/settings`, `/ai/health`)

### `GET /admin/settings` & `PUT /admin/settings`

Mengambil atau memperbarui profil toko, aturan harga kanvas, dan teks sambutan ChatBot AI:

```json
{
  "storeProfile": {
    "brandName": "Kembang Berseri",
    "whatsappNumber": "6281234567890",
    "studioAddress": "Depok, Jawa Barat",
    "operationalHours": "09.00 - 18.00 WIB"
  },
  "pricingRules": {
    "baseArrangementFee": 25000,
    "smallScaleMax": 0.9,
    "mediumScaleMax": 1.18,
    "smallWrappingMultiplier": 0.75,
    "mediumWrappingMultiplier": 1.0,
    "largeWrappingMultiplier": 1.35,
    "priceRangeTolerancePercent": 5
  },
  "aiAssistantConfig": {
    "welcomeMessage": "Halo! Ceritakan acara, budget, atau warna buket yang kamu cari.",
    "defaultSuggestedFollowUps": [
      "Rekomendasi buket untuk wisuda",
      "Buket pastel budget 150rb"
    ]
  }
}
```

### `GET /ai/health`

Memeriksa konektivitas backend ke layanan `ai-service` (`200 OK` jika sehat, `503 Service Unavailable` jika tidak terjangkau).

### `GET /admin/ai/history`

Mengambil riwayat percakapan dan hasil rekomendasi AI yang tersimpan di tabel `ai_chat_histories` (urut terbaru). Query opsional: `limit` (1-200, default `50`) dan `sessionId`.

---

## Ringkasan Kode Status HTTP

| Status | Arti |
| :--- | :--- |
| `200` | Permintaan berhasil |
| `201` | Resource baru berhasil dibuat |
| `400` | Body JSON rusak / tidak valid |
| `401` | Token tidak ada, kedaluwarsa, atau sudah logout |
| `404` | Data atau endpoint tidak ditemukan |
| `409` | Konflik data unik (misal slug duplikat) |
| `413` | Ukuran file melebihi batas 5 MB |
| `415` | `Content-Type` atau format file tidak didukung |
| `422` | Gagal validasi skema Zod atau aturan bisnis |
| `429` | Melebihi batas rate limit |
| `503` | Database atau layanan AI sedang tidak tersedia |
