import dns from 'dns/promises';
import net from 'net';
import sharp from 'sharp';
import { unprocessableEntity } from './errors';

const MAX_EXTERNAL_IMAGE_BYTES = 5 * 1024 * 1024;
const EXTERNAL_FETCH_TIMEOUT_MS = 5000;

export function isBlockedIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }

  const [a, b] = parts;
  // 0.0.0.0/8 (unspecified)
  if (a === 0) return true;
  // 10.0.0.0/8 (private)
  if (a === 10) return true;
  // 100.64.0.0/10 (carrier-grade NAT)
  if (a === 100 && b >= 64 && b <= 127) return true;
  // 127.0.0.0/8 (loopback)
  if (a === 127) return true;
  // 169.254.0.0/16 (link-local & AWS EC2 metadata 169.254.169.254)
  if (a === 169 && b === 254) return true;
  // 172.16.0.0/12 (private)
  if (a === 172 && b >= 16 && b <= 31) return true;
  // 192.168.0.0/16 (private)
  if (a === 192 && b === 168) return true;
  // 224.0.0.0/4 & 240.0.0.0/4 (multicast/reserved)
  if (a >= 224) return true;

  return false;
}

export function isBlockedIp(ip: string): boolean {
  const normalized = ip.trim().toLowerCase();

  if (net.isIPv4(normalized)) {
    return isBlockedIpv4(normalized);
  }

  if (net.isIPv6(normalized)) {
    // IPv4-mapped IPv6 (e.g. ::ffff:127.0.0.1 or ::ffff:169.254.169.254)
    if (normalized.startsWith('::ffff:')) {
      const mappedV4 = normalized.slice('::ffff:'.length);
      if (net.isIPv4(mappedV4)) {
        return isBlockedIpv4(mappedV4);
      }
    }
    // Loopback ::1, unspecified ::
    if (normalized === '::1' || normalized === '::') return true;
    // Unique local fc00::/7 (fc.. or fd..)
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true;
    // Link-local fe80::/10 (fe80..febf)
    if (/^fe[89ab]/i.test(normalized)) return true;

    return false;
  }

  return true;
}

export async function assertSafeExternalImageUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw unprocessableEntity('URL gambar eksternal tidak valid.');
  }

  if (parsed.protocol !== 'https:') {
    throw unprocessableEntity(
      'URL gambar eksternal wajib menggunakan protokol https:// demi keamanan.',
    );
  }

  const hostname = parsed.hostname.toLowerCase();
  if (
    !hostname ||
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    throw unprocessableEntity(
      'URL gambar eksternal diblokir oleh proteksi keamanan jaringan internal (Anti-SSRF).',
    );
  }

  // Strip IPv6 brackets if present
  const bareHost = hostname.startsWith('[') && hostname.endsWith(']')
    ? hostname.slice(1, -1)
    : hostname;

  if (net.isIP(bareHost)) {
    if (isBlockedIp(bareHost)) {
      throw unprocessableEntity(
        'Alamat IP internal atau metadata cloud tidak diizinkan (Anti-SSRF).',
      );
    }
    return parsed;
  }

  let addresses: Array<{ address: string }>;
  try {
    addresses = await dns.lookup(bareHost, { all: true });
  } catch {
    throw unprocessableEntity(
      `Hostname gambar eksternal "${bareHost}" tidak dapat diresolusi.`,
    );
  }

  if (!addresses || addresses.length === 0) {
    throw unprocessableEntity(
      `Hostname gambar eksternal "${bareHost}" tidak memiliki alamat IP yang valid.`,
    );
  }

  for (const entry of addresses) {
    if (isBlockedIp(entry.address)) {
      throw unprocessableEntity(
        'URL gambar eksternal mengarah ke jaringan internal/privat yang diblokir (Anti-SSRF).',
      );
    }
  }

  return parsed;
}

export async function fetchExternalImageDimensions(
  rawUrl: string,
): Promise<{ width: number; height: number }> {
  await assertSafeExternalImageUrl(rawUrl);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), EXTERNAL_FETCH_TIMEOUT_MS);

  try {
    const response = await fetch(rawUrl, {
      method: 'GET',
      redirect: 'error',
      signal: controller.signal,
    });

    if (!response.ok) {
      throw unprocessableEntity(
        `Gagal mengunduh gambar eksternal untuk validasi dimensi (HTTP ${response.status}).`,
      );
    }

    const contentLength = Number(response.headers.get('content-length') || 0);
    if (contentLength > MAX_EXTERNAL_IMAGE_BYTES) {
      throw unprocessableEntity(
        'Ukuran gambar eksternal melebihi batas maksimal 5MB untuk validasi dimensi.',
      );
    }

    const reader = response.body?.getReader();
    if (!reader) {
      throw unprocessableEntity('Respons gambar eksternal kosong.');
    }

    const chunks: Uint8Array[] = [];
    let totalBytes = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        totalBytes += value.byteLength;
        if (totalBytes > MAX_EXTERNAL_IMAGE_BYTES) {
          controller.abort();
          throw unprocessableEntity(
            'Ukuran gambar eksternal melebihi batas maksimal 5MB untuk validasi dimensi.',
          );
        }
        chunks.push(value);
      }
    }

    const buffer = Buffer.concat(chunks);
    const metadata = await sharp(buffer).metadata();
    if (!metadata.width || !metadata.height) {
      throw unprocessableEntity('Dimensi gambar eksternal tidak dapat dibaca.');
    }

    return {
      width: metadata.width,
      height: metadata.height,
    };
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw unprocessableEntity(
        'Waktu tunggu pengunduhan gambar eksternal untuk validasi dimensi telah habis.',
      );
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}
