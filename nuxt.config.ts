export default defineNuxtConfig({
  modules: ['@pinia/nuxt', '@nuxt/eslint', '@nuxt/ui', '@nuxt/test-utils'],
  ssr: false,
  // Off unless asked for: the dev server is reachable from the local network,
  // and DevTools exposes an RPC channel on it. `NUXT_DEVTOOLS=1 pnpm dev` turns it on.
  devtools: { enabled: process.env.NUXT_DEVTOOLS === '1' },
  app: {
    head: {
      htmlAttrs: { lang: 'en' },
      title: 'Roulette Trainer',
      meta: [
        { name: 'description', content: 'A visual, accurate roulette trainer with a real forward-physics wheel — proven fair by simulation.' },
        { property: 'og:title', content: 'Roulette Trainer' },
        { property: 'og:description', content: 'A real forward-physics wheel, proven fair. Learn why you can\'t beat the wheel.' },
        { property: 'og:type', content: 'website' },
        { property: 'og:image', content: 'https://roulette.metaincognita.com/og-image.png' },
        { property: 'og:image:width', content: '1200' },
        { property: 'og:image:height', content: '630' },
        { property: 'og:image:alt', content: 'Roulette Trainer — a Metaincognita casino simulator' },
        { name: 'twitter:card', content: 'summary_large_image' },
        { name: 'twitter:image', content: 'https://roulette.metaincognita.com/og-image.png' },
        { name: 'twitter:image:alt', content: 'Roulette Trainer — a Metaincognita casino simulator' }
      ],
      link: [{ rel: 'icon', type: 'image/svg+xml', href: '/og-image.svg' }]
    }
  },
  css: ['~/assets/css/main.css'],
  colorMode: { preference: 'dark', fallback: 'dark' },
  compatibilityDate: '2025-01-15',
  eslint: { config: { stylistic: { commaDangle: 'never', braceStyle: '1tbs' } } },
  // Icons ship inside the bundle. Nothing is fetched from the Iconify API at
  // runtime, so a visit makes no third-party request at all.
  icon: {
    provider: 'none',
    clientBundle: {
      scan: true,
      // Used by Nuxt UI's own components (button spinner, modal and toast close).
      icons: ['lucide:loader-circle', 'lucide:x', 'lucide:circle-check', 'lucide:circle-x', 'lucide:chevron-down'],
      sizeLimitKb: 64
    }
  }
})
