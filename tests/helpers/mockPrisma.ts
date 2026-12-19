import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { Prisma } from '@prisma/client';

function createPrismaError(code: 'P2002' | 'P2025', message: string) {
  return new Prisma.PrismaClientKnownRequestError(message, {
    code,
    clientVersion: '6.6.0',
  });
}

function genId(prefix: string): string {
  return `${prefix}-${crypto.randomBytes(6).toString('hex')}`;
}

export interface InMemoryDbState {
  admins: Array<Record<string, any>>;
  revokedTokens: Array<Record<string, any>>;
  mediaAssets: Array<Record<string, any>>;
  flowerAssets: Array<Record<string, any>>;
  fillerAssets: Array<Record<string, any>>;
  otherAssets: Array<Record<string, any>>;
  wrappingAssets: Array<Record<string, any>>;
  catalogProducts: Array<Record<string, any>>;
  workshopSessions: Array<Record<string, any>>;
  storeSettings: Array<Record<string, any>>;
  aiChatHistories: Array<Record<string, any>>;
  dbHealthy: boolean;
}

const defaultAdminHash = bcrypt.hashSync('bloomcraft123', 6);

export function createInitialState(): InMemoryDbState {
  const now = new Date();
  return {
    dbHealthy: true,
    admins: [
      {
        id: 'adm-001',
        name: 'Owner Bloomcraft',
        email: 'owner@bloomcraft.id',
        passwordHash: defaultAdminHash,
        role: 'owner',
        createdAt: now,
        updatedAt: now,
      },
    ],
    revokedTokens: [],
    mediaAssets: [],
    flowerAssets: [
      {
        id: 'flw-001',
        name: 'Mawar Merah',
        imageUrl: 'https://cdn.bloomcraft.id/assets/flowers/mawar-merah.png',
        thumbnailUrl: 'https://cdn.bloomcraft.id/assets/flowers/thumbs/mawar-merah.png',
        unitPrice: 15000,
        defaultHeightPx: 150,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      },
    ],
    fillerAssets: [
      {
        id: 'flr-001',
        name: 'Daun Eucalyptus',
        imageUrl: 'https://cdn.bloomcraft.id/assets/fillers/daun-eucalyptus.png',
        thumbnailUrl: null,
        unitPrice: 10000,
        defaultHeightPx: 140,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      },
    ],
    otherAssets: [
      {
        id: 'oth-001',
        name: 'Pita Satin Cream',
        imageUrl: 'https://cdn.bloomcraft.id/assets/others/pita-satin-cream.png',
        thumbnailUrl: null,
        unitPrice: 8000,
        defaultHeightPx: 120,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      },
    ],
    wrappingAssets: [
      {
        id: 'wrp-pink',
        name: 'Soft Pink',
        frontImageUrl: 'https://cdn.bloomcraft.id/assets/wrappings/pink/depan.png',
        backImageUrl: 'https://cdn.bloomcraft.id/assets/wrappings/pink/belakang.png',
        thumbnailUrl: null,
        frontLayerOpacity: 1.0,
        basePrice: 25000,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      },
    ],
    catalogProducts: [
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
        createdAt: now,
        updatedAt: now,
      },
    ],
    workshopSessions: [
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
        createdAt: now,
        updatedAt: now,
      },
    ],
    storeSettings: [
      {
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
        updatedAt: now,
      },
    ],
    aiChatHistories: [],
  };
}

function matchesWhere(record: Record<string, any>, where?: Record<string, any>): boolean {
  if (!where) return true;
  for (const [key, value] of Object.entries(where)) {
    if (key === 'OR' && Array.isArray(value)) {
      if (!value.some((cond) => matchesWhere(record, cond))) return false;
      continue;
    }
    if (key === 'AND' && Array.isArray(value)) {
      if (!value.every((cond) => matchesWhere(record, cond))) return false;
      continue;
    }
    if (key === 'NOT') {
      if (matchesWhere(record, value)) return false;
      continue;
    }
    if (value && typeof value === 'object' && !(value instanceof Date)) {
      if ('not' in value && record[key] === value.not) return false;
      if ('in' in value && Array.isArray(value.in) && !value.in.includes(record[key])) return false;
      if ('lt' in value && !(record[key] < value.lt)) return false;
      if ('lte' in value && !(record[key] <= value.lte)) return false;
      if ('gt' in value && !(record[key] > value.gt)) return false;
      if ('gte' in value && !(record[key] >= value.gte)) return false;
      continue;
    }
    if (record[key] !== value) return false;
  }
  return true;
}

function clonePrismaData(data: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(data)) {
    if (v === Prisma.DbNull || v === Prisma.JsonNull) {
      out[k] = null;
    } else {
      out[k] = structuredClone(v);
    }
  }
  return out;
}

function createModelDelegate(
  getCollection: () => Array<Record<string, any>>,
  prefix: string,
  uniqueFields: string[],
  defaults: Record<string, any> = {},
) {
  return {
    async findUnique(args: { where: Record<string, any> }) {
      const col = getCollection();
      const found = col.find((item) => matchesWhere(item, args.where));
      return found ? structuredClone(found) : null;
    },
    async findFirst(args?: { where?: Record<string, any> }) {
      const col = getCollection();
      const found = col.find((item) => matchesWhere(item, args?.where));
      return found ? structuredClone(found) : null;
    },
    async findMany(args?: { where?: Record<string, any>; orderBy?: Record<string, 'asc' | 'desc'> }) {
      const col = getCollection();
      let items = col.filter((item) => matchesWhere(item, args?.where));
      if (args?.orderBy) {
        const [field, dir] = Object.entries(args.orderBy)[0];
        items = [...items].sort((a, b) => {
          const av = a[field];
          const bv = b[field];
          if (av === bv) return 0;
          if (av < bv) return dir === 'asc' ? -1 : 1;
          return dir === 'asc' ? 1 : -1;
        });
      }
      return items.map((item) => structuredClone(item));
    },
    async count(args?: { where?: Record<string, any> }) {
      const col = getCollection();
      return col.filter((item) => matchesWhere(item, args?.where)).length;
    },
    async create(args: { data: Record<string, any> }) {
      const col = getCollection();
      for (const field of uniqueFields) {
        if (args.data[field] !== undefined) {
          const dup = col.find((item) => item[field] === args.data[field]);
          if (dup) {
            throw createPrismaError('P2002', `Unique constraint failed on the fields: (${field})`);
          }
        }
      }
      const now = new Date();
      const record = {
        ...defaults,
        id: args.data.id ?? genId(prefix),
        ...clonePrismaData(args.data),
        createdAt: args.data.createdAt ?? now,
        updatedAt: args.data.updatedAt ?? now,
      };
      col.push(record);
      return structuredClone(record);
    },
    async update(args: { where: Record<string, any>; data: Record<string, any> }) {
      const col = getCollection();
      const idx = col.findIndex((item) => matchesWhere(item, args.where));
      if (idx === -1) {
        throw createPrismaError('P2025', 'Record to update not found.');
      }
      for (const field of uniqueFields) {
        if (args.data[field] !== undefined) {
          const dup = col.find((item, i) => i !== idx && item[field] === args.data[field]);
          if (dup) {
            throw createPrismaError('P2002', `Unique constraint failed on the fields: (${field})`);
          }
        }
      }
      const updated = {
        ...col[idx],
        ...clonePrismaData(args.data),
        updatedAt: new Date(),
      };
      col[idx] = updated;
      return structuredClone(updated);
    },
    async upsert(args: {
      where: Record<string, any>;
      update: Record<string, any>;
      create: Record<string, any>;
    }) {
      const col = getCollection();
      const idx = col.findIndex((item) => matchesWhere(item, args.where));
      if (idx === -1) {
        return this.create({ data: args.create });
      }
      return this.update({ where: args.where, data: args.update });
    },
    async delete(args: { where: Record<string, any> }) {
      const col = getCollection();
      const idx = col.findIndex((item) => matchesWhere(item, args.where));
      if (idx === -1) {
        throw createPrismaError('P2025', 'Record to delete does not exist.');
      }
      const [removed] = col.splice(idx, 1);
      return structuredClone(removed);
    },
    async deleteMany(args?: { where?: Record<string, any> }) {
      const col = getCollection();
      const before = col.length;
      for (let i = col.length - 1; i >= 0; i--) {
        if (matchesWhere(col[i], args?.where)) {
          col.splice(i, 1);
        }
      }
      return { count: before - col.length };
    },
  };
}

export const mockDbState: InMemoryDbState = createInitialState();

export function resetMockDb(): void {
  const fresh = createInitialState();
  Object.assign(mockDbState, fresh);
}

export const mockPrismaClient = {
  admin: createModelDelegate(() => mockDbState.admins, 'adm', ['email']),
  revokedToken: createModelDelegate(() => mockDbState.revokedTokens, 'rvk', ['tokenHash']),
  mediaAsset: createModelDelegate(() => mockDbState.mediaAssets, 'med', ['url', 's3Key']),
  flowerAsset: createModelDelegate(() => mockDbState.flowerAssets, 'flw', [], {
    thumbnailUrl: null,
    defaultHeightPx: 150,
    isActive: true,
  }),
  fillerAsset: createModelDelegate(() => mockDbState.fillerAssets, 'flr', [], {
    thumbnailUrl: null,
    defaultHeightPx: 140,
    isActive: true,
  }),
  otherAsset: createModelDelegate(() => mockDbState.otherAssets, 'oth', [], {
    thumbnailUrl: null,
    defaultHeightPx: 120,
    isActive: true,
  }),
  wrappingAsset: createModelDelegate(() => mockDbState.wrappingAssets, 'wrp', [], {
    thumbnailUrl: null,
    frontLayerOpacity: 1.0,
    isActive: true,
  }),
  catalogProduct: createModelDelegate(() => mockDbState.catalogProducts, 'cat', ['slug'], {
    discountPrice: null,
    currency: 'IDR',
    builderPreset: null,
    isActive: true,
  }),
  workshopSession: createModelDelegate(() => mockDbState.workshopSessions, 'ws', [], {
    isActive: true,
  }),
  storeSetting: createModelDelegate(() => mockDbState.storeSettings, 'default', []),
  aiChatHistory: createModelDelegate(() => mockDbState.aiChatHistories, 'aih', [], {
    sessionId: null,
    requestSlots: null,
    nextAction: null,
    responseSlots: null,
    recommendedProductIds: [],
    statusCode: 200,
  }),
  async $queryRaw() {
    if (!mockDbState.dbHealthy) {
      throw new Error('Database connection lost');
    }
    return [{ '?column?': 1 }];
  },
  async $disconnect() {
    return undefined;
  },
};
