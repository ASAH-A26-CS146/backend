# Customer API Contract - Bloomcraft AI

Kontrak endpoint REST API publik yang digunakan aplikasi pelanggan (`client-web`) untuk memuat aset kanvas, katalog, workshop, pengaturan toko, dan layanan rekomendasi AI.

- **Base URL Production:** `https://apibloom.perdfolio.space/api/v1`
- **Base URL Local:** `http://localhost:3000/api/v1`

## Format Response

Semua endpoint mengembalikan envelope JSON standar:

```json
{
  "success": true,
  "message": "Pesan status",
  "data": {}
}
```

Jika terjadi error:

```json
{
  "success": false,
  "message": "Pesan error"
}
```

---

## 1. Health Check (`GET /health`)

Memeriksa status server Express dan koneksi PostgreSQL.

Response `200 OK`:

```json
{
  "success": true,
  "message": "Server dan koneksi database berjalan normal",
  "data": {
    "status": "ok",
    "database": "connected",
    "timestamp": "2026-12-14T10:00:00.000Z"
  }
}
```

---

## 2. Aset Kanvas Publik (`/assets/*`)

Semua endpoint di bawah ini hanya mengembalikan item dengan `isActive: true`.

### `GET /assets/flowers`, `GET /assets/fillers`, `GET /assets/others`

Response `200 OK`:

```json
{
  "success": true,
  "message": "Daftar aset bunga berhasil dimuat",
  "data": [
    {
      "id": "flw-001",
      "name": "Mawar Merah",
      "imageUrl": "https://cdn.bloomcraft.id/flowers/mawar-merah.png",
      "thumbnailUrl": null,
      "unitPrice": 15000,
      "defaultHeightPx": 150,
      "isActive": true
    }
  ]
}
```

### `GET /assets/wrappings`

Mengembalikan daftar wrapping dengan gambar dua lapis (`frontImageUrl` dan `backImageUrl`) serta opasitas lapisan depan (`frontLayerOpacity`, rentang `0` sampai `1`).

```json
{
  "success": true,
  "message": "Daftar aset wrapping berhasil dimuat",
  "data": [
    {
      "id": "wrp-001",
      "name": "Soft Pink",
      "frontImageUrl": "https://cdn.bloomcraft.id/wrappings/soft-pink-front.png",
      "backImageUrl": "https://cdn.bloomcraft.id/wrappings/soft-pink-back.png",
      "thumbnailUrl": "https://cdn.bloomcraft.id/wrappings/soft-pink-thumb.png",
      "frontLayerOpacity": 0.9,
      "basePrice": 25000,
      "isActive": true
    }
  ]
}
```

---

## 3. Katalog Produk (`GET /catalog`)

Mengembalikan daftar produk buket siap pesan (`isActive: true`), termasuk opsional `builderPreset` untuk membuka produk langsung di kanvas 2D.

```json
{
  "success": true,
  "message": "Daftar produk katalog berhasil dimuat",
  "data": [
    {
      "id": "cat-001",
      "name": "Blush Peony Graduation",
      "slug": "blush-peony-graduation",
      "imageUrl": "https://cdn.bloomcraft.id/catalog/blush-peony.webp",
      "shortDescription": "Buket kawat bulu bernuansa blush untuk wisuda.",
      "description": "Rangkaian bunga peony kawat bulu dengan wrapping cream.",
      "price": 150000,
      "discountPrice": 135000,
      "currency": "IDR",
      "category": "Wisuda",
      "occasion": ["wisuda"],
      "tags": ["pastel", "pink"],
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
  ]
}
```

---

## 4. Jadwal Workshop (`GET /workshops`)

Mengembalikan daftar kelas workshop aktif (`isActive: true`).

```json
{
  "success": true,
  "message": "Daftar jadwal workshop berhasil dimuat",
  "data": [
    {
      "id": "ws-001",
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
  ]
}
```

---

## 5. Pengaturan Toko (`GET /settings`)

Mengembalikan profil toko (termasuk nomor WhatsApp pemesanan), aturan kalkulasi harga kanvas, dan pesan sambutan ChatBot AI.

```json
{
  "success": true,
  "message": "Pengaturan toko berhasil dimuat",
  "data": {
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
}
```

---

## 6. AI Assistant Gateway (`/ai/*`)

Backend bertindak sebagai proxy ke `ai-service` (FastAPI) dan memperkaya `recommendedProductIds` dengan data katalog aktif dari PostgreSQL.

### `POST /ai/chat`

Mengirim pesan teks bebas pelanggan (maksimal 300 karakter).

Request:

```json
{
  "message": "Cari buket wisuda warna pink budget 150rb",
  "slots": {
    "acara": null,
    "anggaran": null,
    "warna": null
  },
  "sessionId": "550e8400-e29b-41d4-a716-446655440000",
  "turnCount": 1
}
```

Response `200 OK`:

```json
{
  "success": true,
  "message": "Respons AI berhasil dibuat",
  "data": {
    "replyText": "Berikut rekomendasi buket wisuda nuansa pink di kisaran Rp150.000.",
    "suggestedFollowUps": ["Lihat detail produk", "Coba rangkai di kanvas 2D"],
    "recommendedProductIds": ["cat-001"],
    "recommendedProducts": [],
    "nextAction": "tampilkan_rekomendasi",
    "slots": {
      "acara": "wisuda",
      "anggaran": 150000,
      "warna": "pink"
    },
    "cta": {}
  }
}
```

### `POST /ai/selection`

Mengirim pilihan cepat (quick-pick) untuk mengisi slot `acara`, `anggaran`, atau `warna` tanpa memanggil LLM.

Request:

```json
{
  "field": "acara",
  "value": "wisuda",
  "slots": {
    "acara": null,
    "anggaran": null,
    "warna": null
  },
  "sessionId": "550e8400-e29b-41d4-a716-446655440000"
}
```

### `GET /ai/health`

Memeriksa status layanan `ai-service` (`200 OK` jika normal, `503 Service Unavailable` jika tidak tersedia).

### Penanganan Error AI

- `422`: pesan kosong, melebihi 300 karakter, atau `field` tidak valid.
- `429`: rate limit terlampaui (disertai header `Retry-After`).
- `503`: `ai-service` mati atau timeout; backend mengembalikan fallback CTA WhatsApp di `data.cta.whatsapp`.
