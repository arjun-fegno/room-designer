// Limits per visitor so strangers can't run up the AI bill, flood the inbox with fake leads or guess the inbox PIN.
// Counts live in the lead store's Redis when it is set up (shared by all server copies), else in this server's memory.
import { HttpError } from './http.ts'

const URL_ = () => process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL
const TOKEN = () => process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN
const memory = new Map<string, { n: number; until: number }>()

// Vercel sets x-real-ip to the visitor's address; the first x-forwarded-for entry is the fallback.
export const visitor = (req: Request) =>
  req.headers.get('x-real-ip') || req.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'unknown'

// Adds one to the count for `key` in the current window and returns the new count.
export async function hit(key: string, windowSec: number): Promise<number> {
  const k = `limit:${key}`
  if (URL_() && TOKEN()) {
    const r = await fetch(`${URL_()}/pipeline`, {
      method: 'POST',
      headers: { authorization: `Bearer ${TOKEN()}`, 'content-type': 'application/json' },
      body: JSON.stringify([['INCR', k], ['EXPIRE', k, windowSec, 'NX']]),
    })
    if (r.ok) return Number(((await r.json()) as { result: number }[])[0].result)
    // store unreachable: fall through to memory rather than locking everyone out
  }
  const now = Date.now(), e = memory.get(k)
  if (!e || e.until <= now) { memory.set(k, { n: 1, until: now + windowSec * 1000 }); return 1 }
  return ++e.n
}

export async function count(key: string): Promise<number> {
  const k = `limit:${key}`
  if (URL_() && TOKEN()) {
    const r = await fetch(URL_()!, { method: 'POST', headers: { authorization: `Bearer ${TOKEN()}`, 'content-type': 'application/json' }, body: JSON.stringify(['GET', k]) })
    if (r.ok) return Number(((await r.json()) as { result: string | null }).result ?? 0)
  }
  const e = memory.get(k)
  return e && e.until > Date.now() ? e.n : 0
}

// Refuses the request once this visitor has used up `max` in the window.
export async function limit(req: Request, name: string, max: number, windowSec: number, message: string) {
  if ((await hit(`${name}:${visitor(req)}`, windowSec)) > max) throw new HttpError(429, message)
}

export const _resetForTests = () => memory.clear()
