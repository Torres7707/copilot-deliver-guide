import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://Torres7707.github.io',
  base: '/copilot-deliver-guide',
  output: 'static',
  i18n: {
    defaultLocale: 'en',
    locales: ['en', 'zh'],
    routing: { prefixDefaultLocale: true, redirectToDefaultLocale: false },
  },
});
