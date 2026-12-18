// Checks the whole-home planner: plot sizes, floor plans, quantities and budget plans. Run with `npm test`.
import assert from 'node:assert/strict'
import { byId, inCategory } from '../lib/catalogue.ts'
import { GROUPS, SETBACK, canStand, checkPlot, ftIn, openings, reachable, tour, costOf, groupOf, houseLines, houseTotals, makeHousePlan, makeHousePlans, needs, planFor, plansFor, qtyOf } from './house.ts'
import type { Bhk, HousePlan, Plot } from './house.ts'

const plot = (widthFt: number, depthFt: number, bedrooms: Bhk = 3, floors: 1 | 2 = 1): Plot => ({ widthFt, depthFt, facing: 'East', bedrooms, floors })

// Wrong plot sizes are refused with a message saying what to enter
for (const [w, d] of [[0, 60], [40, 0], [-10, 60], [40, -5], [NaN, 60], [40, Infinity]]) assert.match(checkPlot(plot(w, d))!, /Enter the plot (width|depth) in feet/, `refused ${w}×${d}`)
assert.match(checkPlot(plot(301, 60))!, /at most 300 ft/, 'absurdly wide plot refused')
assert.equal(checkPlot(plot(40, 60)), null, 'normal plot accepted')
assert.match(planFor(plot(0, 60), 3).reason!, /Enter the plot width/, 'plan refuses a bad plot')

// Too small: a plot that leaves under 6 m after setbacks, and plots too small for 3 or 4 bedrooms
assert.match(planFor(plot(20, 25), 2).reason!, /too narrow/, 'tiny plot')
const small = plansFor(plot(30, 45))
assert.ok(small[0].plan, '2 BHK fits a 30×45 ft plot')
assert.ok(!small[2].plan && /Needs about 1400 sq.ft/.test(small[2].reason!), '4 BHK does not fit 30×45 ft')

// A normal plot: every room sits inside the house, rooms do not overlap, house fits inside the setbacks
for (const bhk of [2, 3, 4] as Bhk[]) {
  const r = planFor(plot(45, 70), bhk)
  assert.ok(r.plan, `${bhk} BHK fits 45×70 ft`)
  const p = r.plan!
  assert.equal(p.rooms.filter(x => x.type === 'bedroom').length, bhk, `${bhk} bedrooms`)
  assert.ok(p.rooms.some(x => x.type === 'kitchen') && p.rooms.some(x => x.type === 'bath'), 'has kitchen and bathroom')
  assert.ok(p.width <= 45 * 0.3048 - 2 * SETBACK.side + 0.01 && p.depth <= 70 * 0.3048 - SETBACK.front - SETBACK.rear + 0.01, 'inside setbacks')
  for (const a of p.rooms) {
    assert.ok(a.w > 0 && a.d > 0 && a.x >= 0 && a.y >= 0 && a.x + a.w <= p.width + 0.02 && a.y + a.d <= p.depth + 0.02, `${a.name} inside the house`)
    for (const b of p.rooms) if (a !== b) assert.ok(a.x + a.w <= b.x + 0.02 || b.x + b.w <= a.x + 0.02 || a.y + a.d <= b.y + 0.02 || b.y + b.d <= a.y + 0.02, `${a.name} and ${b.name} do not overlap`)
  }
  assert.equal(new Set(p.rooms.map(x => x.id)).size, p.rooms.length, 'room ids unique')
}
// A very large plot keeps a sensible house size instead of a huge one
const big = planFor(plot(200, 300), 3).plan!
assert.ok(big.builtUpSqft <= 1400, `3 BHK on a huge plot stays about 1350 sq.ft (got ${big.builtUpSqft})`)

const p3 = planFor(plot(45, 70), 3).plan as HousePlan

// Quantities: tiles from areas with 10% wastage; fittings once per room of that kind
const bath = needs(p3, 'bath'), kitchen = needs(p3, 'kitchen'), living = needs(p3, 'living')
assert.equal(bath.count, 2, 'two bathrooms in the 3 BHK')
assert.ok(bath.wall > bath.floor && kitchen.wall > 0 && living.wall === 0, 'wall tiles only in bathrooms and kitchen')
const tile = inCategory('floorTile')[0], wc = inCategory('toilet')[0]
assert.equal(qtyOf(tile, living), Math.ceil(living.floor * 1.1), 'floor tiles = area + 10%')
assert.equal(qtyOf(wc, bath), 2, 'one toilet per bathroom')
assert.equal(costOf(wc, bath), wc.price * 2, 'toilet cost × bathrooms')
assert.equal(groupOf('bedroom'), 'living'); assert.equal(groupOf('bath'), 'bath'); assert.equal(groupOf('kitchen'), 'kitchen')

// Lines only include products that belong to that group and category
const tap = inCategory('kitchenFaucet')[0]
const odd = houseLines(p3, { living: { toilet: wc.id, floorTile: tile.id }, kitchen: { kitchenFaucet: tap.id, floorTile: wc.id } })
assert.ok(!odd.some(l => l.group === 'living' && l.category === 'toilet'), 'no toilet in living areas')
assert.ok(!odd.some(l => l.group === 'kitchen' && l.category === 'floorTile'), 'a toilet given as a floor tile is ignored')
assert.ok(odd.some(l => l.group === 'kitchen' && l.category === 'kitchenFaucet'), 'kitchen tap kept')
assert.deepEqual(houseLines(p3, {}), [], 'empty design, no lines')
assert.equal(houseTotals(p3, {}, 500000).total, 0, 'empty design costs nothing')

// Budget plans: within budget, totals match the lines, every group gets its products, the same inputs give the same plans
for (const budget of [500000, 800000, 1500000]) {
  const plans = makeHousePlans(budget, 'warm', p3)
  for (const pl of plans) {
    assert.ok(pl.fits && pl.total <= budget, `${pl.kind} fits ₹${budget}`)
    assert.equal(pl.total, houseTotals(p3, pl.design, budget).total, 'total equals the sum of the lines')
    for (const g of GROUPS) for (const c of g.cats) assert.ok(byId(pl.design[g.id]![c]!)?.category === c, `${pl.kind}: ${g.id} has a ${c}`)
  }
  assert.ok(plans[0].total <= plans[1].total && plans[0].total <= plans[2].total, 'Budget Friendly is the cheapest plan')
  assert.deepEqual(makeHousePlans(budget, 'warm', p3), plans, 'deterministic')
}

// Budget too small: says by how much, never claims to fit
const tight = makeHousePlan('value', 10000, 'modern', p3)
assert.ok(!tight.fits && tight.total > 10000 && /over budget/.test(tight.note!), 'tiny budget refused with the shortfall')
assert.equal(makeHousePlan('value', 0, 'modern', p3).fits, false, 'zero budget never fits')

// The customer's own pick is kept by every plan
const pricey = [...inCategory('kitchenFaucet')].sort((a, b) => b.price - a.price)[0]
for (const pl of makeHousePlans(800000, 'modern', p3, { kitchen: { kitchenFaucet: pricey.id } })) assert.equal(pl.design.kitchen!.kitchenFaucet, pricey.id, `${pl.kind} keeps the pick`)
// a pick from the wrong category is ignored, not trusted
assert.notEqual(makeHousePlan('value', 800000, 'modern', p3, { kitchen: { kitchenFaucet: wc.id } }).design.kitchen!.kitchenFaucet, wc.id, 'wrong-category pick ignored')

// Doors and windows: every room can be reached from the entrance, on every plan and plot size
for (const floors of [1, 2] as const) for (const [w, d] of [[25, 40], [30, 45], [40, 60], [45, 70], [60, 80], [200, 300]]) for (const bhk of [2, 3, 4] as Bhk[]) {
  const p = planFor(plot(w, d, bhk, floors), bhk).plan
  if (!p) continue
  const ops = openings(p)
  const seen = reachable(p, ops)
  for (const r of p.rooms) assert.ok(seen.has(r.id), `${w}×${d} ${bhk} BHK: ${r.name} can be reached`)
  assert.equal(ops.filter(o => o.kind === 'entrance').length, 1, 'one main entrance')
  const ent = ops.find(o => o.kind === 'entrance')!
  assert.ok(ent.y === 0 && p.rooms.find(r => r.id === ent.rooms[0])!.type === 'sitout', 'entrance at the front, into the sit-out')
  for (const r of p.rooms.filter(x => x.type === 'bath')) assert.equal(ops.filter(o => o.kind === 'door' && o.rooms.includes(r.id)).length, 1, `${r.name} has exactly one door`)
  for (const r of p.rooms.filter(x => x.type === 'bedroom')) {
    const ways = ops.filter(o => o.kind === 'door' && o.rooms.includes(r.id)).map(o => p.rooms.find(x => x.id === o.rooms.find(id => id !== r.id))!.type)
    assert.ok(ways.some(t => t === 'living' || t === 'dining' || t === 'passage'), `${r.name} opens onto the living, dining or upstairs passage, not through another room`)
  }
  for (const o of ops) {
    const inside = (r: { x: number; y: number; w: number; d: number }) => o.x >= r.x - 0.06 && o.x <= r.x + r.w + 0.06 && o.y >= r.y - 0.06 && o.y <= r.y + r.d + 0.06
    for (const id of o.rooms) { const r = p.rooms.find(x => x.id === id)!; assert.ok(inside(r) && r.floor === o.floor, `${o.kind} sits on the wall of ${id}, on its floor`) }
    if (o.kind === 'window') assert.ok(o.x < 0.06 || o.y < 0.06 || Math.abs(o.x - p.width) < 0.06 || Math.abs(o.y - p.depth) < 0.06, 'windows only on outside walls')
    assert.ok(o.width > 0.5 && o.width <= (o.kind === 'gate' ? 2.7 : 1.5), 'sensible opening width')
  }
}
// Two floors (G+1): fits a small 25×40 ft plot that a single floor cannot, stairs line up, bedrooms are upstairs
assert.ok(!planFor(plot(25, 40, 3, 1), 3).plan, '3 BHK does not fit 25×40 ft on one floor')
const g1 = planFor(plot(25, 40, 3, 2), 3).plan!
assert.ok(g1, '3 BHK fits 25×40 ft on two floors')
assert.equal(g1.floors, 2); assert.match(g1.name, /G\+1/)
const onFloor = (f: 0 | 1, t: string) => g1.rooms.filter(r => r.floor === f && r.type === t)
for (const t of ['parking', 'pooja', 'kitchen', 'bath', 'stairs', 'sitout', 'living', 'dining']) assert.equal(onFloor(0, t).length, 1, `one ${t} downstairs`)
assert.equal(onFloor(1, 'bedroom').length, 3, 'three bedrooms upstairs'); assert.equal(onFloor(0, 'bedroom').length, 0, 'no bedroom downstairs')
for (const t of ['balcony', 'passage', 'stairs']) assert.equal(onFloor(1, t).length, 1, `${t} upstairs`)
const [s0, s1] = [onFloor(0, 'stairs')[0], onFloor(1, 'stairs')[0]]
assert.deepEqual([s0.x, s0.y, s0.w, s0.d], [s1.x, s1.y, s1.w, s1.d], 'staircase in the same place on both floors')
assert.ok(Math.abs(g1.builtUpSqft - g1.width * g1.depth * 10.7639 * 2) < 2, 'built-up area counts both floors')
assert.equal(needs(g1, 'bath').count, 3, 'three bathrooms (one down, two up)')
assert.ok(openings(g1).some(o => o.kind === 'gate' && o.rooms[0] === onFloor(0, 'parking')[0].id && o.y === 0), 'car parking opens to the road')
assert.equal(qtyOf(wc, needs(g1, 'bath')), 3, 'a toilet for each bathroom on both floors')
assert.match(planFor(plot(25, 40, 4, 2), 4).reason!, /over two floors/, '4 BHK too big for 25×40 even on two floors')
// unknown floor counts are treated as one floor
assert.equal(planFor({ ...plot(45, 70, 3), floors: 3 as never }, 3).plan!.floors, 1, 'odd floor count falls back to one floor')
// small plots get smaller setbacks, so the house is wider than with the normal ones
assert.ok(g1.width > 25 * 0.3048 - 2 * SETBACK.side, 'small plot uses the smaller side setbacks')

// Walkthrough: the guided tour stops once in every room, starts at the front, and never walks through a wall
for (const floors of [1, 2] as const) for (const [w, d] of [[25, 40], [40, 60], [60, 80]]) for (const bhk of [2, 3, 4] as Bhk[]) {
  const p = planFor(plot(w, d, bhk, floors), bhk).plan
  if (!p) continue
  const t = tour(p)
  const label = `${floors} floor ${w}×${d} ${bhk} BHK`
  const stops = t.filter(x => x.stop).map(x => x.room)
  const visit = p.rooms.filter(r => r.type !== 'passage' && r.type !== 'stairs').map(r => r.id)
  assert.deepEqual([...stops].sort(), [...visit].sort(), `${label}: tour stops in every room once`)
  assert.equal(p.rooms.find(r => r.id === stops[0])!.type, 'sitout', `${label}: tour starts at the sit-out`)
  assert.ok(t[0].y < 0, `${label}: tour starts outside, in front of the house`)
  let floorChanges = 0
  for (let i = 2; i < t.length; i++) {
    const a = t[i - 1], b = t[i]
    if (a.floor !== b.floor) { // only on the stairs, straight up
      floorChanges++
      assert.ok(p.rooms.find(r => r.id === b.room)!.type === 'stairs' && a.x === b.x && a.y === b.y, `${label}: floors change only on the stairs`)
      continue
    }
    for (let k = 0; k <= 20; k++) {
      const x = a.x + (b.x - a.x) * k / 20, y = a.y + (b.y - a.y) * k / 20
      assert.ok(canStand(p, a.floor, x, y, undefined, 0.05), `${label}: step ${i} (${a.room}→${b.room}) stays inside rooms and doorways`)
    }
  }
  assert.equal(floorChanges, floors === 2 ? 1 : 0, `${label}: goes upstairs once`)
}
// Free walking: inside a room is fine, inside a wall is not, a doorway is
const pw = planFor(plot(40, 60, 3), 3).plan!
const bed = pw.rooms.find(r => r.type === 'bedroom')!
assert.ok(canStand(pw, 0, bed.x + bed.w / 2, bed.y + bed.d / 2), 'can stand in the middle of a bedroom')
assert.ok(!canStand(pw, 0, bed.x + bed.w, bed.y + bed.d / 2 + 0.05) || openings(pw).some(o => o.rooms.includes(bed.id) && Math.abs(o.y - (bed.y + bed.d / 2)) < o.width), 'cannot stand inside a wall')
assert.ok(!canStand(pw, 0, -1, -1), 'cannot walk outside the house')
assert.ok(!canStand(pw, 1, bed.x + bed.w / 2, bed.y + bed.d / 2), 'no first floor on a single-floor home')
const door = openings(pw).find(o => o.kind === 'door' && o.rooms.includes(bed.id))!
assert.ok(canStand(pw, 0, door.x, door.y), 'can stand in a doorway')

// Sizes are shown in feet and inches
assert.equal(ftIn(3.048), "10'"); assert.equal(ftIn(3.81), `12'-6"`); assert.equal(ftIn(0.3048), "1'")

console.log('house ok')
