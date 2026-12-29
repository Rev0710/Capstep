import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    // Makes Capstep installable. Only the app itself is stored offline, never private data.
    VitePWA({
      // The app registers the worker itself (components/UpdateBar.jsx) and asks people to refresh for a new version.
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['favicon.svg', 'favicon.ico', 'apple-touch-icon.png'],
      workbox: { importScripts: ['push-sw.js'], navigateFallbackDenylist: [/^\/api\//, /^\/\.well-known\//, /^\/(robots|llms)\.txt$/, /^\/sitemap\.xml$/], globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'] },
      manifest: {
        name: 'Capstep', short_name: 'Capstep', description: 'Your thesis project, one step at a time.',
        start_url: '/app', scope: '/', display: 'standalone', background_color: '#0e1f33', theme_color: '#0e1f33',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  // CAPSTEP_API lets a second copy of the server run on another port, for example for testing.
  server: { proxy: { '/api': process.env.CAPSTEP_API || 'http://localhost:4000' } },
  preview: { proxy: { '/api': process.env.CAPSTEP_API || 'http://localhost:4000' } },
});
