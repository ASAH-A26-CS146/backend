import express, { Request, Response } from 'express';

const PORT = Number(process.env.PORT || 8000);
const CATALOG_API_URL = process.env.CATALOG_API_URL || 'http://localhost:3000/api/v1/catalog';
const SIMULATE_TIMEOUT_MS = Number(process.env.SIMULATE_TIMEOUT_MS || 35000);

interface CatalogItem {
  id: string;
  name: string;
  price: number;
  discountPrice?: number | null;
  category?: string;
  occasion?: string[];
  tags?: string[];
}

interface ChatRequestBody {
  messages?: Array<{ role: string; content: string }>;
  prompt?: string;
}

async function fetchActiveCatalog(): Promise<CatalogItem[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1500);
  try {
    const res = await fetch(CATALOG_API_URL, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) return [];
    const body = (await res.json()) as { data?: unknown };
    return Array.isArray(body?.data) ? (body.data as CatalogItem[]) : [];
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

function pickRecommendedIds(catalog: CatalogItem[], keywords: string[], maxPrice?: number): string[] {
  if (catalog.length === 0) return [];

  let filtered = catalog;
  if (maxPrice !== undefined) {
    const byBudget = filtered.filter((item) => {
      const effectivePrice = item.discountPrice ?? item.price;
      return effectivePrice <= maxPrice;
    });
    if (byBudget.length > 0) filtered = byBudget;
  }

  if (keywords.length > 0) {
    const byKeyword = filtered.filter((item) => {
      const haystack = [
        item.name,
        item.category ?? '',
        ...(item.occasion ?? []),
        ...(item.tags ?? []),
      ]
        .join(' ')
        .toLowerCase();
      return keywords.some((kw) => haystack.includes(kw));
    });
    if (byKeyword.length > 0) {
      return byKeyword.slice(0, 3).map((item) => item.id);
    }
  }

  return filtered.slice(0, 3).map((item) => item.id);
}

function extractBudgetFromPrompt(promptLower: string): number | undefined {
  const matchRibu = promptLower.match(/(\d+)\s*(ribu|rb|k)\b/);
  if (matchRibu) {
    return Number(matchRibu[1]) * 1000;
  }
  const matchRupiah = promptLower.match(/rp\.?\s*(\d{2,3})[.,]?(\d{3})/);
  if (matchRupiah) {
    return Number(`${matchRupiah[1]}${matchRupiah[2]}`);
  }
  return undefined;
}

function buildContextualReply(prompt: string, catalog: CatalogItem[]) {
  const lower = prompt.toLowerCase();
  const budget = extractBudgetFromPrompt(lower);

  if (/(wisuda|graduation|lulus|sidang)/.test(lower)) {
    const ids = pickRecommendedIds(catalog, ['wisuda', 'pastel', 'graduation', 'cerah'], budget);
    return {
      replyText:
        'Selamat atas momen wisudanya! Untuk acara kelulusan, kami merekomendasikan buket bernuansa pastel atau cerah yang elegan, ringan digenggam saat sesi foto, dan tahan lama sepanjang acara.',
      suggestedFollowUps: [
        'Bisa ditambahkan kartu ucapan wisuda?',
        'Pilihan warna kertas wrapping pastel apa saja?',
        'Berapa lama proses perangkaiannya?',
      ],
      recommendedProductIds: ids,
    };
  }

  if (/(romantis|anniversary|valentine|pacar|pasangan|mawar|rose|cinta)/.test(lower)) {
    const ids = pickRecommendedIds(catalog, ['romantis', 'mawar', 'anniversary', 'valentine'], budget);
    return {
      replyText:
        'Untuk momen romantis seperti anniversary atau kejutan spesial, rangkaian mawar merah segar berpadu baby’s breath dengan wrapping matte gelap atau soft pink selalu menjadi favorit pelanggan Bloomcraft.',
      suggestedFollowUps: [
        'Bisa pilih jumlah tangkai mawar custom?',
        'Apakah tersedia pengiriman same-day di Depok?',
        'Lihat pilihan buket di bawah Rp250.000',
      ],
      recommendedProductIds: ids,
    };
  }

  if (/(ulang tahun|birthday|ultah|hbd)/.test(lower)) {
    const ids = pickRecommendedIds(catalog, ['ulang tahun', 'pastel', 'romantis', 'cerah'], budget);
    return {
      replyText:
        'Untuk hadiah ulang tahun, buket bunga segar dengan perpaduan warna hangat dan ceria sangat cocok untuk membuat hari spesialnya makin berkesan. Anda juga bisa menyertakan pesan ucapan personal secara gratis.',
      suggestedFollowUps: [
        'Rekomendasi buket ulang tahun di bawah Rp200.000',
        'Bisa rangkai buket sendiri di kanvas?',
        'Jam operasional studio Bloomcraft kapan saja?',
      ],
      recommendedProductIds: ids,
    };
  }

  if (/(custom|kanvas|canvas|rangkai sendiri|desain sendiri)/.test(lower)) {
    return {
      replyText:
        'Tentu bisa! Anda dapat langsung mencoba fitur Kanvas Bloomcraft untuk memilih jenis bunga, mengatur komposisi, memilih warna kertas wrapping, dan melihat estimasi harga otomatis sebelum memesan via WhatsApp.',
      suggestedFollowUps: [
        'Bunga apa saja yang tersedia di kanvas?',
        'Berapa biaya jasa rangkai buket custom?',
        'Lihat buket siap pesan di katalog',
      ],
      recommendedProductIds: pickRecommendedIds(catalog, [], budget),
    };
  }

  if (/(workshop|kelas|belajar|kursus)/.test(lower)) {
    return {
      replyText:
        'Bloomcraft rutin mengadakan kelas Workshop Merangkai Bunga di Studio Margonda, Depok! Semua perlengkapan mulai dari bunga segar, kertas wrapping, hingga alat rangkai sudah disediakan dan buket hasil karya bisa langsung dibawa pulang.',
      suggestedFollowUps: [
        'Kapan jadwal workshop terdekat?',
        'Apakah pemula bisa ikut workshop?',
        'Lihat koleksi buket siap pesan',
      ],
      recommendedProductIds: [],
    };
  }

  if (budget !== undefined || /(budget|murah|harga|hemat|terjangkau)/.test(lower)) {
    const ids = pickRecommendedIds(catalog, [], budget);
    const budgetText = budget ? ` di bawah Rp${budget.toLocaleString('id-ID')}` : '';
    return {
      replyText: `Kami memiliki beberapa pilihan buket bunga segar berkualitas${budgetText} yang tetap tampil mewah dan rapi. Silakan cek rekomendasi produk di bawah ini atau sesuaikan sendiri di fitur Kanvas Custom.`,
      suggestedFollowUps: [
        'Rekomendasi buket untuk wisuda?',
        'Pilihan buket romantis untuk anniversary',
        'Bagaimana cara pesan lewat WhatsApp?',
      ],
      recommendedProductIds: ids,
    };
  }

  return {
    replyText:
      'Halo! Saya asisten Bloomcraft AI. Ceritakan momen spesial yang sedang Anda rencanakan (seperti wisuda, ulang tahun, anniversary, atau budget tertentu) supaya saya bisa merekomendasikan buket yang paling pas untuk Anda.',
    suggestedFollowUps: [
      'Rekomendasi buket untuk wisuda?',
      'Pilihan buket romantis untuk anniversary',
      'Buket dengan budget di bawah Rp200.000',
    ],
    recommendedProductIds: pickRecommendedIds(catalog, [], budget),
  };
}

export function createMockAiApp() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/health', (_req: Request, res: Response) => {
    res.status(200).json({
      status: 'ok',
      service: 'bloomcraft-mock-ai',
      timestamp: new Date().toISOString(),
    });
  });

  app.post('/api/v1/chat', async (req: Request, res: Response) => {
    const body = (req.body || {}) as ChatRequestBody;
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';

    if (!prompt) {
      res.status(422).json({
        success: false,
        message: 'prompt wajib diisi.',
      });
      return;
    }

    // Mekanisme simulasi pengujian gateway backend utama
    if (prompt.includes('__SIMULATE_ERROR__')) {
      res.status(500).json({
        success: false,
        message: 'Simulated upstream AI internal error',
      });
      return;
    }

    if (prompt.includes('__SIMULATE_TIMEOUT__')) {
      await new Promise((resolve) => setTimeout(resolve, SIMULATE_TIMEOUT_MS));
      if (res.writableEnded) return;
      res.status(200).json({
        replyText: 'Delayed response after timeout simulation',
        suggestedFollowUps: [],
        recommendedProductIds: [],
      });
      return;
    }

    const catalog = await fetchActiveCatalog();
    const reply = buildContextualReply(prompt, catalog);
    res.status(200).json(reply);
  });

  return app;
}

if (require.main === module) {
  const app = createMockAiApp();
  app.listen(PORT, () => {
    console.log(`[bloomcraft-mock-ai] Mock AI Service berjalan pada port ${PORT}`);
  });
}
