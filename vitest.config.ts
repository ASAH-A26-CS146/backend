import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    fileParallelism: false,
    sequence: {
      concurrent: false,
    },
    testTimeout: 15000,
    setupFiles: ['tests/setup.ts'],
  },
});
