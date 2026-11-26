# Bloomcraft AI Backend

![Node.js](https://img.shields.io/badge/Node.js-20_LTS-339933?style=flat-square&logo=node.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Express](https://img.shields.io/badge/Express.js-4.x-000000?style=flat-square&logo=express&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-ORM-2D3748?style=flat-square&logo=prisma&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?style=flat-square&logo=postgresql&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?style=flat-square&logo=docker&logoColor=white)

REST API untuk platform **Bloomcraft AI**. Repository ini menangani manajemen katalog produk, aset kanvas buket bunga, jadwal workshop, autentikasi dashboard admin, serta koneksi ke layanan rekomendasi AI.

Untuk mempermudah pengembangan sebelum layanan AI utama siap digunakan, repository ini menyertakan layanan tiruan mandiri (`mock-ai-service`) yang terhubung melalui konfigurasi environment.

---

## Daftar Isi

- [Arsitektur Sistem](#arsitektur-sistem)
- [Prasyarat](#prasyarat)
- [Instalasi Lokal](#instalasi-lokal)
- [Pengujian](#pengujian)
- [Deployment Production](#deployment-production)

---

## Arsitektur Sistem

Aplikasi dibangun dengan pendekatan *Modular Monolith* menggunakan Express dan Prisma ORM, serta berjalan di balik Nginx sebagai *reverse proxy*.

```text
┌─────────────────────────┐
│ Customer Web / Admin UI │
└───────────┬─────────────┘
            │ HTTPS (JSON / Multipart)
            ▼
┌─────────────────────────┐
│  Nginx Reverse Proxy    │
└───────────┬─────────────┘
            │ http://backend:3000/api/v1/*
            ▼
┌─────────────────────────┐
│ Express TypeScript API  │
└──┬──────────┬─────────┬─┘
   │          │         │
   ▼          ▼         ▼
PostgreSQL  AWS S3 /   AI Service
   16      Local Disk  (Mock / Prod)
```

---

## Prasyarat

Pastikan perangkat Anda sudah terpasang:

- **Node.js** versi 20 LTS atau lebih baru
- **Docker** dan **Docker Compose**
- **Git**

---

## Instalasi Lokal

### 1. Konfigurasi Environment

Salin template konfigurasi ke file `.env`. Pengaturan untuk pengembangan lokal sudah aktif secara bawaan pada bagian atas file tersebut.

```bash
cp .env.example .env
```

### 2. Menyalakan Database

Jalankan container PostgreSQL 16 melalui Docker Compose:

```bash
docker compose -f docker-compose.yml -f docker-compose.local.yml up -d postgres
```

### 3. Instalasi Paket & Migrasi Database

Pasang dependensi untuk backend utama dan mock service, lalu jalankan migrasi serta pengisian data awal:

```bash
npm install
npm --prefix mock-ai-service install
npx prisma migrate dev
npx prisma db seed
```

Akun bawaan untuk masuk ke **Admin Dashboard** lokal:
- **Email** `owner@bloomcraft.id`
- **Password** `AdminBloomcraft2026!`

### 4. Menjalankan Server

Buka dua jendela terminal terpisah untuk menjalankan layanan AI tiruan dan server API utama secara bersamaan:

```bash
# Terminal 1 (Mock AI Service - Port 8000)
npm run mock-ai:dev

# Terminal 2 (Backend API - Port 3000)
npm run dev
```

Periksa status kedua layanan menggunakan perintah berikut:

```bash
curl http://localhost:3000/api/v1/health
curl http://localhost:8000/health
```

---

## Pengujian

Repository ini mendukung pengujian integrasi otomatis menggunakan Vitest dan pengujian *end-to-end* berbasis Postman.

**Menjalankan Unit & Integration Test**
```bash
npm run build
npm test
```

**Menjalankan Postman E2E Test (Newman CLI)**
Pastikan database, Mock AI Service, dan Backend API sedang berjalan di lokal sebelum mengeksekusi perintah ini:
```bash
npm run test:postman
```

*(Opsional)* Anda juga dapat mengimpor file `postman/Bloomcraft_AI_Backend.postman_collection.json` beserta environment lokalnya ke aplikasi Postman Desktop dan menjalankannya melalui fitur **Run Collection**.

---

## Deployment Production

Panduan ini ditujukan untuk deployment pada server Linux (seperti AWS EC2) menggunakan Docker Compose dan penyimpanan objek AWS S3.

### 1. Persiapan Penyimpanan (AWS S3 & IAM)

1. Buat dua bucket di AWS S3 untuk memisahkan aset publik dan cadangan database:
   - Bucket aset publik (contoh `bloomcraft-assets-prod`)
   - Bucket backup privat (contoh `bloomcraft-backups-prod`)
2. Pasang **CORS Policy** pada bucket aset publik agar gambar dapat dimuat dan diekspor oleh kanvas web tanpa masalah lintas domain:
   ```json
   [
     {
       "AllowedHeaders": ["*"],
       "AllowedMethods": ["GET", "HEAD"],
       "AllowedOrigins": ["*"],
       "ExposeHeaders": ["ETag"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```
3. Buat **IAM Role** dengan izin baca dan tulis (`s3:PutObject`, `s3:GetObject`, `s3:DeleteObject`) ke kedua bucket tersebut, lalu tempelkan ke instance server. Hindari menyimpan kredensial statis AWS di dalam file `.env`.

### 2. Penyesuaian File `.env` Server

Salin `.env.example` menjadi `.env` di server, matikan blok konfigurasi lokal dengan tanda komentar (`#`), dan aktifkan bagian konfigurasi production. Isi variabel penting seperti `POSTGRES_PASSWORD`, `JWT_SECRET` (minimal 64 karakter), dan nama bucket S3.

Untuk integrasi AI, arahkan `AI_SERVICE_URL` ke layanan internal `http://mock-ai:8000/api/v1/chat` selama masa transisi. Jika layanan AI utama sudah tersedia, perbarui URL tersebut dan jalankan ulang container.

### 3. Menjalankan Aplikasi

Bangun image dan jalankan seluruh layanan di latar belakang:

```bash
docker compose up -d --build
```

Migrasi database akan berjalan otomatis saat container dimulai. Untuk mengisi akun admin awal di server production, jalankan perintah berikut satu kali:

```bash
docker compose exec backend npx --yes tsx prisma/seed.ts
```

### 4. Konfigurasi Domain, SSL & Backup Harian

1. Arahkan **DNS A Record** subdomain API Anda ke alamat IP publik server.
2. Aktifkan sertifikat SSL/HTTPS melalui Certbot dan muat ulang stack dengan file override SSL:
   ```bash
   docker compose -f docker-compose.yml -f docker-compose.ssl.yml up -d
   ```
3. Jadwalkan pencadangan database harian ke S3 menggunakan `crontab -e` pada server agar berjalan setiap pukul 03.00 pagi:
   ```bash
   chmod +x scripts/backup-db.sh
   0 3 * * * /path/to/bloomcraft-backend/scripts/backup-db.sh >> /var/log/bloomcraft-backup.log 2>&1
   ```