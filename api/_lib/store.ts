// Lead storage. Production: Upstash Redis via its REST API (Vercel Marketplace sets the env vars).
// Local dev without Redis: a JSON file in the project (git-ignored). Production without Redis: not configured.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'

const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN
const KEY = 'room-designer:leads'
const DEV_FILE = '.leads.dev.json'
const isDev = process.env.NODE_ENV !== 'production' && !process.env.VERCEL

export const storeConfigured = () => !!(URL_ && TOKEN) || isDev

async function redis(cmd: (string | number)[]) {
  const r = await fetch(URL_!, { method: 'POST', headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' }, body: JSON.stringify(cmd) })
  if (!r.ok) throw new Error(`Lead store error ${r.status}`)
  return (await r.json()).result
}

const readDev = (): unknown[] => (existsSync(DEV_FILE) ? JSON.parse(readFileSync(DEV_FILE, 'utf8')) : [])

export async function addLead(lead: object) {
  if (URL_ && TOKEN) { await redis(['LPUSH', KEY, JSON.stringify(lead)]); await redis(['LTRIM', KEY, 0, 4999]); return }
  writeFileSync(DEV_FILE, JSON.stringify([lead, ...readDev()].slice(0, 5000), null, 1))
}

export async function listLeads(limit = 300): Promise<unknown[]> {
  if (URL_ && TOKEN) return ((await redis(['LRANGE', KEY, 0, limit - 1])) as string[]).map(s => JSON.parse(s))
  return readDev().slice(0, limit)
}
