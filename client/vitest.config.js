import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Front-end tests. They run in a fake browser (jsdom) and never reach the real server.
export default defineConfig({
  plugins: [react()],
  test: { globals: true, environment: 'jsdom', include: ['src/**/*.test.{js,jsx}'], restoreMocks: true },
});
