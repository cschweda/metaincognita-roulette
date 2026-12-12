import { test, expect, type Page } from '@playwright/test'
import { readFileSync, existsSync } from 'node:fs'

// The build writes the policy into the site's _headers file, and the server these tests
// run against (scripts/serve-dist.mjs) applies that file — so every test in the
// suite runs under the policy that is published.
// `nuxt generate` writes to dist on Netlify and .output/public elsewhere.
const OUT = process.env.NETLIFY ? 'dist' : '.output/public'
const headers = readFileSync(`${OUT}/_headers`, 'utf8')
const CSP = /Content-Security-Policy: (.+)/.exec(headers)?.[1] ?? ''
const ROUTES = ['/', '/wheel', '/history', '/lab', '/analysis', '/learn', '/drills']

function watchForProblems(page: Page): string[] {
  const problems: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push(m.text())
  })
  page.on('pageerror', e => problems.push(String(e)))
  return problems
}

test('the server under test sends the published headers', async ({ request }) => {
  const h = (await request.get('/wheel')).headers()
  expect(h['content-security-policy']).toBe(CSP)
  expect(h['x-frame-options']).toBe('DENY')
  expect(h['x-content-type-options']).toBe('nosniff')
  expect(h['referrer-policy']).toBe('strict-origin-when-cross-origin')
  expect(h['cross-origin-opener-policy']).toBe('same-origin')
  expect(h['strict-transport-security']).toContain('includeSubDomains')
  expect(h['permissions-policy']).toContain('camera=()')
})

test('paths outside the site, dotfiles and unknown paths are not found', async ({ request }) => {
  for (const path of ['/..%2f..%2fpackage.json', '/%2e%2e/%2e%2e/package.json', '/.env', '/.git/config', '/nitro.json', '/no-such-page']) {
    const res = await request.get(path)
    expect(res.status(), path).toBe(404)
    expect(res.headers()['content-type'], path).toContain('text/html')
  }
})

test('the published policy allows no inline or third-party script', () => {
  expect(CSP).toContain('default-src \'self\'')
  const scripts = /script-src ([^;]+)/.exec(CSP)![1]!
  expect(scripts).not.toContain('unsafe-inline')
  expect(scripts).not.toContain('unsafe-eval')
  expect(scripts).not.toMatch(/https?:|\*/)
  expect(scripts).toMatch(/'sha256-[A-Za-z0-9+/=]+'/)
  for (const directive of ['object-src \'none\'', 'base-uri \'self\'', 'frame-ancestors \'none\'', 'form-action \'self\'', 'connect-src \'self\'']) {
    expect(CSP).toContain(directive)
  }
  expect(CSP).not.toMatch(/iconify|gstatic|googleapis/)
})

test('build metadata is not published', () => {
  expect(existsSync(`${OUT}/nitro.json`)).toBe(false)
})

test('the whole app works under the published policy, with no violations', async ({ page }) => {
  const problems = watchForProblems(page)
  await page.emulateMedia({ reducedMotion: 'reduce' })

  await page.goto('/')
  await page.getByRole('button', { name: /take a seat/i }).click()
  await expect(page).toHaveURL(/\/wheel/)
  await page.locator('[data-zone="red:"]').click()
  await page.locator('.spin-btn').click()
  await expect(page.locator('.result-pill')).toHaveText(/Won|Lost|No win/, { timeout: 8000 })

  for (const path of ROUTES) {
    await page.goto(path)
    await expect(page.locator('main, [data-page], h1').first()).toBeVisible()
  }
  expect(problems).toEqual([])
})

test('a visit talks to no other server, sets no cookie and registers no worker', async ({ page, context, baseURL }) => {
  const elsewhere: string[] = []
  page.on('request', (r) => {
    const url = new URL(r.url())
    if (url.protocol === 'data:' || url.protocol === 'blob:') return
    if (url.origin !== new URL(baseURL!).origin) elsewhere.push(r.url())
  })
  for (const path of ROUTES) {
    await page.goto(path, { waitUntil: 'networkidle' })
  }
  expect(elsewhere).toEqual([])
  expect(await context.cookies()).toEqual([])
  expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0)
})

test('every icon is drawn from the bundle', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: /take a seat/i }).click()
  await expect(page).toHaveURL(/\/wheel/)
  for (const path of ROUTES) {
    await page.goto(path)
    const icons = page.locator('[class*="i-lucide"], [class*="i-simple-icons"], svg.iconify, span.iconify')
    await expect(icons.first()).toBeVisible()
    // An icon missing from the bundle renders as an empty box with no mask or paths.
    const blank = await icons.evaluateAll(els => els.filter((el) => {
      if (el.tagName.toLowerCase() === 'svg') return el.childElementCount === 0
      const s = getComputedStyle(el)
      const mask = s.maskImage || s.webkitMaskImage
      return (!mask || mask === 'none') && (!s.backgroundImage || s.backgroundImage === 'none')
    }).map(el => el.className.toString()))
    expect(blank, path).toEqual([])
  }
})

test('a tampered session cannot cheat the table or break the page', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    const all = Array.from({ length: 36 }, (_, i) => i + 1)
    localStorage.setItem('roulette-session-v1', JSON.stringify({
      version: 1, presetId: 'american', variant: 'double', evenMoney: 'none', playerName: '<img src=x onerror=alert(1)>',
      bankrollCents: 20000, selectedChipCents: 100, spinHistory: [], bankrollHistory: [],
      sessionStats: { spins: 0, wageredCents: 0, netCents: 0 },
      bets: [{ type: 'straight', numbers: all, stakeCents: 100 }]
    }))
  })
  await page.reload()
  // The forged session is thrown away rather than loaded.
  expect(await page.evaluate(() => localStorage.getItem('roulette-session-v1'))).toBeNull()
  await expect(page.getByRole('button', { name: /take a seat/i })).toBeVisible()
})
