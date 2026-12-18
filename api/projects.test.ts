// Checks saving, listing and removing customers' homes, both on your own machine (SQLite file)
// and on Vercel (Upstash, here a pretend Upstash inside this test). Run with `npm test`.
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

for (const k of ['KV_REST_API_URL', 'KV_REST_API_TOKEN', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN', 'VERCEL', 'BLOB_READ_WRITE_TOKEN']) delete process.env[k]
process.env.INTERIO_DATA = mkdtempSync(join(tmpdir(), 'projects-'))
const { GET, PUT, DELETE } = await import('./projects.ts')
const store = await import('./_lib/store.ts')
const { _resetForTests } = await import('./_lib/limit.ts')

const at = (q = '') => `http://local/api/projects${q}`
const ME = 'a'.repeat(32), OTHER = 'b'.repeat(32)
const hd = (owner: string | null, pin?: string): Record<string, string> => ({ 'x-real-ip': '1.1.1.1', ...(owner ? { 'x-owner': owner } : {}), ...(pin ? { 'x-admin-pin': pin } : {}) })
const put = (id: string, body: unknown, h = hd(ME)) => PUT(new Request(at(`?id=${id}`), { method: 'PUT', headers: h, body: typeof body === 'string' ? body : JSON.stringify(body) }))
const del = (id: string, h = hd(ME)) => DELETE(new Request(at(`?id=${id}`), { method: 'DELETE', headers: h }))
const list = async (rev = -1, h = hd(ME)) => { const r = await GET(new Request(at(`?rev=${rev}`), { headers: h })); return { status: r.status, body: r.status === 200 ? await r.json() as { rev: number; list: { id: string; name: string; _owner?: string }[] } : null } }
const home = (id: string, name: string, updatedAt: number) => ({ id, name, kind: 'ai', createdAt: 1, updatedAt })

async function checks(where: string) {
  _resetForTests()
  const start = (await list()).body!
  // Saving a home: it appears in the list and the revision moves on
  let r = await put('haaaa1', home('haaaa1', 'First home', 1000))
  assert.equal(r.status, 200, `${where}: first home saved`)
  const rev1 = (await r.json()).rev
  assert.ok(rev1 > start.rev, `${where}: revision moves on after a save`)
  await put('hbbbb2', home('hbbbb2', 'Second home', 2000))
  let l = (await list()).body!
  assert.deepEqual(l.list.map(p => p.id), ['hbbbb2', 'haaaa1'], `${where}: newest home first`)
  // Nothing changed since the page last looked: no list sent again
  assert.equal((await list(l.rev)).status, 204, `${where}: unchanged list is not sent again`)
  // Saving again replaces the home, never duplicates it
  await put('haaaa1', home('haaaa1', 'First home renamed', 3000))
  l = (await list()).body!
  assert.equal(l.list.length, 2, `${where}: saving twice keeps one copy`)
  assert.equal(l.list[0].name, 'First home renamed', `${where}: latest save wins`)
  // Refusals: bad name, a save meant for another home, broken or empty data
  assert.equal((await put('../x', home('../x', 'x', 1))).status, 400, `${where}: bad home name refused`)
  assert.equal((await put('ab', home('ab', 'x', 1))).status, 400, `${where}: too-short home name refused`)
  assert.equal((await put('hcccc3', home('hdddd4', 'x', 1))).status, 400, `${where}: save for a different home refused`)
  assert.equal((await put('hcccc3', '{broken')).status, 400, `${where}: broken data refused`)
  assert.equal((await put('hcccc3', 'null')).status, 400, `${where}: empty save refused`)
  assert.equal((await put('hcccc3', JSON.stringify({ ...home('hcccc3', 'x', 1), pad: 'x'.repeat(4_100_000) }))).status, 413, `${where}: over-size save refused`)
  assert.equal((await list()).body!.list.length, 2, `${where}: refused saves leave the list as it was`)
  // Removing a home, and removing it again
  r = await del('hbbbb2')
  assert.equal(r.status, 200, `${where}: home removed`)
  assert.deepEqual((await list()).body!.list.map(p => p.id), ['haaaa1'], `${where}: removed home is gone`)
  assert.equal((await del('hbbbb2')).status, 200, `${where}: removing twice is harmless`)
  assert.equal((await del('../x')).status, 400, `${where}: removing with a bad name refused`)
  // Another customer's browser: sees none of my homes and cannot change or remove them
  await put('hmine5', home('hmine5', 'My home', 4000))
  assert.deepEqual((await list(-1, hd(OTHER))).body!.list, [], `${where}: another customer sees none of my homes`)
  r = await put('hmine5', home('hmine5', 'Taken over', 5000), hd(OTHER))
  assert.equal(r.status, 403, `${where}: another customer cannot change my home`)
  assert.equal((await r.json()).error, 'This home belongs to someone else')
  assert.equal((await del('hmine5', hd(OTHER))).status, 403, `${where}: another customer cannot remove my home`)
  assert.equal((await list()).body!.list.find(p => p.id === 'hmine5')!.name, 'My home', `${where}: my home unchanged after their tries`)
  assert.ok((await list()).body!.list.every(p => !('_owner' in p)), `${where}: owner fingerprint never sent to the page`)
  // A save cannot hand a home to someone else by sending its own owner field
  await put('hmine5', { ...home('hmine5', 'My home', 4000), _owner: 'x' })
  assert.equal((await list()).body!.list.find(p => p.id === 'hmine5')?.name, 'My home', `${where}: owner field in a save is ignored`)
  // No key, or a malformed key: refused
  assert.equal((await list(-1, hd(null))).status, 400, `${where}: list without a key refused`)
  assert.equal((await list(-1, hd('short'))).status, 400, `${where}: malformed key refused`)
  assert.equal((await put('hnew66', home('hnew66', 'x', 1), hd(null))).status, 400, `${where}: save without a key refused`)
  // Showroom staff: see every home, edit one and it stays the customer's
  const all = (await list(-1, hd(OTHER, PIN))).body!.list.map(p => p.id).sort()
  assert.deepEqual(all, ['haaaa1', 'hmine5'], `${where}: staff see every home`)
  assert.equal((await put('hmine5', home('hmine5', 'Staff note', 6000), hd(OTHER, PIN))).status, 200, `${where}: staff can update a home`)
  assert.equal((await list()).body!.list.find(p => p.id === 'hmine5')?.name, 'Staff note', `${where}: staff edit stays with the customer`)
  assert.deepEqual((await list(-1, hd(OTHER))).body!.list, [], `${where}: staff edit did not give the home to staff`)
  assert.equal((await list(-1, hd(OTHER, 'wrong1'))).status, 401, `${where}: wrong staff PIN refused`)
  _resetForTests()
  await del('hmine5')
  // Catalogue and leads use the same store
  await store.setDoc('paints', [{ id: 'p1' }])
  assert.deepEqual(await store.getDoc('paints'), [{ id: 'p1' }], `${where}: catalogue saved`)
  assert.equal(await store.getDoc('nothing-here'), null, `${where}: missing catalogue is empty`)
  await store.addLead({ name: 'A' }); await store.addLead({ name: 'B' })
  assert.deepEqual(await store.listLeads(1), [{ name: 'B' }], `${where}: newest lead first`)
  // Too many saves from one visitor
  _resetForTests()
  for (let i = 0; i < 600; i++) await put('haaaa1', home('haaaa1', 'x', 1))
  assert.equal((await put('haaaa1', home('haaaa1', 'x', 1))).status, 429, `${where}: save flood stopped`)
  _resetForTests()
}

// 1. Own machine: the SQLite file (staff PIN 0000 off Vercel)
let PIN = '0000'
await checks('own machine')

// 2. Vercel: Upstash. A pretend Upstash answering the same REST calls.
const kv = new Map<string, unknown>()
const run = (c: (string | number)[]): unknown => {
  const [cmd, k, ...a] = c.map(String)
  const h = () => (kv.get(k) as Map<string, string> | undefined) ?? (kv.set(k, new Map()), kv.get(k) as Map<string, string>)
  const l = () => (kv.get(k) as string[] | undefined) ?? (kv.set(k, []), kv.get(k) as string[])
  switch (cmd) {
    case 'GET': return kv.get(k) ?? null
    case 'SET': kv.set(k, a[0]); return 'OK'
    case 'INCR': { const n = Number(kv.get(k) ?? 0) + 1; kv.set(k, String(n)); return n }
    case 'EXPIRE': return 1
    case 'HSET': h().set(a[0], a[1]); return 1
    case 'HGET': return h().get(a[0]) ?? null
    case 'HDEL': return h().delete(a[0]) ? 1 : 0
    case 'HVALS': return [...h().values()]
    case 'LPUSH': l().unshift(a[0]); return l().length
    case 'LTRIM': kv.set(k, l().slice(Number(a[0]), Number(a[1]) + 1)); return 'OK'
    case 'LRANGE': return l().slice(Number(a[0]), Number(a[1]) + 1)
  }
  throw new Error(`pretend Upstash does not know ${cmd}`)
}
let calls = 0
globalThis.fetch = (async (url: string, init: RequestInit) => {
  calls++
  assert.equal((init.headers as Record<string, string>).authorization, 'Bearer secret', 'Upstash gets the token')
  const body = JSON.parse(String(init.body))
  const out = String(url).endsWith('/pipeline') ? body.map((c: string[]) => ({ result: run(c) })) : { result: run(body) }
  return new Response(JSON.stringify(out))
}) as typeof fetch
process.env.KV_REST_API_URL = 'https://kv.test'; process.env.KV_REST_API_TOKEN = 'secret'; process.env.VERCEL = '1'
process.env.ADMIN_PIN = PIN = '482915'
await checks('Vercel')
assert.ok(calls > 0, 'Vercel: everything went to Upstash')
assert.ok((kv.get('interio:projects') as Map<string, string>).has('haaaa1'), 'Vercel: home kept in Upstash')

// Photos stay inside the home when no Blob store is set up
const photo = `data:image/jpeg;base64,${'A'.repeat(2000)}`
assert.equal(await store.savePhotos(photo), photo, 'no Blob store: photo kept inline')
assert.equal(await store.savePhotos('https://x/y.jpg'), 'https://x/y.jpg', 'photo links left alone')

// 3. Vercel with no Upstash: refuse clearly, never touch the disk
delete process.env.KV_REST_API_URL; delete process.env.KV_REST_API_TOKEN
let r = await GET(new Request(at()))
assert.equal(r.status, 503, 'Vercel without storage: list refused')
assert.equal((await r.json()).error, 'Storage is not set up yet')
assert.equal((await put('haaaa1', home('haaaa1', 'x', 1))).status, 503, 'Vercel without storage: save refused')
assert.equal((await del('haaaa1')).status, 503, 'Vercel without storage: remove refused')

console.log('projects ok')
