// Serves the generated site the way the host does: static files, the
// single-page fallback, and the headers from dist/_headers (including the
// Content-Security-Policy). Used by `pnpm preview` and by the browser tests,
// so they exercise the policy that is actually published.
import { createServer } from 'node:http'
import { readFileSync, existsSync, statSync } from 'node:fs'
import { join, normalize, extname, sep } from 'node:path'
import { OUT_DIR as DIST } from './out-dir.mjs'

const PORT = Number(process.env.PORT ?? 3000)
const HOST = process.env.HOST ?? 'localhost'

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.ico': 'image/x-icon'
}

// The site-wide (`/*`) rules of dist/_headers.
function siteHeaders() {
  const out = {}
  const text = existsSync(join(DIST, '_headers')) ? readFileSync(join(DIST, '_headers'), 'utf8') : ''
  let applies = false
  for (const line of text.split('\n')) {
    if (line.trim() === '') continue
    if (!/^\s/.test(line)) {
      applies = line.trim() === '/*'
      continue
    }
    const i = line.indexOf(':')
    if (applies && i > 0) out[line.slice(0, i).trim()] = line.slice(i + 1).trim()
  }
  return out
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
    // malformed URL — falls through to the app shell
  }
  file ??= join(DIST, 'index.html') // single-page fallback
  res.writeHead(200, {
    'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
    'x-content-type-options': 'nosniff',
    ...siteHeaders()
  })
  res.end(readFileSync(file))
}).listen(PORT, HOST, () => console.log(`${DIST} served at http://${HOST}:${PORT}/`))
