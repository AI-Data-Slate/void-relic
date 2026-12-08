import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: process.env.VITE_BASE || '/',
  build: { outDir: 'dist' },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
