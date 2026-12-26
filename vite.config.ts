/// <reference types="vitest" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'Finanzas del Hogar',
        short_name: 'Finanzas',
        description: 'Registro y análisis de finanzas domésticas',
        lang: 'es-UY',
        theme_color: '#2370cd',
        background_color: '#f6f7f9',
        display: 'standalone',
        start_url: './',
        icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest}'],
        // Las ilustraciones del reino pesan: se guardan recién cuando se ven, y desde ahí funcionan sin conexión.
        runtimeCaching: [{ urlPattern: /\/assets\/.*\.webp$/, handler: 'CacheFirst', options: { cacheName: 'kingdom-art', expiration: { maxEntries: 150 } } }],
      },
    }),
  ],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom', 'react-router-dom'],
          charts: ['recharts'],
          data: ['dexie', 'zod', 'zustand'],
        },
      },
    },
  },
  test: {
    environment: 'node',
  },
});
