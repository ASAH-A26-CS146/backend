import fs from 'fs/promises';
import path from 'path';
import {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';
import { env } from './env';
import { logger } from './logger';

let s3ClientInstance: S3Client | null = null;

function getS3Client(): S3Client {
  if (!s3ClientInstance) {
    const hasExplicitCredentials =
      Boolean(env.AWS_ACCESS_KEY_ID) && Boolean(env.AWS_SECRET_ACCESS_KEY);

    s3ClientInstance = new S3Client({
      region: env.AWS_REGION,
      ...(env.STORAGE_DRIVER === 'minio' && env.S3_ENDPOINT
        ? {
            endpoint: env.S3_ENDPOINT,
            forcePathStyle: true,
          }
        : {}),
      ...(hasExplicitCredentials
        ? {
            credentials: {
              accessKeyId: env.AWS_ACCESS_KEY_ID,
              secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
            },
          }
        : {}),
    });
  }
  return s3ClientInstance;
}

function getLocalStorageRoot(): string {
  return path.resolve(process.cwd(), env.LOCAL_UPLOAD_DIR);
}

export function buildPublicUrl(s3Key: string): string {
  if (env.STORAGE_DRIVER === 'local') {
    return `${env.APP_BASE_URL}/uploads/${s3Key}`;
  }
  return `${env.AWS_S3_PUBLIC_BASE_URL}/${s3Key}`;
}

export function extractS3KeyFromUrl(url: string): string | null {
  const localPrefix = `${env.APP_BASE_URL}/uploads/`;
  if (url.startsWith(localPrefix)) {
    const key = url.slice(localPrefix.length).trim();
    return key.length > 0 ? key : null;
  }

  const s3Prefix = `${env.AWS_S3_PUBLIC_BASE_URL}/`;
  if (url.startsWith(s3Prefix)) {
    const key = url.slice(s3Prefix.length).trim();
    return key.length > 0 ? key : null;
  }

  return null;
}

export async function uploadObjectToStorage(params: {
  key: string;
  body: Buffer;
  contentType: string;
}): Promise<{ url: string; s3Key: string }> {
  if (env.STORAGE_DRIVER === 'local') {
    const targetPath = path.join(getLocalStorageRoot(), params.key);
    await fs.mkdir(path.dirname(targetPath), { recursive: true });
    await fs.writeFile(targetPath, params.body);
    return {
      url: buildPublicUrl(params.key),
      s3Key: params.key,
    };
  }

  const client = getS3Client();
  await client.send(
    new PutObjectCommand({
      Bucket: env.AWS_S3_BUCKET,
      Key: params.key,
      Body: params.body,
      ContentType: params.contentType,
      CacheControl: 'public, max-age=31536000, immutable',
    }),
  );

  return {
    url: buildPublicUrl(params.key),
    s3Key: params.key,
  };
}

export async function deleteS3ObjectByUrl(url: string): Promise<boolean> {
  const s3Key = extractS3KeyFromUrl(url);
  if (!s3Key) {
    return false;
  }

  try {
    if (env.STORAGE_DRIVER === 'local') {
      const targetPath = path.join(getLocalStorageRoot(), s3Key);
      await fs.unlink(targetPath).catch(() => undefined);
      return true;
    }

    const client = getS3Client();
    await client.send(
      new DeleteObjectCommand({
        Bucket: env.AWS_S3_BUCKET,
        Key: s3Key,
      }),
    );
    return true;
  } catch (error) {
    logger.error({ error, url, s3Key }, 'Gagal menghapus objek media lama dari storage');
    return false;
  }
}
