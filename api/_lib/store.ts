// Where projects, the admin catalogue and leads are kept.
// On Vercel: Upstash Redis (KV_REST_API_URL/TOKEN), and photos in Vercel Blob (BLOB_READ_WRITE_TOKEN).
// Running on your own machine (npm start, tests): the SQLite file in data/ (db.ts).
import { createHash } from 'node:crypto'

const URL_ = () => process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL
const TOKEN = () => process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN
const hosted = () => !!(URL_() && TOKEN())
const local = () => import('./db.ts') // only loaded off Vercel: it needs a writable disk
const K = 'interio:'
const MAX_PROJECTS = 200

// Vercel without Upstash has nowhere to keep anything
export const storeConfigured = () => hosted() || !process.env.VERCEL

async function redis(...cmds: (string | number)[][]): Promise<unknown[]> {
  const r = await fetch(`${URL_()}/pipeline`, { method: 'POST', headers: { authorization: `Bearer ${TOKEN()}`, 'content-type': 'application/json' }, body: JSON.stringify(cmds) })
  if (!r.ok) throw new Error(`Storage error ${r.status}`)
  const out = (await r.json()) as { result?: unknown; error?: string }[]
  const bad = out.find(x => x.error)
  if (bad) throw new Error(`Storage error: ${bad.error}`)
  return out.map(x => x.result)
}

// Photos sent inline (data:image/...;base64) go to Vercel Blob; the JSON keeps the photo's link.
// Without a Blob store they stay inline, which still works but makes every save bigger.
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' }
export async function savePhotos(v: unknown): Promise<unknown> {
  if (typeof v === 'string') {
    const m = /^data:(image\/[a-z]+);base64,(.+)$/s.exec(v)
    if (!m || !EXT[m[1]] || v.length < 1500 || !process.env.BLOB_READ_WRITE_TOKEN) return v
    const bytes = Buffer.from(m[2], 'base64')
    const path = `files/${createHash('sha256').update(bytes).digest('hex').slice(0, 24)}.${EXT[m[1]]}`
    const { head, put } = await import('@vercel/blob')
    try { return (await head(path)).url } catch { /* not uploaded yet */ }
    return (await put(path, bytes, { access: 'public', contentType: m[1], addRandomSuffix: false, allowOverwrite: true })).url
  }
  if (Array.isArray(v)) return Promise.all(v.map(savePhotos))
  if (v && typeof v === 'object') return Object.fromEntries(await Promise.all(Object.entries(v).map(async ([k, x]) => [k, await savePhotos(x)])))
  return v
}

export async function addLead(lead: object) {
  if (!hosted()) return void (await local()).addLeadRow(lead)
  await redis(['LPUSH', `${K}leads`, JSON.stringify(lead)], ['LTRIM', `${K}leads`, 0, 4999])
}
export async function listLeads(limit = 300): Promise<unknown[]> {
  if (!hosted()) return (await local()).listLeadRows(limit)
  return ((await redis(['LRANGE', `${K}leads`, 0, limit - 1]))[0] as string[]).map(s => JSON.parse(s))
}

export async function getDoc<T>(name: string): Promise<T | null> {
  if (!hosted()) return ((await local()).getDocRow(name) as T) ?? null
  const s = (await redis(['GET', `${K}doc:${name}`]))[0] as string | null
  return s ? JSON.parse(s) : null
}
export async function setDoc(name: string, value: unknown) {
  if (!hosted()) return void (await local()).setDocRow(name, value)
  await redis(['SET', `${K}doc:${name}`, JSON.stringify(await savePhotos(value))])
}

// Projects: every change bumps the revision, so open pages (owner, contractor, admin) know to refresh
export async function projectsRev(): Promise<number> {
  if (!hosted()) return (await local()).rev()
  return Number((await redis(['GET', `${K}rev`]))[0] ?? 0)
}
export async function listProjects(): Promise<unknown[]> {
  if (!hosted()) return (await local()).listProjects()
  const all = ((await redis(['HVALS', `${K}projects`]))[0] as string[]).map(s => JSON.parse(s) as { updatedAt?: number })
  return all.sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0)).slice(0, MAX_PROJECTS)
}
export async function getProject(id: string): Promise<unknown> {
  if (!hosted()) return (await local()).getProjectRow(id)
  const s = (await redis(['HGET', `${K}projects`, id]))[0] as string | null
  return s ? JSON.parse(s) : null
}
export async function putProject(p: { id: string; updatedAt?: number }): Promise<number> {
  if (!hosted()) { const db = await local(); db.putProject(p); return db.rev() }
  const clean = await savePhotos(p)
  return Number((await redis(['HSET', `${K}projects`, p.id, JSON.stringify(clean)], ['INCR', `${K}rev`]))[1])
}
export async function deleteProject(id: string): Promise<number> {
  if (!hosted()) { const db = await local(); db.deleteProject(id); return db.rev() }
  return Number((await redis(['HDEL', `${K}projects`, id], ['INCR', `${K}rev`]))[1])
}
