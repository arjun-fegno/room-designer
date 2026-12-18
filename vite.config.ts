import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// `npm run build` writes dist/, which server.ts serves.
// `npm run dev` (live reload while editing) sends /api and /files to the server on :4000 — run `npm start` too.
const server = { target: 'http://127.0.0.1:4000', changeOrigin: false }
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  server: { proxy: { '/api': server, '/files': server } },
})
