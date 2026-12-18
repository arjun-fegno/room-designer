// One local SQLite file holds everything: projects, admin catalogue (plots, contractors, ...) and leads.
// Photos and other uploads are not kept inside it: they go to data/assets as files (see saveAssets).
import { DatabaseSync } from 'node:sqlite'
import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'

export const DATA = process.env.INTERIO_DATA || join(process.cwd(), 'data')
export const ASSETS = join(DATA, 'assets')
mkdirSync(ASSETS, { recursive: true })

export const db = new DatabaseSync(join(DATA, 'interio.db'))
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = NORMAL;
  CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY, data TEXT NOT NULL, updated INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS docs (name TEXT PRIMARY KEY, data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS leads (id INTEGER PRIMARY KEY AUTOINCREMENT, data TEXT NOT NULL, at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v INTEGER NOT NULL);
`)

// Every change to projects bumps the revision, so open pages (owner, contractor, admin) know to refresh
export const rev = (): number => (db.prepare('SELECT v FROM meta WHERE k = ?').get('rev') as { v: number } | undefined)?.v ?? 0
const bump = () => db.prepare("INSERT INTO meta (k, v) VALUES ('rev', 1) ON CONFLICT(k) DO UPDATE SET v = v + 1").run()

// Inline images (data:image/...;base64) become files in data/assets; the JSON keeps a short /files/<hash> link
const MIME: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg' }
export function saveAssets(v: unknown): unknown {
  if (typeof v === 'string') {
    const m = /^data:(image\/[a-z+]+);base64,(.+)$/s.exec(v)
    if (!m || !MIME[m[1]] || v.length < 1500) return v
    const bytes = Buffer.from(m[2], 'base64')
    const name = `${createHash('sha256').update(bytes).digest('hex').slice(0, 24)}.${MIME[m[1]]}`
    const file = join(ASSETS, name)
    if (!existsSync(file)) writeFileSync(file, bytes)
    return `/files/${name}`
  }
  if (Array.isArray(v)) return v.map(saveAssets)
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, saveAssets(x)]))
  return v
}

export const listProjects = () => (db.prepare('SELECT data FROM projects ORDER BY updated DESC LIMIT 200').all() as { data: string }[]).map(r => JSON.parse(r.data))
export function putProject(p: { id: string; updatedAt?: number }) {
  const clean = saveAssets(p) as { id: string; updatedAt?: number }
  db.prepare('INSERT INTO projects (id, data, updated) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated = excluded.updated')
    .run(clean.id, JSON.stringify(clean), clean.updatedAt ?? Date.now())
  bump()
}
export function getProjectRow(id: string): unknown {
  const r = db.prepare('SELECT data FROM projects WHERE id = ?').get(id) as { data: string } | undefined
  return r ? JSON.parse(r.data) : null
}
export function deleteProject(id: string) { db.prepare('DELETE FROM projects WHERE id = ?').run(id); bump() }

export function getDocRow(name: string): unknown {
  const r = db.prepare('SELECT data FROM docs WHERE name = ?').get(name) as { data: string } | undefined
  return r ? JSON.parse(r.data) : null
}
export const setDocRow = (name: string, value: unknown) =>
  db.prepare('INSERT INTO docs (name, data) VALUES (?, ?) ON CONFLICT(name) DO UPDATE SET data = excluded.data').run(name, JSON.stringify(saveAssets(value)))

export const addLeadRow = (lead: object) => db.prepare('INSERT INTO leads (data, at) VALUES (?, ?)').run(JSON.stringify(lead), Date.now())
export const listLeadRows = (limit: number) => (db.prepare('SELECT data FROM leads ORDER BY id DESC LIMIT ?').all(limit) as { data: string }[]).map(r => JSON.parse(r.data))
