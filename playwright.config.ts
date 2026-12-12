import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: 'list',
  use: { baseURL: 'http://localhost:3100', reducedMotion: 'reduce', trace: 'on-first-retry' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  // Test what ships: the statically generated site, not the dev server.
  webServer: {
    command: 'pnpm generate && pnpm preview',
    env: { PORT: '3100' },
    url: 'http://localhost:3100',
    // Never reuse whatever is on the port: it could be a stale dev server.
    reuseExistingServer: false,
    timeout: 240_000
  }
})
