import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: './',
  build: { chunkSizeWarningLimit: 2000 },
  test: { environment: 'node', include: process.env.SIM_REPORT ? ['tools/**/*.test.ts'] : ['tests/**/*.test.ts'], testTimeout: 600000 },
} as any);
