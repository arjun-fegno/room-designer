// Checks whole-home quotes sent to the showroom: the server rebuilds the plan and prices it itself. Run with `npm test`.
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { inCategory } from '../src/lib/catalogue.ts'
import { houseTotals, planFor } from '../src/house/house.ts'
import { _resetForTests } from './_lib/limit.ts'

for (const k of ['KV_REST_API_URL', 'UPSTASH_REDIS_REST_URL', 'VERCEL']) delete process.env[k]
process.chdir(mkdtempSync(join(tmpdir(), 'leads-'))) // the dev lead file goes to a throwaway folder, not the project
const { POST } = await import('./leads.ts')
const { listLeads } = await import('./_lib/store.ts')

const tile = inCategory('floorTile')[0], wc = inCategory('toilet')[0], tap = inCategory('kitchenFaucet')[0]
const customer = { name: 'Test Customer', phone: '9876543210', consent: true, source: 'quote' }
const send = (house: unknown, extra: object = {}) => { _resetForTests(); return POST(new Request('http://local/api/leads', { method: 'POST', headers: { 'content-type': 'application/json', 'x-real-ip': '1.1.1.1' }, body: JSON.stringify({ ...customer, ...extra, house }) })) }
const plot = { widthFt: 45, depthFt: 70, facing: 'East', bedrooms: 3 }
const saved = async () => ((await listLeads(1)) as { items: unknown[]; total: number }[])[0] as any

// Happy path: the total is worked out on the server from the plot and catalogue, never taken from the browser
const design = { living: { floorTile: tile.id }, bath: { toilet: wc.id }, kitchen: { kitchenFaucet: tap.id } }
let r = await send({ plot, budget: 800000, style: 'warm', design, total: 1 })
assert.equal(r.status, 200, 'whole-home quote accepted')
const lead = await saved()
const plan = planFor({ ...plot, facing: 'East', bedrooms: 3 }, 3).plan!
assert.equal(lead.total, houseTotals(plan, design, 800000).total, 'total recomputed on the server')
assert.ok(lead.total > 1, 'the browser total is ignored')
assert.match(lead.room, /^3 BHK home, \d+ sq.ft \(45×70 ft plot\)$/, 'lead says which home')
assert.equal(lead.items.length, 3, 'three products listed')
assert.ok(lead.items.some((i: { name: string; qty: number }) => i.name.startsWith('Bathrooms:') && i.qty === 2), 'one toilet per bathroom (2)')
assert.ok(lead.heat >= 15, 'whole-home leads rank higher')

// Products in the wrong place, unknown products and unknown rooms are dropped, not trusted
await send({ plot, budget: 800000, style: 'warm', design: { living: { toilet: wc.id, floorTile: wc.id }, bath: { toilet: 'no-such-product' }, garage: { floorTile: tile.id } } })
assert.deepEqual((await saved()).items, [], 'nothing valid, nothing listed')
assert.equal((await saved()).total, 0, 'and nothing charged')

// Refusals, with a message that says what to do
const refused = async (house: unknown, why: string, msg: RegExp) => { const res = await send(house); assert.equal(res.status, 400, why); assert.match((await res.json()).error, msg, why) }
await refused({ plot: { ...plot, bedrooms: 5 }, budget: 800000, design }, '5 bedrooms', /Choose 2, 3 or 4 bedrooms/)
await refused({ plot: { ...plot, bedrooms: '3' }, budget: 800000, design }, 'bedrooms as text', /Choose 2, 3 or 4 bedrooms/)
await refused({ plot: { ...plot, widthFt: 0 }, budget: 800000, design }, 'zero width', /Enter the plot width/)
await refused({ plot: { ...plot, depthFt: -60 }, budget: 800000, design }, 'negative depth', /Enter the plot depth/)
await refused({ plot: { ...plot, widthFt: 'abc' }, budget: 800000, design }, 'width not a number', /Enter the plot width/)
await refused({ plot: { ...plot, widthFt: 5000 }, budget: 800000, design }, 'impossible plot', /at most 300 ft/)
await refused({ plot: { widthFt: 30, depthFt: 45, facing: 'East', bedrooms: 4 }, budget: 800000, design }, '4 BHK on a small plot', /Needs about 1400 sq.ft/)
await refused({ budget: 800000, design }, 'no plot', /Choose 2, 3 or 4 bedrooms/)

// Two floors: rebuilt on the server too; a third floor is refused
r = await send({ plot: { widthFt: 25, depthFt: 40, facing: 'East', bedrooms: 3, floors: 2 }, budget: 800000, style: 'warm', design })
assert.equal(r.status, 200, 'G+1 quote accepted')
assert.match((await saved()).room, /^3 BHK · G\+1 home/, 'lead says it is a two-floor home')
assert.ok((await saved()).items.some((i: { name: string; qty: number }) => i.name.startsWith('Bathrooms:') && i.qty === 3), 'toilets for all three bathrooms')
await refused({ plot: { ...plot, floors: 3 }, budget: 800000, design }, 'three floors', /Choose one or two floors/)
await refused({ plot: { ...plot, floors: '2' }, budget: 800000, design }, 'floors as text', /Choose one or two floors/)

// Odd values are made safe: unknown facing and style fall back, budget is kept in range
r = await send({ plot: { ...plot, facing: 'Up' }, budget: -5, style: 'disco', design })
assert.equal(r.status, 200, 'odd facing/style/budget still accepted')
assert.equal((await saved()).style, 'modern', 'unknown style becomes modern')
assert.equal((await saved()).budget, 50000, 'budget raised to the minimum')

// The customer details are still checked first
const noConsent = await send({ plot, budget: 800000, design }, { consent: false })
assert.equal(noConsent.status, 400, 'no consent, no lead')

console.log('house leads ok')
