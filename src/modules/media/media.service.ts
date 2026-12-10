import crypto from 'crypto';
import FileType from 'file-type';
import sharp from 'sharp';
import { prisma } from '../../config/prisma';
import {
  deleteS3ObjectByUrl,
  extractS3KeyFromUrl,
  uploadObjectToStorage,
} from '../../config/s3';
import { logger } from '../../config/logger';
import { unprocessableEntity, unsupportedMediaType } from '../../utils/errors';

export const ALLOWED_UPLOAD_FOLDERS = [
  'flowers',
  'fillers',
  'others',
  'wrappings',
  'catalog',
  'workshops',
] as const;
export type UploadFolder = (typeof ALLOWED_UPLOAD_FOLDERS)[number];

const CANVAS_FOLDERS = new Set<UploadFolder>(['flowers', 'fillers', 'others', 'wrappings']);
const CANVAS_MIMES = new Set(['image/png', 'image/webp']);
const PHOTO_MIMES = new Set(['image/png', 'image/webp', 'image/jpeg']);

const MIME_TO_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
};

export interface MediaUploadResult {
  url: string;
  width: number;
  height: number;
  mimeType: string;
  sizeBytes: number;
}

export function validateUploadFolder(folder: unknown): UploadFolder {
  if (typeof folder !== 'string' || !ALLOWED_UPLOAD_FOLDERS.includes(folder as UploadFolder)) {
    throw unprocessableEntity(
      'Parameter folder tidak valid. Nilai yang diizinkan: flowers, fillers, others, wrappings, catalog, workshops.',
    );
  }
  return folder as UploadFolder;
}

export async function processAndUploadMedia(params: {
  file: Express.Multer.File | undefined;
  folder: unknown;
}): Promise<MediaUploadResult> {
  const validFolder = validateUploadFolder(params.folder);

  if (!params.file || !params.file.buffer || params.file.buffer.length === 0) {
    throw unprocessableEntity('File gambar wajib diunggah.');
  }

  // Deteksi magic bytes sebenarnya (bukan dari ekstensi atau Content-Type client)
  const detected = await FileType.fromBuffer(params.file.buffer);
  if (!detected) {
    throw unsupportedMediaType(
      'Tipe file tidak dikenali atau terindikasi MIME spoofing. Unggah file gambar yang valid.',
    );
  }

  const allowedMimes = CANVAS_FOLDERS.has(validFolder) ? CANVAS_MIMES : PHOTO_MIMES;
  if (!allowedMimes.has(detected.mime)) {
    if (CANVAS_FOLDERS.has(validFolder)) {
      throw unsupportedMediaType(
        `Folder "${validFolder}" hanya mengizinkan gambar PNG atau WEBP berlatar transparan untuk aset bunga, filler, others, dan wrapping (terdeteksi: ${detected.mime}).`,
      );
    }
    throw unsupportedMediaType(
      `Format file "${detected.mime}" tidak didukung. Gunakan PNG, WEBP, atau JPEG.`,
    );
  }

  // Validasi integritas gambar & baca dimensi asli via sharp
  let width = 0;
  let height = 0;
  try {
    const metadata = await sharp(params.file.buffer).metadata();
    if (!metadata.width || !metadata.height) {
      throw new Error('Dimensi gambar tidak terbaca');
    }
    width = metadata.width;
    height = metadata.height;
  } catch {
    throw unsupportedMediaType('File gambar rusak atau tidak dapat diproses.');
  }

  const ext = MIME_TO_EXT[detected.mime] ?? detected.ext;
  const baseName = params.file.originalname
    .replace(/\.[^.]+$/, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'asset';
  const uniqueSuffix = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const s3Key = `assets/${validFolder}/${baseName}-${uniqueSuffix}.${ext}`;

  const uploaded = await uploadObjectToStorage({
    key: s3Key,
    body: params.file.buffer,
    contentType: detected.mime,
  });

  await prisma.mediaAsset.create({
    data: {
      url: uploaded.url,
      s3Key: uploaded.s3Key,
      folder: validFolder,
      mimeType: detected.mime,
      width,
      height,
      sizeBytes: params.file.size,
    },
  });

  return {
    url: uploaded.url,
    width,
    height,
    mimeType: detected.mime,
    sizeBytes: params.file.size,
  };
}

export async function isMediaUrlStillReferenced(url: string): Promise<boolean> {
  const [flowerCount, fillerCount, otherCount, wrappingCount, catalogCount, workshopCount] =
    await Promise.all([
      prisma.flowerAsset.count({
        where: {
          OR: [{ imageUrl: url }, { thumbnailUrl: url }],
        },
      }),
      prisma.fillerAsset.count({
        where: {
          OR: [{ imageUrl: url }, { thumbnailUrl: url }],
        },
      }),
      prisma.otherAsset.count({
        where: {
          OR: [{ imageUrl: url }, { thumbnailUrl: url }],
        },
      }),
      prisma.wrappingAsset.count({
        where: {
          OR: [{ frontImageUrl: url }, { backImageUrl: url }, { thumbnailUrl: url }],
        },
      }),
      prisma.catalogProduct.count({
        where: { imageUrl: url },
      }),
      prisma.workshopSession.count({
        where: { bannerImageUrl: url },
      }),
    ]);

  return flowerCount + fillerCount + otherCount + wrappingCount + catalogCount + workshopCount > 0;
}

export async function cleanupUnusedMediaUrl(url: string | null | undefined): Promise<void> {
  if (!url) return;
  if (!extractS3KeyFromUrl(url)) return;

  try {
    const stillUsed = await isMediaUrlStillReferenced(url);
    if (stillUsed) return;

    await deleteS3ObjectByUrl(url);
    await prisma.mediaAsset.deleteMany({
      where: { url },
    });
  } catch (error) {
    logger.error({ error, url }, 'Gagal membersihkan media asset yatim dari S3/DB');
  }
}
