import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

import pkg from '../../package.json' with { type: 'json' };

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['icons/*.png', 'icons/*.svg'],
      manifest: {
        id: '/',
        name: 'GALACTIC UNIVERSE',
        short_name: 'Galactic',
        description: 'Explore, mine, build and survive across a voxel galaxy — in your browser.',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'any',
        theme_color: '#0b1026',
        background_color: '#05060f',
        categories: ['games'],
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // App shell + game code only. Never cache multiplayer traffic or API responses.
        globPatterns: ['**/*.{js,css,html,png,svg,webp,webmanifest}'],
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [/^\/ws/, /^\/api/],
        cleanupOutdatedCaches: true,
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
      },
      devOptions: { enabled: false },
    }),
  ],
  worker: { format: 'es' },
  build: {
    target: ['es2022', 'safari15'],
    chunkSizeWarningLimit: 900,
    // Three's core in its own cached chunk; its post-processing add-ons stay in the lazily loaded shader chunk.
    rollupOptions: { output: { manualChunks: (id) => (id.includes('node_modules/three') && !id.includes('/examples/') ? 'three' : undefined) } },
  },
  server: { port: 5173 },
});
