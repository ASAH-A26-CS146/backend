import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { Prisma, PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const adminName = process.env.ADMIN_SEED_NAME || process.env.SEED_ADMIN_NAME || 'Owner Bloomcraft';
  const adminEmail = (
    process.env.ADMIN_SEED_EMAIL ||
    process.env.SEED_ADMIN_EMAIL ||
    'owner@bloomcraft.id'
  ).toLowerCase();
  const adminPassword =
    process.env.ADMIN_SEED_PASSWORD || process.env.SEED_ADMIN_PASSWORD || 'AdminBloomcraft2026!';

  const passwordHash = await bcrypt.hash(adminPassword, 10);

  await prisma.admin.upsert({
    where: { email: adminEmail },
    update: {
      name: adminName,
      passwordHash,
      role: 'owner',
    },
    create: {
      id: 'adm-001',
      name: adminName,
      email: adminEmail,
      passwordHash,
      role: 'owner',
    },
  });

  await prisma.storeSetting.upsert({
    where: { id: 'default' },
    update: {},
    create: {
      id: 'default',
      storeProfile: {
        brandName: 'Bloomcraft AI',
        whatsappNumber: '6281234567890',
        studioAddress: 'Studio Bloomcraft, Jl. Margonda Raya No. 88, Depok',
        operationalHours: 'Senin - Minggu, 09.00 - 20.00 WIB',
      },
      pricingRules: {
        baseArrangementFee: 20000,
        smallScaleMax: 0.9,
        mediumScaleMax: 1.15,
        smallWrappingMultiplier: 0.85,
        mediumWrappingMultiplier: 1.0,
        largeWrappingMultiplier: 1.25,
        priceRangeTolerancePercent: 10,
      },
      aiAssistantConfig: {
        welcomeMessage:
          'Halo! Ada momen spesial apa yang ingin dirayakan hari ini? Saya siap membantu memilihkan buket bunga yang pas.',
        defaultSuggestedFollowUps: [
          'Rekomendasi buket untuk wisuda?',
          'Pilihan buket romantis untuk anniversary',
          'Buket dengan budget di bawah Rp200.000',
        ],
      },
    },
  });

  const flowers = [
    {
      id: 'flw-001',
      name: 'Mawar Merah',
      imageUrl: 'https://cdn.bloomcraft.id/assets/flowers/mawar-merah.png',
      thumbnailUrl: 'https://cdn.bloomcraft.id/assets/flowers/thumbs/mawar-merah.png',
      unitPrice: 15000,
      defaultHeightPx: 150,
      isActive: true,
    },
    {
      id: 'flw-002',
      name: "Baby's Breath",
      imageUrl: 'https://cdn.bloomcraft.id/assets/flowers/babys-breath.png',
      thumbnailUrl: null,
      unitPrice: 12000,
      defaultHeightPx: 160,
      isActive: true,
    },
  ];

  for (const flower of flowers) {
    await prisma.flowerAsset.upsert({
      where: { id: flower.id },
      update: {},
      create: flower,
    });
  }

  const fillers = [
    {
      id: 'flr-001',
      name: 'Daun Eucalyptus',
      imageUrl: 'https://cdn.bloomcraft.id/assets/fillers/daun-eucalyptus.png',
      thumbnailUrl: null,
      unitPrice: 10000,
      defaultHeightPx: 140,
      isActive: true,
    },
    {
      id: 'flr-002',
      name: 'Caspea Ungu',
      imageUrl: 'https://cdn.bloomcraft.id/assets/fillers/caspea-ungu.png',
      thumbnailUrl: null,
      unitPrice: 11000,
      defaultHeightPx: 140,
      isActive: true,
    },
  ];

  for (const filler of fillers) {
    await prisma.fillerAsset.upsert({
      where: { id: filler.id },
      update: {},
      create: filler,
    });
  }

  const others = [
    {
      id: 'oth-001',
      name: 'Pita Satin Cream',
      imageUrl: 'https://cdn.bloomcraft.id/assets/others/pita-satin-cream.png',
      thumbnailUrl: null,
      unitPrice: 8000,
      defaultHeightPx: 120,
      isActive: true,
    },
    {
      id: 'oth-002',
      name: 'Kartu Ucapan Emas',
      imageUrl: 'https://cdn.bloomcraft.id/assets/others/kartu-ucapan-emas.png',
      thumbnailUrl: null,
      unitPrice: 5000,
      defaultHeightPx: 120,
      isActive: true,
    },
  ];

  for (const other of others) {
    await prisma.otherAsset.upsert({
      where: { id: other.id },
      update: {},
      create: other,
    });
  }

  const wrappings = [
    {
      id: 'wrp-pink',
      name: 'Soft Pink',
      frontImageUrl: 'https://cdn.bloomcraft.id/assets/wrappings/pink/depan.png',
      backImageUrl: 'https://cdn.bloomcraft.id/assets/wrappings/pink/belakang.png',
      frontLayerOpacity: 1.0,
      basePrice: 25000,
      isActive: true,
    },
    {
      id: 'wrp-black-gold',
      name: 'Black Matte Gold',
      frontImageUrl: 'https://cdn.bloomcraft.id/assets/wrappings/black-gold/depan.png',
      backImageUrl: 'https://cdn.bloomcraft.id/assets/wrappings/black-gold/belakang.png',
      frontLayerOpacity: 1.0,
      basePrice: 30000,
      isActive: true,
    },
  ];

  for (const wrapping of wrappings) {
    await prisma.wrappingAsset.upsert({
      where: { id: wrapping.id },
      update: {},
      create: wrapping,
    });
  }

  const catalogProducts = [
    {
      id: 'cat-001',
      imageUrl:
        'https://images.unsplash.com/photo-1597848212624-a19eb35e2651?auto=format&fit=crop&w=800&q=80',
      name: 'Sunny Cheer Graduation Bouquet',
      slug: 'sunny-cheer-graduation-bouquet',
      shortDescription:
        'Buket matahari dan daisy ceria dengan wrapping cerah, ramah di kantong mahasiswa.',
      description:
        'Rangkaian bunga matahari segar dipadukan dengan daisy putih ceria dan kertas wrapping kuning hangat, cocok untuk merayakan momen kelulusan.',
      price: 150000,
      discountPrice: null,
      currency: 'IDR',
      category: 'Wisuda',
      occasion: ['Wisuda', 'Selamat', 'Umum'],
      tags: ['Cerah', 'Kuning', 'Putih', 'Hemat', 'Customizable'],
      flowersIncluded: [
        { name: 'Bunga Matahari', quantity: 3 },
        { name: 'Daisy Putih', quantity: 5 },
      ],
      wrappingColor: 'Sunny Yellow',
      size: 'Small (tinggi ± 35 cm)',
      isActive: true,
    },
    {
      id: 'cat-002',
      imageUrl:
        'https://images.unsplash.com/photo-1526047932273-341f2a7631f9?auto=format&fit=crop&w=800&q=80',
      name: 'Sweet Pastel Graduation Bloom',
      slug: 'sweet-pastel-graduation-bloom',
      shortDescription:
        'Buket nuansa pastel lembut dengan bunga tahan lama untuk sesi foto wisuda.',
      description:
        'Kombinasi mawar pink pastel, krisan cream, dan baby breath lembut dalam balutan kertas wrapping pastel blush yang fotogenik.',
      price: 195000,
      discountPrice: null,
      currency: 'IDR',
      category: 'Wisuda',
      occasion: ['Wisuda', 'Ulang Tahun'],
      tags: ['Pastel', 'Pink', 'Cream', 'Netral', 'Best Seller', 'Customizable'],
      flowersIncluded: [
        { name: 'Mawar Pink Pastel', quantity: 6 },
        { name: "Baby's Breath", quantity: 3 },
      ],
      wrappingColor: 'Pastel Blush',
      size: 'Medium (tinggi ± 45 cm)',
      isActive: true,
    },
    {
      id: 'cat-003',
      imageUrl:
        'https://images.unsplash.com/photo-1487530811176-3780de880c2d?auto=format&fit=crop&w=800&q=80',
      name: 'Soft Lilac & Blush Bouquet',
      slug: 'soft-lilac-blush-bouquet',
      shortDescription: 'Perpaduan mawar pastel dan lilac elegan dengan pita satin lembut.',
      description:
        'Rangkaian mawar pink lembut dan bunga bernuansa lilac dengan balutan wrapping lilac mist serta pita satin premium.',
      price: 200000,
      discountPrice: null,
      currency: 'IDR',
      category: 'Wisuda',
      occasion: ['Wisuda', 'Anniversary', 'Ulang Tahun'],
      tags: ['Pastel', 'Ungu', 'Pink', 'Lilac', 'Customizable'],
      flowersIncluded: [
        { name: 'Mawar Pastel', quantity: 6 },
        { name: 'Statice Lilac', quantity: 4 },
      ],
      wrappingColor: 'Lilac Mist',
      size: 'Medium (tinggi ± 45 cm)',
      isActive: true,
    },
    {
      id: 'cat-004',
      imageUrl:
        'https://images.unsplash.com/photo-1519378058457-4c29a0a2efac?auto=format&fit=crop&w=800&q=80',
      name: 'Blush Rose Birthday Mini',
      slug: 'blush-rose-birthday-mini',
      shortDescription:
        'Buket mawar pink lembut dan baby breath ukuran manis untuk kejutan ulang tahun.',
      description:
        'Buket mungil penuh kesan dengan mawar pink muda segar dan baby breath putih, ideal untuk hadiah ulang tahun maupun kejutan manis.',
      price: 125000,
      discountPrice: null,
      currency: 'IDR',
      category: 'Ulang Tahun',
      occasion: ['Ulang Tahun', 'Selamat', 'Just Because', 'Umum'],
      tags: ['Pastel', 'Pink', 'Putih', 'Ready Stock', 'Hemat', 'Customizable'],
      flowersIncluded: [
        { name: 'Mawar Pink', quantity: 5 },
        { name: "Baby's Breath", quantity: 2 },
      ],
      wrappingColor: 'Soft Pink',
      size: 'Small (tinggi ± 35 cm)',
      isActive: true,
    },
    {
      id: 'cat-005',
      imageUrl:
        'https://images.unsplash.com/photo-1561181286-d3fee7d55364?auto=format&fit=crop&w=800&q=80',
      name: 'Crimson Velvet Anniversary',
      slug: 'crimson-velvet-anniversary',
      shortDescription:
        'Rangkaian mawar merah beludru premium dengan wrapping hitam elegan untuk momen romantis.',
      description:
        '12 tangkai mawar merah pilihan kualitas premium dibalut kertas wrapping midnight black matte dengan aksen pita satin elegan.',
      price: 320000,
      discountPrice: null,
      currency: 'IDR',
      category: 'Romantis',
      occasion: ['Anniversary', 'Valentine'],
      tags: ['Elegan', 'Merah', 'Best Seller', 'Customizable'],
      flowersIncluded: [
        { name: 'Mawar Merah Premium', quantity: 12 },
        { name: 'Daun Eucalyptus', quantity: 3 },
      ],
      wrappingColor: 'Midnight Black',
      size: 'Large (tinggi ± 55 cm)',
      isActive: true,
    },
    {
      id: 'cat-006',
      imageUrl:
        'https://images.unsplash.com/photo-1563241527-3004b7be0ffd?auto=format&fit=crop&w=800&q=80',
      name: 'Pure Ivory Grace Bouquet',
      slug: 'pure-ivory-grace-bouquet',
      shortDescription:
        'Buket lili dan mawar putih bersih berbalut kertas linen cream yang anggun.',
      description:
        'Perpaduan anggun antara lili putih harum dan mawar putih segar dalam balutan wrapping kraft cream bernuansa netral klasik.',
      price: 225000,
      discountPrice: null,
      currency: 'IDR',
      category: 'Elegan',
      occasion: ['Wisuda', 'Hari Ibu', 'Anniversary', 'Umum'],
      tags: ['Netral', 'Putih', 'Elegan', 'Ready Stock'],
      flowersIncluded: [
        { name: 'Lili Putih', quantity: 3 },
        { name: 'Mawar Putih', quantity: 6 },
      ],
      wrappingColor: 'Kraft Cream',
      size: 'Medium (tinggi ± 45 cm)',
      isActive: true,
    },
    {
      id: 'cat-007',
      imageUrl:
        'https://images.unsplash.com/photo-1551893665-f843f600794e?auto=format&fit=crop&w=800&q=80',
      name: 'Golden Sunflower Pop',
      slug: 'golden-sunflower-pop',
      shortDescription:
        'Buket bunga matahari segar dengan aksen pompom kuning yang penuh energi positif.',
      description:
        'Rangkaian 5 tangkai bunga matahari mekar sempurna dilengkapi krisan pompom kuning dan wrapping warm ochre yang cerah.',
      price: 175000,
      discountPrice: null,
      currency: 'IDR',
      category: 'Wisuda',
      occasion: ['Wisuda', 'Ulang Tahun', 'Selamat', 'Just Because'],
      tags: ['Cerah', 'Kuning', 'Best Seller', 'Customizable'],
      flowersIncluded: [
        { name: 'Bunga Matahari', quantity: 5 },
        { name: 'Krisan Pompom Kuning', quantity: 4 },
      ],
      wrappingColor: 'Warm Ochre',
      size: 'Medium (tinggi ± 45 cm)',
      isActive: true,
    },
    {
      id: 'cat-008',
      imageUrl:
        'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?auto=format&fit=crop&w=800&q=80',
      name: 'Ruby Heart Classic',
      slug: 'ruby-heart-classic',
      shortDescription:
        'Kombinasi mawar merah klasik dan carnation pink untuk ungkapan kasih sayang.',
      description:
        'Buket romantis berisi mawar merah segar dan carnation pink lembut berbalut wrapping burgundy yang hangat.',
      price: 250000,
      discountPrice: null,
      currency: 'IDR',
      category: 'Romantis',
      occasion: ['Valentine', 'Anniversary', 'Ulang Tahun'],
      tags: ['Merah', 'Elegan', 'Pink', 'Ready Stock', 'Customizable'],
      flowersIncluded: [
        { name: 'Mawar Merah', quantity: 8 },
        { name: 'Carnation Pink', quantity: 5 },
      ],
      wrappingColor: 'Burgundy Wrap',
      size: 'Medium (tinggi ± 45 cm)',
      isActive: true,
    },
    {
      id: 'cat-009',
      imageUrl:
        'https://images.unsplash.com/photo-1490750967868-88aa4486c946?auto=format&fit=crop&w=800&q=80',
      name: 'Cotton Candy Pipe Cleaner',
      slug: 'cotton-candy-pipe-cleaner',
      shortDescription:
        'Buket bunga kawat bulu handmade warna pastel ceria yang awet selamanya.',
      description:
        'Buket bunga handmade unik dari pipe cleaner warna pink dan kuning pastel, tahan selamanya dan cocok untuk kado hemat nan estetik.',
      price: 100000,
      discountPrice: null,
      currency: 'IDR',
      category: 'Handmade',
      occasion: ['Ulang Tahun', 'Wisuda', 'Just Because', 'Umum'],
      tags: ['Pastel', 'Pink', 'Kuning', 'Cerah', 'Handmade', 'Hemat', 'Customizable'],
      flowersIncluded: [
        { name: 'Bunga Kawat Bulu Pastel', quantity: 7 },
      ],
      wrappingColor: 'Cloud White',
      size: 'Small (tinggi ± 32 cm)',
      isActive: true,
    },
    {
      id: 'cat-010',
      imageUrl:
        'https://images.unsplash.com/photo-1508610048659-a06b669e3321?auto=format&fit=crop&w=800&q=80',
      name: 'Warm Beige & Dried Meadow',
      slug: 'warm-beige-dried-meadow',
      shortDescription:
        'Perpaduan bunga kering dan artificial bernuansa earth-tone netral yang estetik.',
      description:
        'Komposisi dried bunny tail, caspea, dan mawar krem dalam balutan linen beige yang tahan lama dan cocok untuk dekorasi maupun hadiah.',
      price: 185000,
      discountPrice: null,
      currency: 'IDR',
      category: 'Estetik',
      occasion: ['Selamat', 'Wisuda', 'Umum', 'Just Because'],
      tags: ['Netral', 'Putih', 'Elegan', 'Tahan Lama', 'Customizable'],
      flowersIncluded: [
        { name: 'Dried Bunny Tail', quantity: 10 },
        { name: 'Caspea Kering', quantity: 4 },
      ],
      wrappingColor: 'Linen Beige',
      size: 'Medium (tinggi ± 42 cm)',
      isActive: true,
    },
    {
      id: 'cat-011',
      imageUrl:
        'https://images.unsplash.com/photo-1548094990-c16ca90f1f0d?auto=format&fit=crop&w=800&q=80',
      name: 'Royal Scarlet Grandeur',
      slug: 'royal-scarlet-grandeur',
      shortDescription:
        'Buket mewah berisi 20 tangkai mawar merah ekuador dan eucalyptus berbalut satin.',
      description:
        'Rangkaian signature mewah 20 tangkai mawar merah ekuador ukuran besar dengan daun eucalyptus segar dan wrapping champagne gold.',
      price: 480000,
      discountPrice: null,
      currency: 'IDR',
      category: 'Premium',
      occasion: ['Anniversary', 'Valentine', 'Hari Ibu'],
      tags: ['Elegan', 'Merah', 'Putih', 'Premium', 'Best Seller'],
      flowersIncluded: [
        { name: 'Mawar Merah Ekuador', quantity: 20 },
        { name: 'Daun Eucalyptus', quantity: 5 },
      ],
      wrappingColor: 'Champagne Gold',
      size: 'Large (tinggi ± 60 cm)',
      isActive: true,
    },
    {
      id: 'cat-012',
      imageUrl:
        'https://images.unsplash.com/photo-1457089328109-e5d9bd499191?auto=format&fit=crop&w=800&q=80',
      name: "Mom's Tender Peony Blush",
      slug: 'moms-tender-peony-blush',
      shortDescription:
        'Rangkaian peony pink lembut dan lisianthus putih khusus untuk menghangatkan Hari Ibu.',
      description:
        'Buket lembut berisi peony pink premium dan lisianthus putih dalam balutan wrapping dusty rose untuk momen penuh kasih sayang.',
      price: 350000,
      discountPrice: null,
      currency: 'IDR',
      category: 'Hari Ibu',
      occasion: ['Hari Ibu', 'Ulang Tahun', 'Anniversary'],
      tags: ['Pastel', 'Pink', 'Elegan', 'Premium', 'Customizable'],
      flowersIncluded: [
        { name: 'Peony Pink', quantity: 6 },
        { name: 'Lisianthus Putih', quantity: 5 },
      ],
      wrappingColor: 'Dusty Rose',
      size: 'Large (tinggi ± 52 cm)',
      isActive: true,
    },
    {
      id: 'cat-013',
      imageUrl:
        'https://images.unsplash.com/photo-1501004318641-b39e6451bec6?auto=format&fit=crop&w=800&q=80',
      name: 'Sky Blue Academic Bloom',
      slug: 'sky-blue-academic-bloom',
      shortDescription:
        'Buket hydrangea biru muda dan mawar putih yang segar dan fotogenik di hari kelulusan.',
      description:
        'Perpaduan hydrangea biru langit dan mawar putih bersih berbalut wrapping misty blue, favorit untuk foto wisuda outdoor.',
      price: 165000,
      discountPrice: null,
      currency: 'IDR',
      category: 'Wisuda',
      occasion: ['Wisuda', 'Selamat'],
      tags: ['Cerah', 'Pastel', 'Putih', 'Biru', 'Wisuda', 'Ready Stock', 'Customizable'],
      flowersIncluded: [
        { name: 'Hydrangea Biru Muda', quantity: 2 },
        { name: 'Mawar Putih', quantity: 4 },
      ],
      wrappingColor: 'Misty Blue',
      size: 'Medium (tinggi ± 44 cm)',
      isActive: true,
    },
    {
      id: 'cat-014',
      imageUrl:
        'https://images.unsplash.com/photo-1468327768560-75b778cbb551?auto=format&fit=crop&w=800&q=80',
      name: 'Peach Sorbet Celebration',
      slug: 'peach-sorbet-celebration',
      shortDescription:
        'Buket gerbera peach, mawar kuning lembut, dan aster untuk perayaan penuh semangat.',
      description:
        'Rangkaian penuh warna cerah dari gerbera peach, mawar kuning pastel, dan bunga aster segar dalam balutan apricot silk.',
      price: 230000,
      discountPrice: null,
      currency: 'IDR',
      category: 'Ulang Tahun',
      occasion: ['Ulang Tahun', 'Selamat', 'Just Because', 'Umum'],
      tags: ['Cerah', 'Pastel', 'Kuning', 'Pink', 'Customizable'],
      flowersIncluded: [
        { name: 'Gerbera Peach', quantity: 5 },
        { name: 'Mawar Kuning Pastel', quantity: 5 },
        { name: 'Aster Putih', quantity: 4 },
      ],
      wrappingColor: 'Apricot Silk',
      size: 'Medium (tinggi ± 46 cm)',
      isActive: true,
    },
    {
      id: 'cat-015',
      imageUrl:
        'https://images.unsplash.com/photo-1525310072745-f49212b5ac6d?auto=format&fit=crop&w=800&q=80',
      name: 'Monochrome Pearl Elegance',
      slug: 'monochrome-pearl-elegance',
      shortDescription:
        'Buket anggrek putih dan mawar ivory dengan aksen mutiara serta wrapping monokrom modern.',
      description:
        'Rangkaian elegan anggrek bulan putih dan mawar ivory berhias pita mutiara dalam balutan wrapping pearl white modern.',
      price: 420000,
      discountPrice: null,
      currency: 'IDR',
      category: 'Premium',
      occasion: ['Anniversary', 'Wisuda', 'Hari Ibu', 'Selamat'],
      tags: ['Netral', 'Elegan', 'Putih', 'Premium'],
      flowersIncluded: [
        { name: 'Anggrek Putih', quantity: 5 },
        { name: 'Mawar Ivory', quantity: 10 },
      ],
      wrappingColor: 'Pearl White',
      size: 'Large (tinggi ± 55 cm)',
      isActive: true,
    },
  ];

  for (const product of catalogProducts) {
    await prisma.catalogProduct.upsert({
      where: { id: product.id },
      update: {},
      create: product,
    });
  }

  const workshops = [
    {
      id: 'ws-001',
      title: 'Basic Korean Hand-Tied Bouquet',
      bannerImageUrl:
        'https://images.unsplash.com/photo-1563241527-3004b7be0ffd?auto=format&fit=crop&w=900&q=80',
      description:
        'Belajar teknik dasar merangkai buket spiral dan teknik melipat kertas wrapping bertingkat ala florist Korea.',
      dateLabel: 'Sabtu, 28 November 2026',
      timeLabel: '10.00 - 12.30 WIB',
      location: 'Studio Bloomcraft, Margonda, Depok',
      price: 275000,
      includes: [
        'Bunga segar & kertas wrapping',
        'Peminjaman alat rangkai',
        'Buket hasil karya dibawa pulang',
      ],
      isActive: true,
    },
    {
      id: 'ws-002',
      title: "Pastel Rose & Baby's Breath Arrangement",
      bannerImageUrl:
        'https://images.unsplash.com/photo-1526047932273-341f2a7631f9?auto=format&fit=crop&w=900&q=80',
      description:
        'Merangkai buket bernuansa pastel lembut dengan perpaduan mawar segar, krisan, dan pita satin.',
      dateLabel: 'Minggu, 6 Desember 2026',
      timeLabel: '13.30 - 16.00 WIB',
      location: 'Studio Bloomcraft, Margonda, Depok',
      price: 310000,
      includes: [
        'Bunga mawar & krisan segar',
        'Kertas wrapping pastel & pita satin',
        'Sertifikat & buket hasil karya',
      ],
      isActive: true,
    },
  ];

  for (const workshop of workshops) {
    await prisma.workshopSession.upsert({
      where: { id: workshop.id },
      update: {},
      create: workshop,
    });
  }

  // --- BACKFILL BUILDER PRESET UNTUK PRODUK KATALOG YANG BELUM PUNYA PRESET ---
  const [activeWrappings, activeFlowers, activeFillers, productsWithoutPreset] = await Promise.all([
    prisma.wrappingAsset.findMany({ where: { isActive: true }, orderBy: { createdAt: 'asc' } }),
    prisma.flowerAsset.findMany({ where: { isActive: true }, orderBy: { createdAt: 'asc' } }),
    prisma.fillerAsset.findMany({ where: { isActive: true }, orderBy: { createdAt: 'asc' } }),
    prisma.catalogProduct.findMany({
      where: { builderPreset: { equals: Prisma.DbNull } },
      orderBy: { createdAt: 'asc' },
    }),
  ]);

  if (productsWithoutPreset.length > 0 && (activeWrappings.length > 0 || activeFlowers.length > 0)) {
    const pickBestMatch = <T extends { id: string; name: string }>(
      pool: T[],
      hintText: string,
      fallbackIndex: number,
    ): T | null => {
      if (pool.length === 0) return null;
      const tokens = hintText
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((t) => t.length >= 3);
      let best: T | null = null;
      let bestScore = 0;
      for (const item of pool) {
        const lowerName = item.name.toLowerCase();
        const score = tokens.reduce((acc, tok) => (lowerName.includes(tok) ? acc + 1 : acc), 0);
        if (score > bestScore) {
          bestScore = score;
          best = item;
        }
      }
      return best ?? pool[fallbackIndex % pool.length];
    };

    const flowerLayout = [
      { x: 250, y: 175, scale: 1.0, rotation: 0, zIndex: 4 },
      { x: 205, y: 195, scale: 0.95, rotation: -16, zIndex: 3 },
      { x: 295, y: 195, scale: 0.95, rotation: 16, zIndex: 3 },
    ];
    const fillerLayout = [
      { x: 180, y: 210, scale: 0.9, rotation: -24, zIndex: 1 },
      { x: 320, y: 210, scale: 0.9, rotation: 24, zIndex: 1 },
    ];

    for (let idx = 0; idx < productsWithoutPreset.length; idx += 1) {
      const product = productsWithoutPreset[idx];
      const wrappingHint = `${product.wrappingColor} ${product.tags.join(' ')}`;
      const chosenWrapping = pickBestMatch(activeWrappings, wrappingHint, idx);

      const flowerNames = Array.isArray(product.flowersIncluded)
        ? product.flowersIncluded
            .map((f) => (f && typeof f === 'object' && 'name' in f ? String((f as { name?: unknown }).name || '') : ''))
            .join(' ')
        : '';

      const items: Array<{
        type: 'flower' | 'filler' | 'other';
        assetId: string;
        x: number;
        y: number;
        scale: number;
        rotation: number;
        zIndex: number;
      }> = [];

      if (activeFlowers.length > 0) {
        const primaryFlower = pickBestMatch(activeFlowers, `${flowerNames} ${product.name}`, idx);
        const secondaryFlower = activeFlowers[(idx + 1) % activeFlowers.length];
        flowerLayout.forEach((pos, posIdx) => {
          const asset = posIdx === 0 ? primaryFlower : (secondaryFlower ?? primaryFlower);
          if (asset) {
            items.push({
              type: 'flower',
              assetId: asset.id,
              ...pos,
            });
          }
        });
      }

      if (activeFillers.length > 0) {
        const chosenFiller = pickBestMatch(activeFillers, `${flowerNames} ${product.tags.join(' ')}`, idx);
        if (chosenFiller) {
          fillerLayout.forEach((pos) => {
            items.push({
              type: 'filler',
              assetId: chosenFiller.id,
              ...pos,
            });
          });
        }
      }

      await prisma.catalogProduct.update({
        where: { id: product.id },
        data: {
          builderPreset: {
            wrappingId: chosenWrapping?.id ?? null,
            items,
          } as Prisma.InputJsonValue,
        },
      });
    }

    console.log(
      `Backfill builderPreset selesai untuk ${productsWithoutPreset.length} produk katalog.`,
    );
  }

  console.log('Database seeding selesai (idempoten).');
}

main()
  .catch((error) => {
    console.error('Gagal melakukan seeding database:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
