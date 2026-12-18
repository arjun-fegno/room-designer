// Checks the limits that protect the AI bill, the lead inbox and the inbox PIN. Run with `npm test`.
import assert from 'node:assert/strict'
import { _resetForTests } from './_lib/limit.ts'

for (const k of ['KV_REST_API_URL', 'UPSTASH_REDIS_REST_URL', 'VERCEL', 'GEMINI_API_KEY', 'GOOGLE_API_KEY', 'GEMINI_IMAGE_API_KEY', 'AI_PHOTO', 'ANTHROPIC_API_KEY']) delete process.env[k]
process.env.NODE_ENV = 'test'
const visitorReq = (url: string, ip: string, init: RequestInit = {}) =>
  new Request(`http://local${url}`, { ...init, headers: { 'x-real-ip': ip, 'content-type': 'application/json', ...(init.headers as object) } })

const { GET: inbox } = await import('./leads.ts')

// Inbox PIN: right PIN opens; wrong PIN refused; 5 wrong tries lock that visitor out, even with the right PIN
process.env.INBOX_PIN = '482913'
_resetForTests()
const open = (ip: string, pin: string) => inbox(visitorReq('/api/leads', ip, { headers: { 'x-inbox-pin': pin } }))
assert.notEqual((await open('1.1.1.1', '482913')).status, 401, 'right PIN opens the inbox')
assert.equal((await open('1.1.1.1', '')).status, 401, 'empty PIN refused')
assert.equal((await open('1.1.1.1', '4829130')).status, 401, 'longer PIN refused')
for (let i = 0; i < 3; i++) assert.equal((await open('1.1.1.1', '000000')).status, 401, 'wrong PIN refused') // 5 wrong tries in all
assert.equal((await open('1.1.1.1', '482913')).status, 429, 'locked after 5 wrong tries, even with the right PIN')
assert.notEqual((await open('2.2.2.2', '482913')).status, 401, 'another visitor is not locked out')

// Site-wide lock: 50 wrong tries from many addresses lock the inbox for everyone
_resetForTests()
for (let i = 0; i < 50; i++) await open(`10.0.${i >> 2}.${i}`, '111111')
assert.equal((await open('3.3.3.3', '482913')).status, 429, 'inbox locks for everyone after 50 wrong tries')

// Live site: a PIN shorter than 6 digits is refused, no PIN at all is refused
_resetForTests()
process.env.VERCEL = '1'; process.env.INBOX_PIN = '1234'
assert.equal((await open('4.4.4.4', '1234')).status, 503, 'short PIN not accepted on the live site')
delete process.env.INBOX_PIN
assert.equal((await open('4.4.4.4', '')).status, 503, 'no PIN set: inbox stays closed on the live site')
delete process.env.VERCEL

// No real AI calls in tests
const realFetch = globalThis.fetch
globalThis.fetch = (async () => new Response(JSON.stringify({ error: { message: 'test' } }), { status: 500 })) as typeof fetch
// Aria and her voice: 60 replies and 80 spoken replies per visitor per 10 minutes
process.env.GEMINI_API_KEY = 'test-key'
const { POST: aria } = await import('./aria.ts')
const { POST: speak } = await import('./speak.ts')
_resetForTests()
const ask = () => aria(visitorReq('/api/aria', '11.1.1.1', { method: 'POST', body: JSON.stringify({ messages: [{ role: 'user', content: 'hi' }] }) }))
for (let i = 0; i < 60; i++) assert.notEqual((await ask()).status, 429, `Aria reply ${i + 1} of 60 allowed`)
assert.equal((await ask()).status, 429, '61st Aria reply in 10 minutes refused')
const say = () => speak(visitorReq('/api/speak', '12.1.1.1', { method: 'POST', body: JSON.stringify({ text: 'Hello' }) }))
for (let i = 0; i < 80; i++) assert.notEqual((await say()).status, 429, `spoken reply ${i + 1} of 80 allowed`)
assert.equal((await say()).status, 429, '81st spoken reply in 10 minutes refused')
globalThis.fetch = realFetch

// Leads: 5 sends per visitor per hour
_resetForTests()
const { POST: send } = await import('./leads.ts')
const lead = (ip: string) => send(visitorReq('/api/leads', ip, { method: 'POST', body: JSON.stringify({ name: 'Test Customer', phone: '9876543210', consent: false }) }))
for (let i = 0; i < 5; i++) assert.equal((await lead('9.9.9.9')).status, 400, 'lead checked normally (no consent here)')
assert.equal((await lead('9.9.9.9')).status, 429, '6th send in an hour refused')
assert.equal((await lead('9.9.9.8')).status, 400, 'another visitor can still send')

console.log('limits ok')
