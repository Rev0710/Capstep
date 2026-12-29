import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

// Front-end tests. They run in a fake browser (jsdom) and never reach the real server.
export default defineConfig({
  plugins: [react()],
  resolve: { alias: { 'virtual:pwa-register': fileURLToPath(new URL('./src/test/pwa-register.js', import.meta.url)) } },
  test: { globals: true, environment: 'jsdom', include: ['src/**/*.test.{js,jsx}'], restoreMocks: true },
});
