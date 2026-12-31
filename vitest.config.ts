// Test config (O-S84-4, D-S85-1). Deliberately SEPARATE from vite.config.ts so
// the production build config is untouched: `vite build` never reads this file.
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    restoreMocks: true,
    // AM-561 1: a test may take 20,000 ms (the default 5,000 is shorter than
    // the 5,000 ms a wait may now take, on a slow machine).
    testTimeout: 20_000,
  },
});
