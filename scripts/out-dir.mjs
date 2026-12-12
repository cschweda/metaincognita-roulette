// Where `nuxt generate` puts the site: `dist` on Netlify (its static preset),
// `.output/public` everywhere else.
import { fileURLToPath } from 'node:url'

export const OUT_DIR = fileURLToPath(new URL(process.env.NETLIFY ? '../dist/' : '../.output/public/', import.meta.url))
