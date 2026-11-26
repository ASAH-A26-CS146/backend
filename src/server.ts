import { app } from './app';
import { env } from './config/env';
import { logger } from './config/logger';
import { prisma } from './config/prisma';

const server = app.listen(env.PORT, () => {
  logger.info(
    {
      port: env.PORT,
      env: env.NODE_ENV,
      apiPrefix: env.API_PREFIX,
    },
    'Bloomcraft AI Backend server berhasil dijalankan',
  );
});

let isShuttingDown = false;

async function gracefulShutdown(signal: string): Promise<void> {
  if (isShuttingDown) return;
  isShuttingDown = true;

  logger.info({ signal }, 'Menerima sinyal shutdown, menutup server dengan aman...');

  server.close(async () => {
    try {
      await prisma.$disconnect();
      logger.info('Koneksi Prisma berhasil ditutup.');
      process.exit(0);
    } catch (error) {
      logger.error({ error }, 'Gagal menutup koneksi Prisma saat shutdown.');
      process.exit(1);
    }
  });

  setTimeout(() => {
    logger.error('Timeout graceful shutdown tercapai, menghentikan proses secara paksa.');
    process.exit(1);
  }, 10000).unref();
}

process.on('SIGINT', () => {
  void gracefulShutdown('SIGINT');
});

process.on('SIGTERM', () => {
  void gracefulShutdown('SIGTERM');
});
