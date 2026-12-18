// Checks what Aria can do on the whole-home planner, and her offline brain. Run with `npm test`.
import assert from 'node:assert/strict'
import { inCategory } from '../lib/catalogue.ts'
import { houseTotals } from './house.ts'
import { createHouseExecutor, houseOffline, houseState } from './houseAgent.ts'
import type { HouseState } from './houseAgent.ts'

const fresh = (): HouseState => ({ plot: { widthFt: 40, depthFt: 60, facing: 'East', bedrooms: 3, floors: 1 }, budget: 600000, style: 'modern', plan: null, design: {} })
function setup() {
  let h = fresh()
  const seen = { steps: [] as string[], views: [] as string[], contact: null as null | { summary: string; visit: boolean } }
  const ex = createHouseExecutor(() => h, n => { h = n }, { go: s => seen.steps.push(s), view: v => seen.views.push(v), contact: (summary, visit) => { seen.contact = { summary, visit } } })
  return { ex, get: () => h, seen }
}
const nulls = { width_ft: null, depth_ft: null, floors: null, bedrooms: null, facing: null, budget: null, style: null }

// set_plot: changes only what is given, says which plans fit
{
  const { ex, get } = setup()
  const r = ex('set_plot', { ...nulls, width_ft: 25, depth_ft: 40, floors: 2, budget: 800000, style: 'warm' })
  assert.ok(!r.error, 'plot accepted')
  assert.deepEqual([get().plot.widthFt, get().plot.depthFt, get().plot.floors, get().budget, get().style], [25, 40, 2, 800000, 'warm'])
  assert.equal(get().plot.bedrooms, 3, 'bedrooms untouched when not given')
  const plans = (r.result as { plans: { bedrooms: number; fits: boolean }[] }).plans
  assert.deepEqual(plans.map(p => p.fits), [true, true, false], '25×40 on two floors: 2 and 3 BHK fit, 4 BHK does not')
}
// set_plot refusals
{
  const { ex, get } = setup()
  for (const [w, d] of [[0, 60], [-5, 60], [40, 400]]) assert.ok(ex('set_plot', { ...nulls, width_ft: w, depth_ft: d }).error, `plot ${w}×${d} refused`)
  assert.equal(get().plot.widthFt, 40, 'a refused plot changes nothing')
  assert.ok(ex('set_plot', { ...nulls, budget: 1000 }).error, 'tiny budget refused')
  assert.equal(get().budget, 600000, 'a refused budget changes nothing')
  ex('set_plot', { ...nulls, floors: 3, bedrooms: 7, facing: 'Up', style: 'disco' })
  assert.deepEqual([get().plot.floors, get().plot.bedrooms, get().plot.facing, get().style], [1, 3, 'East', 'modern'], 'impossible values are ignored')
}
// Before a plan exists, design tools ask for one
{
  const { ex } = setup()
  for (const [n, i] of [['design_home', { prefer: 'value' }], ['change_product', { area: 'kitchen', category: 'kitchenFaucet', product_id: inCategory('kitchenFaucet')[0].id }], ['show', { view: 'outside' }], ['request_contact', { summary: 'x', wants_showroom_visit: false }]] as const)
    assert.match(String(ex(n, i).result), /no floor plan yet/, `${n} needs a plan first`)
}
// choose_plan: draws only the plan the customer picked; rooms stay empty for them to choose
{
  const { ex, get, seen } = setup()
  assert.ok(ex('choose_plan', { bedrooms: 5 }).error, '5 bedrooms refused')
  const r = ex('choose_plan', { bedrooms: 3 })
  assert.ok(!r.error && get().plan?.bhk === 3, '3 BHK drawn')
  assert.deepEqual(get().design, {}, 'no products chosen for the customer')
  assert.match(String((r.result as { next?: string }).next), /Ask the customer/, 'Aria is told to ask what next')
  assert.deepEqual([seen.steps.at(-1), seen.views.at(-1)], ['design', 'plan'], 'shows the floor plan')
  // a plot too small for the plan
  ex('set_plot', { ...nulls, width_ft: 25, depth_ft: 40, floors: 1 })
  assert.equal(get().plan, null, 'changing the plot size clears the old plan')
  assert.match(String(ex('choose_plan', { bedrooms: 3 }).result), /Needs about/, 'too-small plot explained')
}
// design_home, change_product, show, request_contact
{
  const { ex, get, seen } = setup()
  ex('choose_plan', { bedrooms: 3 })
  const cheap = houseTotals(get().plan!, (ex('design_home', { prefer: 'budget' }), get().design), get().budget).total
  const rich = houseTotals(get().plan!, (ex('design_home', { prefer: 'premium' }), get().design), get().budget).total
  assert.ok(cheap < rich && rich <= get().budget, 'budget plan is cheaper than premium, both within budget')
  assert.ok(ex('design_home', { prefer: 'gold' }).error, 'unknown plan kind refused')
  const tap = inCategory('kitchenFaucet').at(-1)!
  assert.ok(!ex('change_product', { area: 'kitchen', category: 'kitchenFaucet', product_id: tap.id }).error)
  assert.equal(get().design.kitchen!.kitchenFaucet, tap.id, 'kitchen tap changed')
  const wc = inCategory('toilet')[0]
  assert.match(String(ex('change_product', { area: 'living', category: 'toilet', product_id: wc.id }).result), /take only/, 'no toilet in living areas')
  assert.match(String(ex('change_product', { area: 'kitchen', category: 'kitchenFaucet', product_id: wc.id }).result), /No kitchen taps with that id/, 'a toilet is not a kitchen tap')
  assert.ok(ex('change_product', { area: 'garage', category: 'floorTile', product_id: 'x' }).error, 'unknown area refused')
  assert.ok(ex('show', { view: 'walkthrough' }).error, '3D is locked until paint and furniture'); if (get().stage !== 'finish') ex('next_stage', {}); assert.equal(get().stage, 'finish', 'plan -> paint'); assert.match(houseState(get(), 'design', 'top'), /step open now: Wall paint/, 'Aria knows paint is open')
  for (const [want, next] of [['paint', 'Tiles'], ['tiles', 'Fittings'], ['fittings', 'Furniture']]) {
    ex('next_stage', {}); assert.ok(get().done?.includes(want), `${want} ticked`); assert.equal(get().stage, 'finish', 'still choosing')
    assert.match(houseState(get(), 'design', 'top'), new RegExp(`step open now: ${next}`), `Aria knows ${next} is open`)
  }
  // look_up answers what is in a room and finds real products to change it with
  const lu: any = ex('look_up', { area: 'bath', category: 'faucet', room: '', query: '' }).result
  assert.ok(lu.options.length > 0 && lu.options.every((o: any) => inCategory('faucet').some(p => p.id === o.id)), 'look_up lists real taps'); ex('next_stage', {}); assert.equal(get().stage, '3d', 'furniture done opens 3D'); ex('show', { view: 'walkthrough' }); assert.equal(seen.views.at(-1), 'walk', 'walkthrough opens after')
  assert.ok(ex('show', { view: 'roof' }).error, 'unknown view refused')
  ex('request_contact', { summary: 'Family of four, wants a visit', wants_showroom_visit: true })
  assert.deepEqual([seen.steps.at(-1), seen.contact], ['quote', { summary: 'Family of four, wants a visit', visit: true }], 'quote and WhatsApp form open')
  assert.ok(ex('fly', {}).error, 'unknown tool refused')
  assert.match(houseState(get(), 'design', 'walk'), /<home_state>[\s\S]*3 BHK[\s\S]*Kitchen:/, 'state describes the plan and products')
}
// Offline brain: plot size, cents, floors, bedrooms and lakh from plain words
{
  const { ex, get } = setup()
  assert.match(houseOffline('40 by 60 feet plot, 3 BHK, single floor, 6 lakh', get(), ex), /3 BHK floor plan/)
  assert.deepEqual([get().plot.widthFt, get().plot.depthFt, get().budget, get().plan?.bhk], [40, 60, 600000, 3])
  houseOffline('5 cents, two floors, 4 bedrooms, 10 lakh, warm style', get(), ex)
  assert.deepEqual([get().plot.floors, get().plan?.bhk, get().budget, get().style], [2, 4, 1000000, 'warm'], '5 cents G+1 4 BHK')
  assert.ok(get().plot.widthFt * get().plot.depthFt > 2100 && get().plot.widthFt * get().plot.depthFt < 2250, '5 cents ≈ 2178 sq.ft')
  assert.match(houseOffline('make it cheaper', get(), ex), /lowest-cost/)
  for (let i = 0; i < 5; i++) ex('next_stage', {}) // plan -> paint -> tiles -> fittings -> furniture -> 3D
  assert.match(houseOffline('show me the outside', get(), ex), /from the street/)
  assert.match(houseOffline('hello', fresh(), setup().ex), /plot size/, 'asks for the plot when it hears nothing useful')
  assert.match(houseOffline('25 x 40, 4 BHK, single floor', fresh(), setup().ex), /Try two floors/, 'too small: suggests two floors')
}
console.log('house aria ok')
