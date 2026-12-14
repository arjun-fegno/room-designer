import { defineConfig, type Plugin } from 'vite'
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

// relative base: the built app works from any URL path, not only the site root
// `--mode hosted`: one JS file (the hosted page inlines it; it can't load extra chunks)
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react(), tailwindcss(), saveRenders()],
  build: mode === 'hosted' ? { outDir: 'dist-hosted', rolldownOptions: { output: { inlineDynamicImports: true } } } : {},
}))
