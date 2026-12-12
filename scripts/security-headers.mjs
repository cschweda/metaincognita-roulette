// Runs after `nuxt generate`. Writes the Content-Security-Policy for the built
// site into dist/_headers, allowing each inline script by its hash instead of
// allowing every inline script, and removes build metadata from the publish
// directory. The build fails if anything here cannot be done: a site published
// without its policy is worse than a failed deploy.
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, rmSync, statSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { OUT_DIR as DIST } from './out-dir.mjs'

function htmlFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return name === '_nuxt' || name === '_fonts' ? [] : htmlFiles(path)
    return name.endsWith('.html') ? [path] : []
  })
}

// `type` values the policy applies to: modules, import maps and every JavaScript MIME type.
const EXECUTABLE = /^(module|importmap|(text|application)\/(x-)?(java|ecma)script|text\/javascript1\.[0-5]|text\/(jscript|livescript))$/i

const files = htmlFiles(DIST)
if (files.length === 0) throw new Error('security-headers: no HTML found in the output directory — run `nuxt generate` first')

// Every inline script the policy has to allow.
const hashes = new Set()
for (const file of files) {
  const html = readFileSync(file, 'utf8')
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
    const [, attrs, body] = m
    if (/\bsrc\s*=/.test(attrs) || body === '') continue
    const type = /\btype\s*=\s*["']?([^"'\s>]+)/.exec(attrs)?.[1]
    // Import maps are governed by script-src too; JSON data blocks are not.
    if (type && !EXECUTABLE.test(type)) continue
    hashes.add(`'sha256-${createHash('sha256').update(body).digest('base64')}'`)
  }
}
if (hashes.size === 0) throw new Error('security-headers: found no inline scripts to hash — the page template has changed')

export const csp = [
  `default-src 'self'`,
  `script-src 'self' ${[...hashes].sort().join(' ')}`,
  // Component libraries position things with style attributes, which cannot be hashed.
  `style-src 'self' 'unsafe-inline'`,
  `img-src 'self' data:`,
  `font-src 'self'`,
  `connect-src 'self'`,
  `object-src 'none'`,
  `base-uri 'self'`,
  `form-action 'self'`,
  `frame-ancestors 'none'`,
  `upgrade-insecure-requests`
].join('; ')

// Replace our own block if the build reused its output, so the file never holds two policies.
const MARK = '# security-headers.mjs'
const headers = join(DIST, '_headers')
const existing = existsSync(headers) ? readFileSync(headers, 'utf8').split(MARK)[0].trimEnd() : ''
if (existing.includes('Content-Security-Policy')) {
  throw new Error('security-headers: dist/_headers has a policy this script did not write')
}
writeFileSync(headers, `${existing}\n${MARK}\n/*\n  Content-Security-Policy: ${csp}\n`)

// Build metadata (framework and server versions) has no business being served.
rmSync(join(DIST, 'nitro.json'), { force: true })

console.log(`security-headers: policy written for ${files.length} pages, ${hashes.size} inline script hashes`)
