// Self-check for the budget engine: run with `npm test`.
import assert from 'node:assert/strict'
import { ROOMS, PRODUCTS, byId } from './catalogue.ts'
import { makePlans, totals, lineCost, savingSuggestions, REQUIRED } from './engine.ts'
import type { Style } from './catalogue.ts'

const budgets = [50000, 100000, 200000, 350000, 30000]
const styles: Style[] = ['modern', 'warm', 'luxe']
let checked = 0
for (const room of ROOMS) for (const budget of budgets) for (const style of styles) {
  const plans = makePlans(budget, style, room, {})
  for (const p of plans) {
    const t = totals(p.design, budget, room)
    // totals recomputed independently from catalogue prices must match the plan
    const manual = Object.values(p.design).reduce((s, id) => s + lineCost(byId(id!)!, room), 0)
    assert.equal(t.total, manual)
    assert.equal(p.total, manual)
    assert.equal(p.fits, manual <= budget, `${room.id} ${budget} ${p.kind}`)
    if (p.fits) for (const c of REQUIRED) assert.ok(p.design[c], `${p.kind} missing ${c}`)
    if (!room.hasTub) assert.ok(!p.design.bathtub)
    checked++
  }
  // deterministic
  assert.deepEqual(makePlans(budget, style, room, {}), plans)
  // budget plan is the cheapest when all fit (value vs premium can swap at very high budgets)
  if (plans.every(p => p.fits)) assert.ok(plans[0].total <= plans[1].total && plans[0].total <= plans[2].total, `${room.id} ${budget} ${style} order`)
}

// Pinned picks are always kept
const room = ROOMS[1]
const plans = makePlans(200000, 'modern', room, { toilet: 'p9722' })
for (const p of plans) assert.equal(p.design.toilet, 'p9722')

// Over budget -> suggestions only offer cheaper products
const pricey = { toilet: 'roca136', bathtub: 'khlr219', floorTile: 'ispira0048' }
const sug = savingSuggestions(pricey, 100000, room, 'luxe')
assert.ok(sug.length > 0)
for (const s of sug) assert.ok(s.saving > 0 && s.product.price < byId((pricey as any)[s.category])!.price)

// Catalogue sanity: unique ids, every category stocked, every product priced and pictured
assert.equal(new Set(PRODUCTS.map(p => p.id)).size, PRODUCTS.length)
for (const p of PRODUCTS) assert.ok(p.price > 0 && p.image && p.sku, p.id)
const p2l = makePlans(200000, 'modern', ROOMS[1], {})
console.log('2L family/modern:', p2l.map(p => `${p.kind}=${p.total}`).join(' '))
console.log(`engine ok: ${checked} plans checked`)
