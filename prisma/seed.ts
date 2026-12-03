import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';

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
        'https://images.unsplash.com/photo-1561181286-d3fee7d55364?auto=format&fit=crop&w=800&q=80',
      name: 'Crimson Romance Rose Bouquet',
      slug: 'crimson-romance-rose-bouquet',
      shortDescription:
        "Buket mawar merah klasik dengan sentuhan baby's breath putih yang elegan.",
      description:
        "Rangkaian 12 tangkai mawar merah segar pilihan yang dipadukan dengan baby's breath lembut dan dibalut kertas wrapping premium matte.",
      price: 245000,
      discountPrice: 215000,
      currency: 'IDR',
      category: 'Romantis',
      occasion: ['Anniversary', 'Valentine', 'Ulang Tahun'],
      tags: ['Mawar Merah', 'Romantis'],
      flowersIncluded: [
        { name: 'Mawar Merah', quantity: 12 },
        { name: "Baby's Breath", quantity: 3 },
      ],
      wrappingColor: 'Hitam Matte & Gold',
      size: 'Medium (tinggi ± 45 cm)',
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
