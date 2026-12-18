import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import pkg from '../package.json' with { type: 'json' };

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  build: { target: 'es2022', sourcemap: false, chunkSizeWarningLimit: 1500 },
  server: { proxy: { '/api': 'http://localhost:8787' } },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icone.svg', 'icone-180.png'],
      manifest: {
        name: 'Certifica Lattes',
        short_name: 'Certifica Lattes',
        description: 'Do certificado ao Currículo Lattes, campo por campo.',
        lang: 'pt-BR',
        start_url: '/',
        display: 'standalone',
        background_color: '#f3f7fb',
        theme_color: '#1957b8',
        icons: [
          { src: 'icone-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icone-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icone-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'icone.svg', sizes: 'any', type: 'image/svg+xml' },
        ],
      },
      workbox: {
        // O app abre sem internet; a leitura por IA continua precisando de conexão.
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,mjs}'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        navigateFallbackDenylist: [/^\/api\//],
        // O OCR (cerca de 5 MB) só é baixado quando alguém usa; depois fica guardado.
        globIgnores: ['ocr/**'],
        runtimeCaching: [{ urlPattern: /\/ocr\//, handler: 'CacheFirst', options: { cacheName: 'ocr', expiration: { maxEntries: 10 } } }],
      },
    }),
  ],
});
