import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'

// Dev-only endpoint used by `?prerender` to save fallback renders for browsers without WebGL.
const saveRenders = (): Plugin => ({
  name: 'save-renders',
  apply: 'serve',
  configureServer(server) {
    server.middlewares.use('/__save-render', (req, res) => {
      const url = new URL(req.url!, 'http://x')
      let body = ''
      req.on('data', c => (body += c))
      req.on('end', () => {
        const m = 'src/renders-manifest.json'
        // unchanged manifest is not rewritten, so the dev server doesn't reload (and re-run ?prerender) forever
        if (url.searchParams.get('manifest')) { if (!existsSync(m) || readFileSync(m, 'utf8') !== body) writeFileSync(m, body) }
        else {
          const name = url.searchParams.get('name')!.replace(/[^a-z0-9]/g, '')
          mkdirSync('public/renders', { recursive: true })
          writeFileSync(`public/renders/${name}.jpg`, Buffer.from(body.split(',')[1], 'base64'))
        }
        res.end('ok')
      })
    })
  },
})

// Dev-only bridge: serves api/<name>.ts (Web-standard GET/POST exports) at /api/<name>, as Vercel does in production.
const apiFunctions = (): Plugin => ({
  name: 'api-functions',
  apply: 'serve',
  configureServer(server) {
    Object.assign(process.env, loadEnv('development', process.cwd(), '')) // server-only keys from .env.local
    server.middlewares.use('/api', async (req, res) => {
      const name = new URL(req.url!, 'http://x').pathname.replace(/^\/+|\/+$/g, '')
      if (!/^[a-z-]+$/.test(name) || !existsSync(`api/${name}.ts`)) { res.statusCode = 404; res.end('Not found'); return }
      try {
        const mod = await server.ssrLoadModule(`/api/${name}.ts`)
        const handler = mod[req.method ?? 'GET']
        if (!handler) { res.statusCode = 405; res.end('Method not allowed'); return }
        const chunks: Buffer[] = []
        for await (const c of req) chunks.push(c as Buffer)
        const body = chunks.length ? Buffer.concat(chunks) : undefined
        const request = new Request(`http://localhost${req.originalUrl ?? req.url}`, { method: req.method, headers: req.headers as HeadersInit, body: req.method === 'GET' ? undefined : body })
        const response: Response = await handler(request)
        res.statusCode = response.status
        response.headers.forEach((v, k) => res.setHeader(k, v))
        res.end(Buffer.from(await response.arrayBuffer()))
      } catch (e) {
        console.error(e); res.statusCode = 500; res.end('Server error')
      }
    })
  },
})

// relative base: the built app works from any URL path, not only the site root
// `--mode hosted`: one JS file (the hosted page inlines it; it can't load extra chunks)
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react(), tailwindcss(), saveRenders(), apiFunctions()],
  build: mode === 'hosted' ? { outDir: 'dist-hosted', rolldownOptions: { output: { inlineDynamicImports: true } } } : {},
}))
