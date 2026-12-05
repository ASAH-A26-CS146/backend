=import fs from 'fs';
import path from 'path';
import sharp from 'sharp';

const fixturesDir = path.resolve(__dirname, '..', 'postman', 'fixtures');

async function generateFixtures(): Promise<void> {
  fs.mkdirSync(fixturesDir, { recursive: true });

  await sharp({
    create: { width: 400, height: 400, channels: 4, background: { r: 220, g: 38, b: 38, alpha: 0.85 } },
  })
    .png()
    .toFile(path.join(fixturesDir, 'bunga-valid.png'));

  await sharp({
    create: { width: 250, height: 350, channels: 4, background: { r: 74, g: 163, b: 102, alpha: 0.85 } },
  })
    .png()
    .toFile(path.join(fixturesDir, 'filler-valid.png'));

  await sharp({
    create: { width: 250, height: 250, channels: 4, background: { r: 234, g: 179, b: 8, alpha: 0.9 } },
  })
    .png()
    .toFile(path.join(fixturesDir, 'other-valid.png'));

  await sharp({
    create: { width: 800, height: 1000, channels: 4, background: { r: 244, g: 180, b: 196, alpha: 0.7 } },
  })
    .png()
    .toFile(path.join(fixturesDir, 'wrapping-depan-800x1000.png'));

  await sharp({
    create: { width: 800, height: 1000, channels: 4, background: { r: 240, g: 160, b: 180, alpha: 0.7 } },
  })
    .png()
    .toFile(path.join(fixturesDir, 'wrapping-belakang-800x1000.png'));

  await sharp({
    create: { width: 800, height: 950, channels: 4, background: { r: 200, g: 160, b: 220, alpha: 0.7 } },
  })
    .png()
    .toFile(path.join(fixturesDir, 'wrapping-belakang-800x950.png'));

  await sharp({
    create: { width: 600, height: 400, channels: 3, background: { r: 250, g: 210, b: 210 } },
  })
    .jpeg({ quality: 80 })
    .toFile(path.join(fixturesDir, 'katalog-valid.jpg'));

  await sharp({
    create: { width: 800, height: 450, channels: 3, background: { r: 210, g: 235, b: 215 } },
  })
    .jpeg({ quality: 80 })
    .toFile(path.join(fixturesDir, 'workshop-valid.jpg'));

  fs.writeFileSync(
    path.join(fixturesDir, 'spoofed-text.png'),
    '<script>alert("xss")</script> ini file teks palsu yang menyamar sebagai PNG\n',
    'utf8',
  );

  const oversized = Buffer.alloc(5 * 1024 * 1024 + 102400, 0x41);
  fs.writeFileSync(path.join(fixturesDir, 'oversized-6mb.png'), oversized);

  console.log('Seluruh fixture pengujian Postman berhasil dibuat di:', fixturesDir);
}

generateFixtures().catch((err) => {
  console.error('Gagal membuat fixture:', err);
  process.exit(1);
});
