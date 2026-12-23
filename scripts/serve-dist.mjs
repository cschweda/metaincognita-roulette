// Serves the generated site the way the host does: static files, a 404 for
// anything else, and the same response headers (the generated _headers file,
// with the Content-Security-Policy, plus those in netlify.toml). Used by `pnpm preview` and by the browser tests,
// so they exercise the policy that is actually published.
import { createServer } from 'node:http'
import { readFileSync, existsSync, statSync } from 'node:fs'
import { join, normalize, extname, sep } from 'node:path'
import { OUT_DIR as DIST } from './out-dir.mjs'

const PORT = Number(process.env.PORT ?? 3000)
const HOST = process.env.HOST ?? 'localhost'

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.ico': 'image/x-icon',
  '.m4a': 'audio/mp4'
}

// The site-wide (`/*`) headers the host sends: the generated _headers file
// (cache rules and the Content-Security-Policy) plus those set in netlify.toml.
function siteHeaders() {
  const out = {}
  let applies = false
  for (const line of readFileSync(join(DIST, '_headers'), 'utf8').split('\n')) {
    if (line.trim() === '' || line.startsWith('#')) continue
    if (!/^\s/.test(line)) {
      applies = line.trim() === '/*'
      continue
    }
    const i = line.indexOf(':')
    if (applies && i > 0) out[line.slice(0, i).trim()] = line.slice(i + 1).trim()
  }
  const toml = readFileSync(new URL('../netlify.toml', import.meta.url), 'utf8')
  const values = toml.slice(toml.indexOf('[headers.values]'))
  for (const m of values.matchAll(/^\s*([A-Za-z-]+)\s*=\s*"(.*)"\s*$/gm)) out[m[1]] = m[2]
  return out
}

const HEADERS = siteHeaders()
// Never serve the site without its policy: that would be testing something that is not published.
if (!HEADERS['Content-Security-Policy']) {
  throw new Error('serve-dist: no Content-Security-Policy in the generated _headers — run `pnpm generate` first')
}

function resolve(urlPath) {
  const path = normalize(join(DIST, decodeURIComponent(urlPath)))
  if (path !== DIST.slice(0, -1) && !path.startsWith(DIST.endsWith(sep) ? DIST : DIST + sep)) return null // outside dist
  if (existsSync(path) && statSync(path).isFile()) return path
  const index = join(path, 'index.html')
  return existsSync(index) ? index : null
}

createServer((req, res) => {
  let file = null
  try {
    file = resolve(new URL(req.url, 'http://x').pathname)
  } catch {
    // malformed URL — treated as not found
  }
  // Like the host: a path that is not a file or a generated route is a 404.
  const status = file ? 200 : 404
  file ??= join(DIST, '404.html')
  res.writeHead(status, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', ...HEADERS })
  res.end(readFileSync(file))
}).listen(PORT, HOST, () => console.log(`${DIST} served at http://${HOST}:${PORT}/`))
