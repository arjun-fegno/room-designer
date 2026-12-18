// Checks what the video call may send to Aria: camera pictures from the customer only, one at a time, real images only.
import assert from 'node:assert/strict'
import { _resetForTests } from './_lib/limit.ts'

for (const k of ['KV_REST_API_URL', 'UPSTASH_REDIS_REST_URL', 'VERCEL', 'ANTHROPIC_API_KEY']) delete process.env[k]
process.env.GEMINI_API_KEY = 'test-key'

// stand-in for Gemini: remembers what was sent, answers with one line of text
let sent: { input?: { type: string; content?: { type: string; data?: string; mime_type?: string; text?: string }[] }[] } | null = null
globalThis.fetch = (async (_url: string, init: RequestInit) => {
  sent = JSON.parse(String(init.body))
  return new Response(JSON.stringify({ id: 'int-1', status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text: 'Nice light in here.' }] }] }), { status: 200 })
}) as typeof fetch

const { POST: aria } = await import('./aria.ts')
const JPEG = '/9j/4AAQSkZJRgABAQAAAQABAAD'
const picture = (media_type = 'image/jpeg', data: unknown = JPEG) => ({ type: 'image', source: { type: 'base64', media_type, data } })
const ask = (messages: unknown[]) => { _resetForTests(); sent = null; return aria(new Request('http://local/api/aria', { method: 'POST', headers: { 'content-type': 'application/json', 'x-real-ip': '1.2.3.4' }, body: JSON.stringify({ messages }) })) }
const user = (...content: unknown[]) => ({ role: 'user', content })
const text = (t: string) => ({ type: 'text', text: t })

// happy path: one picture with the question reaches Gemini as an image, with the words
let r = await ask([user(text('Look at my bathroom'), picture())])
assert.equal(r.status, 200, 'one camera picture is accepted')
const content = sent!.input![0].content!
assert.deepEqual(content.find(c => c.type === 'image'), { type: 'image', data: JPEG, mime_type: 'image/jpeg' }, 'picture is passed on to Gemini')
assert.equal(content.find(c => c.type === 'text')?.text, 'Look at my bathroom', 'the question goes with it')
for (const t of ['image/png', 'image/webp']) assert.equal((await ask([user(text('hi'), picture(t))])).status, 200, `${t} accepted`)

// a question without a picture still works
assert.equal((await ask([user(text('Make it warmer'))])).status, 200, 'no picture is fine')
assert.equal(sent!.input![0].content!.some(c => c.type === 'image'), false, 'nothing extra is sent')

// refusals, each before anything reaches Gemini
const refused = async (messages: unknown[], why: string) => {
  const res = await ask(messages)
  assert.equal(res.status, 400, why)
  assert.equal(sent, null, `${why}: nothing sent to Gemini`)
  return (await res.json()).error as string
}
assert.equal(await refused([user(text('hi'), picture(), picture())], 'two pictures in one message'), 'Show Aria one camera picture at a time')
await refused([user(text('a'), picture()), { role: 'assistant', content: [text('ok')] }, user(text('b'), picture())], 'pictures in two messages')
await refused([user(text('hi')), { role: 'assistant', content: [picture()] }], "a picture in Aria's own turn")
assert.equal(await refused([user(text('hi'), picture('image/gif'))], 'GIF'), 'The camera picture could not be read. Please try again.')
await refused([user(text('hi'), picture('text/html'))], 'not a picture at all')
await refused([user(text('hi'), picture('image/jpeg', 'not base64!'))], 'broken picture data')
await refused([user(text('hi'), picture('image/jpeg', ''))], 'empty picture')
await refused([user(text('hi'), picture('image/jpeg', 12345))], 'picture data that is a number')
await refused([user(text('hi'), { type: 'image', source: { type: 'url', media_type: 'image/jpeg', data: 'http://evil.example/x.jpg' } })], 'a link instead of a picture')

// too big: the whole request is capped
const big = await ask([user(text('hi'), picture('image/jpeg', 'A'.repeat(500_000)))])
assert.equal(big.status, 413, 'an oversized picture is refused')

// Which Aria: mode "house" gets the whole-home tools and instructions, anything else the bathroom ones
const toolNames = () => ((sent as unknown as { tools: { name: string }[] }).tools ?? []).map(t => t.name)
const sys = () => (sent as unknown as { system_instruction: string }).system_instruction
const askMode = (mode: unknown) => { _resetForTests(); sent = null; return aria(new Request('http://local/api/aria', { method: 'POST', headers: { 'content-type': 'application/json', 'x-real-ip': '1.2.3.4' }, body: JSON.stringify({ messages: [user(text('hi'))], mode }) })) }
assert.equal((await askMode('house')).status, 200)
assert.ok(toolNames().includes('choose_plan') && !toolNames().includes('redesign_room') && /plan a new home/.test(sys()), 'house mode: whole-home tools and instructions')
for (const m of [undefined, 'bath', 'admin', 42]) {
  await askMode(m)
  assert.ok(toolNames().includes('redesign_room') && !toolNames().includes('choose_plan'), `mode ${String(m)}: bathroom Aria`)
}

// Gemini overloaded (503): tried again three times, then the fallback model, then a clear 'busy' (429, Aria stays online)
const realFetch = globalThis.fetch
let calls = 0
const answer = (statuses: number[]) => { calls = 0; globalThis.fetch = (async () => { const st = statuses[Math.min(calls++, statuses.length - 1)]; return st === 200 ? new Response(JSON.stringify({ id: 'i', status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text: 'ok' }] }] }), { status: 200 }) : new Response(JSON.stringify({ error: { message: 'busy' } }), { status: st }) }) as typeof fetch }
answer([503, 200]); assert.equal((await askMode('house')).status, 200, 'recovers after one busy reply'); assert.equal(calls, 2)
answer([503, 503, 503, 503, 503]); assert.equal((await askMode('house')).status, 429, 'busy after retries and the fallback model'); assert.equal(calls, 5)
answer([503, 503, 503, 503, 200]); assert.equal((await askMode('house')).status, 200, 'fallback model answers'); assert.equal(calls, 5)
answer([500]); assert.equal((await askMode('house')).status, 502, 'a server error is not retried'); assert.equal(calls, 1)
globalThis.fetch = realFetch

console.log('aria pictures ok')
