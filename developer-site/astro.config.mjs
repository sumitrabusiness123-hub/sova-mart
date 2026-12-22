import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

// Published under www.sovamart.in/developer/ (static files on the same Hostinger site).
export default defineConfig({
  site: 'https://www.sovamart.in',
  base: '/developer',
  trailingSlash: 'always',
  integrations: [sitemap()],
  prefetch: { prefetchAll: true, defaultStrategy: 'hover' },
  build: { inlineStylesheets: 'auto', format: 'directory' },
});
