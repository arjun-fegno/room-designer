// Plan edits: resize, add, remove, swap, change, house size. Every edit keeps rooms filling the house.
import assert from 'node:assert/strict'
import { buildable, editPlan, planFor } from './house.ts'
import type { HousePlan } from './house.ts'

const plot = { widthFt: 40, depthFt: 60, facing: 'East' as const, bedrooms: 3 as const }
const p0 = planFor(plot, 3).plan!
const { W, D } = buildable(plot)
const area = (p: HousePlan) => p.rooms.reduce((s, r) => s + r.w * r.d, 0)
const ok = (r: ReturnType<typeof editPlan>) => { assert.ok(r.plan, r.error); assert.ok(Math.abs(area(r.plan!) - r.plan!.width * r.plan!.depth * r.plan!.floors) < 0.5); return r.plan! }

const kit = p0.rooms.find(r => r.type === 'kitchen')!
let p = ok(editPlan(p0, { op: 'resize', room: kit.id, bigger: true }, W, D))
assert.ok(p.rooms.find(r => r.type === 'kitchen')!.d > kit.d, 'kitchen deeper')
p = ok(editPlan(p, { op: 'add', type: 'study', near: 'living1', name: 'Home office' }, W, D))
assert.ok(p.rooms.some(r => r.name === 'Home office'))
p = ok(editPlan(p, { op: 'remove', room: 'pooja1' }, W, D))
assert.ok(!p.rooms.some(r => r.type === 'pooja'))
p = ok(editPlan(p, { op: 'change', room: 'bedroom1', name: 'Master bedroom' }, W, D))
assert.ok(p.rooms.some(r => r.name === 'Master bedroom'))
p = ok(editPlan(p, { op: 'change', room: 'bedroom2', type: 'study' }, W, D))
assert.equal(p.bhk, 2, 'one bedroom became a study')
{ const r = editPlan(p, { op: 'swap', room: 'kitchen1', with: 'bedroom1' }, W, D); assert.ok(r.plan && r.warnings?.some(w => /Work area/.test(w) && /reached through/.test(w)), 'swap that cuts off the work area is allowed with a warning') }
p = ok(editPlan(p, { op: 'swap', room: 'bedroom2', with: 'bedroom1' }, W, D))
assert.match(editPlan(p, { op: 'add', type: 'parking' }, W, D).error ?? '', /No free space/, 'small plot: says so and gives choices')
{ const big = { widthFt: 50, depthFt: 80, facing: 'East' as const, bedrooms: 3 as const }, b = buildable(big)
  const r = editPlan(planFor(big, 3).plan!, { op: 'add', type: 'parking' }, b.W, b.D)
  assert.ok(r.plan?.rooms.some(x => x.type === 'parking' && x.floor === 0 && x.y < 0.05), r.error ?? 'parking at the front, ground floor') }
p = ok(editPlan(p, { op: 'house', width_ft: 200 }, W, D))
assert.ok(p.width <= W + 0.01, 'house capped at the plot')
assert.ok(editPlan(p0, { op: 'remove', room: 'nope' }, W, D).error)
assert.ok(editPlan(p0, { op: 'resize', room: kit.id, depth_ft: 200 }, W, D).error, 'too big is refused')
console.log('plan edits ok')

// Plans from a layout (Aria or templates)
import { SAMPLE_PLAN_TEMPLATES, layoutPlan, specToLayout } from './house.ts'
import { createHouseExecutor } from './houseAgent.ts'
for (const t of SAMPLE_PLAN_TEMPLATES) assert.ok(layoutPlan({ widthFt: 45, depthFt: 70, facing: 'East', bedrooms: 3 }, specToLayout(t.spec).layout!).plan, t.id)
assert.ok(layoutPlan(plot, specToLayout({ floors: [{ columns: [{ width: 1, rooms: [{ type: 'bedroom', depth: 1 }] }] }] }).layout!).error, 'no front door or kitchen is refused')
assert.ok(specToLayout({ floors: [{ columns: [{ width: 1, rooms: [{ type: 'castle', depth: 1 }] }] }] }).error)
let st = { plot: { ...plot, floors: 1 as const }, budget: 600000, style: 'modern' as const, plan: null, design: {}, told: [] } as Parameters<Parameters<typeof createHouseExecutor>[1]>[0]
const run = createHouseExecutor(() => st, n => { st = n }, { go: () => {}, view: () => {}, contact: () => {} })
run('note_family', { members: [{ who: 'Father', room: 'own', floor: 'ground', needs: null }, { who: 'Us', room: 'own', floor: 'any', needs: null }], floors: 1, extra_rooms: ['pooja'] })
assert.equal(st.family?.members.length, 2)
const out = run('propose_plans', { options: [{ name: 'A', why: 'x', template_id: 't3', layout: null }, { name: 'B', why: 'y', template_id: null, layout: { floors: [{ columns: [{ width: 1, rooms: [{ type: 'bedroom', depth: 1, name: null }] }] }] } }] })
assert.equal(st.options?.[0].name, 'A', 'the good option is shown first'); assert.ok(st.options!.length >= 2, 'app plans fill the gap')
assert.ok(out.result, 'a result comes back')
assert.equal(st.plan, null, 'nothing drawn before the customer chooses')
run('choose_option', { option: 1 })
assert.ok(st.plan, 'drawn after choosing')
console.log('family plans ok')
