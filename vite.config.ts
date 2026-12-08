import preact from '@preact/preset-vite'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

const DAY = 24 * 60 * 60

// https://vite.dev/config/
export default defineConfig({
  // Relative base so the build works in a subfolder (e.g. example.com/ebird/), at a domain root,
  // and later inside a Tauri shell.
  base: './',
  plugins: [
    preact(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        id: './',
        name: 'eBird Explorer',
        short_name: 'eBird Explorer',
        description: 'Explore your own eBird observations on a map.',
        lang: 'en',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'any',
        background_color: '#e8edf2',
        theme_color: '#1e3a5f',
        categories: ['education', 'lifestyle', 'navigation'],
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        file_handlers: [
          { action: './', accept: { 'application/zip': ['.zip'], 'text/csv': ['.csv'], 'text/comma-separated-values': ['.csv'], 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'] } },
        ],
      },
      workbox: {
        // App shell + the small boundary files; per-country region files are cached on first use.
        globPatterns: ['**/*.{js,mjs,css,html,svg,png}', 'boundaries/countries.json', 'boundaries/region-names.json'],
        navigateFallback: 'index.html',
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.includes('/boundaries/admin1/'),
            handler: 'CacheFirst',
            options: { cacheName: 'boundaries', expiration: { maxEntries: 300 } },
          },
          {
            // Basemap style, fonts and vector tiles: keep what the user has looked at for offline use.
            urlPattern: ({ url }) => url.hostname === 'tiles.openfreemap.org',
            handler: 'CacheFirst',
            options: {
              cacheName: 'basemap',
              expiration: { maxEntries: 4000, maxAgeSeconds: 30 * DAY },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            // Bird photos.
            urlPattern: ({ url }) =>
              /(^|\.)inaturalist-open-data\.s3\.amazonaws\.com$|static\.inaturalist\.org$|upload\.wikimedia\.org$/.test(url.hostname),
            handler: 'CacheFirst',
            options: {
              cacheName: 'photos',
              expiration: { maxEntries: 3000, maxAgeSeconds: 90 * DAY },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
})
