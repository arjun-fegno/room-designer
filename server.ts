// Interio AI local server: one Node process (Node 25+, no packages needed to run).
//   /            the built app (dist/), cached hard because file names carry a hash
//   /api/<name>  the API handlers in api/<name>.ts (Aria chat, live voice, catalogue, bids, ...)
//   /api/projects  every project, in the local SQLite database (data/interio.db)
//   /files/<x>   photos and uploads, plain files in data/assets
// Start: npm start   (builds the page if needed). Data lives in ./data (or INTERIO_DATA).
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { existsSync, readFileSync, statSync, createReadStream } from 'node:fs'
import { extname, join, normalize } from 'node:path'

process.chdir(import.meta.dirname) // data/, dist/ and .env.local are next to this file
if (existsSync('.env.local')) process.loadEnvFile('.env.local') // Gemini keys stay on the server
process.env.NODE_ENV ??= 'production'

const db = await import('./api/_lib/db.ts')
const PORT = Number(process.env.PORT) || 4000
const HOST = process.env.HOST || '127.0.0.1' // this Mac only; set HOST=0.0.0.0 to open it to the local network
const DIST = join(process.cwd(), 'dist')
const MAX_BODY = 25 * 1024 * 1024
const API = new Set(['aria', 'live', 'catalog', 'bid', 'design-plan', 'leads', 'speak'])

// First run: bring in the admin catalogue from the old project, if it was copied to data/catalog-import.json
const IMPORT = join(db.DATA, 'catalog-import.json')
if (existsSync(IMPORT) && !db.getDocRow('__imported')) {
  for (const [k, v] of Object.entries(JSON.parse(readFileSync(IMPORT, 'utf8')))) db.setDocRow(k, v)
  db.setDocRow('__imported', true)
}

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.ico': 'image/x-icon',
  '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream', '.hdr': 'application/octet-stream',
  '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8',
}

async function body(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = []; let n = 0
  for await (const c of req) { n += (c as Buffer).length; if (n > MAX_BODY) throw Object.assign(new Error('Too large'), { status: 413 }); chunks.push(c as Buffer) }
  return Buffer.concat(chunks)
}
const send = (res: ServerResponse, status: number, data: unknown, headers: Record<string, string> = {}) => {
  const text = typeof data === 'string' ? data : JSON.stringify(data)
  res.writeHead(status, { 'content-type': typeof data === 'string' ? 'text/plain; charset=utf-8' : 'application/json', ...headers }); res.end(text)
}

// A file under root, or null (no ../ escapes)
function fileIn(root: string, path: string): string | null {
  const f = normalize(join(root, decodeURIComponent(path)))
  if (!f.startsWith(root + '/')) return null
  try { return statSync(f).isFile() ? f : null } catch { return null }
}
function sendFile(req: IncomingMessage, res: ServerResponse, f: string, cache: string) {
  const st = statSync(f), etag = `"${st.size.toString(36)}-${st.mtimeMs.toString(36)}"`
  if (req.headers['if-none-match'] === etag) { res.writeHead(304); res.end(); return }
  res.writeHead(200, { 'content-type': TYPES[extname(f).toLowerCase()] ?? 'application/octet-stream', 'content-length': st.size, etag, 'cache-control': cache })
  createReadStream(f).pipe(res)
}

// Projects: the whole list (or 204 when nothing changed since ?rev=), save one, delete one
async function projects(req: IncomingMessage, res: ServerResponse, id: string | undefined) {
  if (req.method === 'GET' && !id) {
    const r = db.rev(), since = Number(new URL(req.url!, 'http://x').searchParams.get('rev') ?? -1)
    if (since === r) { res.writeHead(204, { 'cache-control': 'no-store' }); res.end(); return }
    return send(res, 200, { rev: r, list: db.listProjects() }, { 'cache-control': 'no-store' })
  }
  if (!id || !/^[a-z0-9]{4,40}$/.test(id)) return send(res, 400, { error: 'Bad project id' })
  if (req.method === 'PUT') {
    const p = JSON.parse((await body(req)).toString('utf8'))
    if (!p || p.id !== id) return send(res, 400, { error: 'Project id does not match' })
    db.putProject(p)
    return send(res, 200, { rev: db.rev() })
  }
  if (req.method === 'DELETE') { db.deleteProject(id); return send(res, 200, { rev: db.rev() }) }
  send(res, 405, { error: 'Method not allowed' })
}

// api/<name>.ts handlers take a web Request and return a Response (same as before, now served by this process)
async function api(req: IncomingMessage, res: ServerResponse, name: string) {
  if (!API.has(name)) return send(res, 404, 'Not found')
  const mod = await import(`./api/${name}.ts`)
  const handler = mod[req.method ?? 'GET']
  if (!handler) return send(res, 405, 'Method not allowed')
  const b = req.method === 'GET' || req.method === 'HEAD' ? undefined : await body(req)
  const headers = new Headers()
  for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v)
  headers.set('x-real-ip', req.socket.remoteAddress ?? 'local')
  const r: Response = await handler(new Request(`http://localhost${req.url}`, { method: req.method, headers, body: b }))
  const out: Record<string, string> = {}
  r.headers.forEach((v, k) => { out[k] = v })
  res.writeHead(r.status, out)
  res.end(Buffer.from(await r.arrayBuffer()))
}

createServer(async (req, res) => {
  try {
    const path = new URL(req.url!, 'http://x').pathname
    const pm = /^\/api\/projects(?:\/([^/]+))?\/?$/.exec(path)
    if (pm) return await projects(req, res, pm[1])
    const am = /^\/api\/([a-z-]+)\/?$/.exec(path)
    if (am) return await api(req, res, am[1])
    if (path.startsWith('/files/')) {
      const f = fileIn(db.ASSETS, path.slice(7))
      return f ? sendFile(req, res, f, 'public, max-age=31536000, immutable') : send(res, 404, 'Not found')
    }
    if (!existsSync(join(DIST, 'index.html'))) return send(res, 503, 'The page is not built yet. Run: npm run build')
    const f = path === '/' ? null : fileIn(DIST, path)
    if (f) return sendFile(req, res, f, path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'public, max-age=300')
    sendFile(req, res, join(DIST, 'index.html'), 'no-cache') // hash routes: every page is index.html
  } catch (e) {
    const status = (e as { status?: number }).status ?? 500
    if (status === 500) console.error(e)
    if (!res.headersSent) send(res, status, { error: status === 413 ? 'That is too large' : 'Server error' })
    else res.end()
  }
}).listen(PORT, HOST, () => console.log(`Interio AI on http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}  (data: ${db.DATA})`))
