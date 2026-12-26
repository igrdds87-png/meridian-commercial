import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8')) as {
  version?: string;
};

function formatBuildTimeSp(): string {
  const parts = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '00';
  return `${get('day')}/${get('month')} ${get('hour')}:${get('minute')}`;
}

export default defineConfig(({ command }) => {
  const personal = process.env.VITE_PERSONAL_BUILD === 'true';
  const base = command === 'build' ? (process.env.VITE_BASE_PATH || './') : '/';

  return {
    base,
    define: {
      __APP_VERSION__: JSON.stringify(pkg.version || '1.0.0'),
      __BUILD_TIME__: JSON.stringify(formatBuildTimeSp()),
    },
    worker: { format: 'es' },
    plugins: [
      react(),
      VitePWA({
        registerType: 'autoUpdate',
        manifestFilename: 'manifest.webmanifest',
        includeAssets: ['icon.svg', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png'],
        manifest: {
          name: personal ? 'Meridian Pessoal' : 'Meridian — Personal Command Center',
          short_name: personal ? 'Meridian Pessoal' : 'Meridian',
          description: 'Central de comando pessoal local-first: agenda, lembretes, faculdade e atalhos essenciais.',
          lang: 'pt-BR',
          start_url: './',
          scope: './',
          display: 'standalone',
          orientation: 'any',
          theme_color: '#B3925D',
          background_color: '#FAFAFA',
          icons: [
            {
              src: 'icon-192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: 'icon-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: 'icon-maskable-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
            {
              src: 'icon.svg',
              sizes: 'any',
              type: 'image/svg+xml',
              purpose: 'any',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,webmanifest}'],
          importScripts: ['./push-sw.js'],
          maximumFileSizeToCacheInBytes: 12 * 1024 * 1024,
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
          navigateFallback: 'index.html',
          // A versão pessoal vive em /pessoal/ dentro do mesmo escopo: o service worker da raiz não pode servir a página dela.
          navigateFallbackDenylist: [/\/pessoal(\/|$)/],
        },
        devOptions: {
          enabled: false,
        },
      }),
    ],
  };
});
