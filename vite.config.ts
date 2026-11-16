import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';
import { injectSeoHtml } from './seo';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'seo-prerender',
        transformIndexHtml(html, ctx) {
          const url = (ctx.originalUrl || ctx.path || '/').split('?')[0];
          if (url.startsWith('/api') || url === '/robots.txt' || url === '/sitemap.xml') {
            return html;
          }
          return injectSeoHtml(html, url === '/index.html' ? '/' : url);
        }
      }
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
