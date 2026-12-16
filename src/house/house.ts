// Whole-home planner: plot -> concept floor plans -> products for every room within one budget.
// Pure functions, no randomness. Prices come from the catalogue; quantities from room sizes.
import { CATEGORIES, byId, inCategory, inr } from '../lib/catalogue.ts'
import type { Category, Product, Style } from '../lib/catalogue.ts'
import { CAP, SCORE, WASTAGE, styleFit } from '../lib/engine.ts'
import type { Design, PlanKind } from '../lib/engine.ts'

export type RoomType = 'sitout' | 'living' | 'dining' | 'kitchen' | 'bedroom' | 'bath' | 'work' | 'pooja' | 'parking' | 'stairs' | 'passage' | 'balcony' | 'terrace' | 'upper'
// x across the plot (m), y from the front (road side) to the back (m)
export type HouseRoom = { id: string; type: RoomType; name: string; floor: 0 | 1; x: number; y: number; w: number; d: number }
export type Facing = 'North' | 'East' | 'South' | 'West'
export type Floors = 1 | 2
export type Plot = { widthFt: number; depthFt: number; facing: Facing; bedrooms: Bhk; floors?: Floors }
export type Bhk = 2 | 3 | 4
export type HousePlan = { bhk: Bhk; floors: Floors; name: string; rooms: HouseRoom[]; width: number; depth: number; builtUpSqft: number }
export type PlanResult = { bhk: Bhk; plan?: HousePlan; reason?: string }

// Rooms of one kind share their products: one floor tile for living areas and bedrooms, one set for all bathrooms.
export type Group = 'living' | 'bath' | 'kitchen'
export type HouseDesign = Partial<Record<Group, Design>>
export const GROUPS: { id: Group; name: string; cats: Category[] }[] = [
  { id: 'living', name: 'Living areas & bedrooms', cats: ['floorTile'] },
  { id: 'kitchen', name: 'Kitchen', cats: ['floorTile', 'wallTile', 'kitchenFaucet'] },
  { id: 'bath', name: 'Bathrooms', cats: ['floorTile', 'wallTile', 'toilet', 'basin', 'faucet', 'shower'] },
]
export const groupOf = (t: RoomType): Group => (t === 'bath' ? 'bath' : t === 'kitchen' ? 'kitchen' : 'living')

const FT = 0.3048, SQFT = 10.7639
// Simplified Kerala building-rule setbacks. A concept plan only: an architect draws the approved plan.
export const SETBACK = { front: 3, rear: 1.5, side: 1 }
export const SMALL_PLOT_SETBACK = { front: 1.5, rear: 1, side: 0.6 } // plots under 2,000 sq.ft get smaller setbacks
export const setbacksFor = (p: Plot) => (p.widthFt * p.depthFt < 2000 ? SMALL_PLOT_SETBACK : SETBACK)
// built-up area in sq.ft: the minimum the rooms need, and a sensible size the house stops growing at
const AREA: Record<Floors, Record<Bhk, { min: number; target: number }>> = {
  1: { 2: { min: 650, target: 950 }, 3: { min: 1000, target: 1350 }, 4: { min: 1400, target: 1850 } },
  2: { 2: { min: 900, target: 1300 }, 3: { min: 1200, target: 1700 }, 4: { min: 1500, target: 2200 } },
}
const PASSAGE = 1 // m, upstairs corridor
export const MAX_PLOT_FT = 300

// Columns across the house (left to right): [width share, [room type, depth share from the front]...].
// Living and dining run down the middle (or right) so every room opens onto them, like a real Kerala plan.
// A column marked `true` gives up 1 m on its right to an upstairs passage that every room opens onto.
type Column = [number, [RoomType, number][], boolean?]
const ONE_FLOOR: Record<Bhk, Column[]> = {
  2: [[0.45, [['bedroom', 0.38], ['bath', 0.14], ['bedroom', 0.33], ['work', 0.15]]], [0.55, [['sitout', 0.15], ['living', 0.45], ['dining', 0.2], ['kitchen', 0.2]]]],
  3: [[0.32, [['bedroom', 0.4], ['bath', 0.15], ['bedroom', 0.45]]], [0.36, [['sitout', 0.16], ['living', 0.36], ['dining', 0.38], ['pooja', 0.1]]], [0.32, [['bedroom', 0.38], ['bath', 0.14], ['kitchen', 0.3], ['work', 0.18]]]],
  4: [[0.32, [['bedroom', 0.3], ['bath', 0.12], ['bedroom', 0.3], ['bedroom', 0.28]]], [0.36, [['sitout', 0.14], ['living', 0.36], ['dining', 0.4], ['pooja', 0.1]]], [0.32, [['bedroom', 0.34], ['bath', 0.14], ['kitchen', 0.32], ['work', 0.2]]]],
}
// Two floors: the same ground floor for every size (car parking, pooja, kitchen, a common bathroom); bedrooms upstairs.
// The staircase sits in the same place on both floors.
const GROUND: Column[] = [[0.625, [['sitout', 0.16], ['living', 0.36], ['dining', 0.4], ['pooja', 0.08]]], [0.375, [['parking', 0.2], ['stairs', 0.26], ['kitchen', 0.34], ['bath', 0.2]]]]
const UP_RIGHT: Column = [0.375, [['balcony', 0.2], ['stairs', 0.26], ['bath', 0.14], ['bedroom', 0.4]]]
const TWO_FLOORS: Record<Bhk, Column[]> = {
  2: [[0.625, [['bedroom', 0.5], ['upper', 0.5]], true], UP_RIGHT],
  3: [[0.625, [['bedroom', 0.45], ['bath', 0.15], ['bedroom', 0.4]], true], UP_RIGHT],
  4: [[0.625, [['bedroom', 0.34], ['bath', 0.12], ['bedroom', 0.28], ['bedroom', 0.26]], true], UP_RIGHT],
}
const LABEL: Record<RoomType, string> = { sitout: 'Sit-out', living: 'Living', dining: 'Dining', kitchen: 'Kitchen', bedroom: 'Bedroom', bath: 'Bathroom', work: 'Work area', pooja: 'Pooja', parking: 'Car parking', stairs: 'Staircase', passage: 'Passage', balcony: 'Balcony', terrace: 'Open terrace', upper: 'Family living' }
const round = (n: number) => Math.round(n * 100) / 100

export function checkPlot(p: Plot): string | null {
  for (const [v, name] of [[p.widthFt, 'width'], [p.depthFt, 'depth']] as const) {
    if (!Number.isFinite(v) || v <= 0) return `Enter the plot ${name} in feet`
    if (v > MAX_PLOT_FT) return `Plot ${name} can be at most ${MAX_PLOT_FT} ft`
  }
  return null
}

// One concept plan for a number of bedrooms, sized to the plot after setbacks, or why it does not fit.
export function planFor(plot: Plot, bhk: Bhk): PlanResult {
  const bad = checkPlot(plot)
  if (bad) return { bhk, reason: bad }
  const floors: Floors = plot.floors === 2 ? 2 : 1
  const sb = setbacksFor(plot)
  const maxD = plot.depthFt * FT - sb.front - sb.rear
  let W = plot.widthFt * FT - 2 * sb.side
  let D = maxD
  if (W < 6 || D < 6) return { bhk, reason: 'The plot is too narrow once the building setbacks are left' }
  const area = W * D * SQFT * floors
  const need = AREA[floors][bhk]
  if (area < need.min) return { bhk, reason: `Needs about ${need.min} sq.ft${floors === 2 ? ' over two floors' : ''}; this plot allows ${Math.floor(area)} sq.ft${floors === 2 ? '' : ' on one floor'}` }
  if (area > need.target) { // big plot: keep a sensible house size (a little deeper than wide), the rest is garden
    const m2 = need.target / SQFT / floors
    W = Math.min(W, Math.sqrt(m2 * 0.85)); D = m2 / W
    if (D > maxD) { D = maxD; W = m2 / D }
  }
  const cells: Omit<HouseRoom, 'id' | 'name'>[] = []
  const lay = (cols: Column[], floor: 0 | 1) => {
    let x = 0
    for (const [share, col, passage] of cols) {
      const w = W * share - (passage ? PASSAGE : 0)
      let y = 0
      for (const [type, ds] of col) { cells.push({ type, floor, x, y, w, d: D * ds }); y += D * ds }
      x += w
      if (passage) { cells.push({ type: 'passage', floor, x, y: 0, w: PASSAGE, d: D }); x += PASSAGE }
    }
  }
  if (floors === 1) lay(ONE_FLOOR[bhk], 0)
  else { lay(GROUND, 0); lay(TWO_FLOORS[bhk], 1) }
  // number rooms ground floor first, then front to back, left to right, so "Bedroom 1" is downstairs at the front
  cells.sort((a, b) => a.floor - b.floor || a.y - b.y || a.x - b.x)
  const total: Partial<Record<RoomType, number>> = {}, counts: Partial<Record<RoomType, number>> = {}
  for (const c of cells) total[c.type] = (total[c.type] ?? 0) + 1
  const rooms: HouseRoom[] = cells.map(c => {
    const n = (counts[c.type] = (counts[c.type] ?? 0) + 1)
    return { id: `${c.type}${n}`, type: c.type, name: total[c.type]! > 1 && c.type !== 'stairs' ? `${LABEL[c.type]} ${n}` : LABEL[c.type], floor: c.floor, x: round(c.x), y: round(c.y), w: round(c.w), d: round(c.d) }
  })
  const open = rooms.filter(r => r.type === 'terrace').reduce((s, r) => s + r.w * r.d, 0)
  return { bhk, plan: { bhk, floors, name: `${bhk} BHK${floors === 2 ? ' · G+1' : ''}`, rooms, width: round(W), depth: round(D), builtUpSqft: Math.round((W * D * floors - open) * SQFT) } }
}

export const plansFor = (plot: Plot) => ([2, 3, 4] as Bhk[]).map(b => planFor(plot, b))

// Areas the products cover. Bathrooms are tiled to 2.1 m; kitchens get a 0.6 m backsplash along two walls.
export const floorSqft = (r: HouseRoom) => r.w * r.d * SQFT
export const wallSqft = (r: HouseRoom) =>
  r.type === 'bath' ? Math.max(0, 2 * (r.w + r.d) * 2.1 - 1.6) * SQFT : r.type === 'kitchen' ? (r.w + r.d) * 0.6 * SQFT : 0

type Need = { floor: number; wall: number; count: number }
export function needs(plan: HousePlan, g: Group): Need {
  const rs = plan.rooms.filter(r => groupOf(r.type) === g)
  return { floor: rs.reduce((s, r) => s + floorSqft(r), 0), wall: rs.reduce((s, r) => s + wallSqft(r), 0), count: rs.length }
}

export const qtyOf = (p: Product, n: Need) =>
  p.category === 'floorTile' ? Math.ceil(n.floor * WASTAGE) : p.category === 'wallTile' ? Math.ceil(n.wall * WASTAGE) : n.count
export const costOf = (p: Product, n: Need) => p.price * qtyOf(p, n)

export type HouseLine = { group: Group; category: Category; product: Product; qty: number; cost: number }
export function houseLines(plan: HousePlan, design: HouseDesign): HouseLine[] {
  return GROUPS.flatMap(g => {
    const n = needs(plan, g.id)
    if (!n.count) return []
    return g.cats.flatMap(c => {
      const p = design[g.id]?.[c] ? byId(design[g.id]![c]!) : undefined
      return p && p.category === c ? [{ group: g.id, category: c, product: p, qty: qtyOf(p, n), cost: costOf(p, n) }] : []
    })
  })
}
export function houseTotals(plan: HousePlan, design: HouseDesign, budget: number) {
  const total = houseLines(plan, design).reduce((s, l) => s + l.cost, 0)
  return { total, remaining: budget - total, pct: budget > 0 ? (total / budget) * 100 : 0, over: total > budget }
}

export type HousePlanResult = { kind: PlanKind; design: HouseDesign; total: number; remaining: number; fits: boolean; note?: string }

// Same idea as the bathroom planner, across the whole home: start from the cheapest product for every
// group and category, then upgrade where the score gain per rupee is best, up to this plan's share of the budget.
export function makeHousePlan(kind: PlanKind, budget: number, style: Style, plan: HousePlan, pinned: HouseDesign = {}): HousePlanResult {
  const slots = GROUPS.filter(g => needs(plan, g.id).count).flatMap(g => g.cats.map(c => ({ g: g.id, c, n: needs(plan, g.id) })))
  const design: HouseDesign = {}
  const set = (g: Group, c: Category, id: string) => { (design[g] ??= {})[c] = id }
  const get = (g: Group, c: Category) => byId(design[g]![c]!)!
  for (const s of slots) {
    const pin = pinned[s.g]?.[s.c]
    if (pin && byId(pin)?.category === s.c) { set(s.g, s.c, pin); continue }
    const cheapest = [...inCategory(s.c)].sort((a, b) => a.price - b.price || styleFit(b, style) - styleFit(a, style) || a.id.localeCompare(b.id))[0]
    set(s.g, s.c, cheapest.id)
  }
  const sum = () => slots.reduce((t, s) => t + costOf(get(s.g, s.c), s.n), 0)
  if (sum() > budget) {
    const t = sum()
    return { kind, design, total: t, remaining: budget - t, fits: false, note: `The lowest-priced products for this home cost ${inr(t)}, ${inr(t - budget)} over budget. Raise the budget or pick a smaller plan.` }
  }
  const cap = Math.max(budget * CAP[kind], sum())
  for (;;) {
    const total = sum()
    let best: { s: (typeof slots)[number]; p: Product; ratio: number } | null = null
    for (const s of slots) {
      if (pinned[s.g]?.[s.c]) continue
      const cur = get(s.g, s.c)
      for (const p of inCategory(s.c)) {
        const gain = SCORE[kind](p, style) - SCORE[kind](cur, style)
        const extra = costOf(p, s.n) - costOf(cur, s.n)
        if (gain <= 0 || total + extra > cap) continue
        const ratio = gain / Math.max(extra, 1)
        if (!best || ratio > best.ratio || (ratio === best.ratio && p.id < best.p.id)) best = { s, p, ratio }
      }
    }
    if (!best) break
    set(best.s.g, best.s.c, best.p.id)
  }
  const total = sum()
  return { kind, design, total, remaining: budget - total, fits: total <= budget }
}
export const makeHousePlans = (budget: number, style: Style, plan: HousePlan, pinned: HouseDesign = {}) =>
  (['budget', 'value', 'premium'] as PlanKind[]).map(k => makeHousePlan(k, budget, style, plan, pinned))

export const catName = (c: Category) => CATEGORIES.find(x => x.id === c)!.name

/* ---------- Doors and windows ---------- */
export type Opening = { kind: 'door' | 'window' | 'entrance' | 'gate'; floor: 0 | 1; axis: 'x' | 'y'; x: number; y: number; width: number; rooms: string[] }
// axis 'x': the opening runs along x (on a wall at constant y); 'y': along y (on a wall at constant x). x, y = centre.
const EPS = 0.05
const DOOR_TO: Partial<Record<RoomType, RoomType[]>> = { // who each room opens into, best first
  sitout: ['living'], dining: ['living', 'kitchen'], kitchen: ['dining', 'living', 'work'], work: ['kitchen', 'dining'],
  bedroom: ['dining', 'living', 'passage', 'upper', 'bedroom', 'kitchen'], bath: ['bedroom', 'dining', 'living', 'kitchen'],
  pooja: ['dining', 'living'], parking: ['sitout'], stairs: ['living', 'dining', 'passage'], upper: ['passage'],
  balcony: ['passage', 'upper', 'bedroom'], terrace: ['passage', 'upper'],
}
function shared(a: HouseRoom, b: HouseRoom): { axis: 'x' | 'y'; x: number; y: number; len: number } | null {
  if (a.floor !== b.floor) return null
  for (const [ea, eb] of [[a.x + a.w, b.x], [b.x + b.w, a.x]]) if (Math.abs(ea - eb) < EPS) {
    const lo = Math.max(a.y, b.y), hi = Math.min(a.y + a.d, b.y + b.d)
    if (hi - lo > EPS) return { axis: 'y', x: ea, y: (lo + hi) / 2, len: hi - lo }
  }
  for (const [ea, eb] of [[a.y + a.d, b.y], [b.y + b.d, a.y]]) if (Math.abs(ea - eb) < EPS) {
    const lo = Math.max(a.x, b.x), hi = Math.min(a.x + a.w, b.x + b.w)
    if (hi - lo > EPS) return { axis: 'x', x: (lo + hi) / 2, y: ea, len: hi - lo }
  }
  return null
}

export function openings(plan: HousePlan): Opening[] {
  const out: Opening[] = []
  const linked = new Set<string>()
  const key = (a: string, b: string) => [a, b].sort().join('|')
  for (const r of plan.rooms) {
    for (const want of DOOR_TO[r.type] ?? []) {
      const n = plan.rooms
        .filter(o => o !== r && o.type === want && !linked.has(key(r.id, o.id)))
        .map(o => ({ o, s: shared(r, o) }))
        .filter(c => c.s && c.s.len >= 1)
        .sort((p, q) => q.s!.len - p.s!.len)[0]
      // a bathroom attaches to one room only; a bedroom never opens into a bathroom except its own
      if (r.type === 'bath' && out.some(d => d.kind === 'door' && d.rooms.includes(r.id))) break
      if (!n) continue
      const width = r.type === 'bath' ? 0.75 : 0.9
      out.push({ kind: 'door', floor: r.floor, axis: n.s!.axis, x: n.s!.x, y: n.s!.y, width, rooms: [r.id, n.o.id] })
      linked.add(key(r.id, n.o.id))
      break
    }
  }
  const front = plan.rooms.find(r => r.type === 'sitout') ?? plan.rooms.find(r => r.type === 'living')!
  out.push({ kind: 'entrance', floor: 0, axis: 'x', x: front.x + front.w / 2, y: 0, width: 1.1, rooms: [front.id] })
  // the car drives in from the road
  for (const r of plan.rooms.filter(x => x.type === 'parking' && x.y < EPS)) out.push({ kind: 'gate', floor: 0, axis: 'x', x: r.x + r.w / 2, y: 0, width: Math.min(2.7, r.w * 0.85), rooms: [r.id] })
  // windows on outside walls (not the sit-out, which is open, and not where the entrance is)
  for (const r of plan.rooms) {
    if (['sitout', 'work', 'parking', 'stairs', 'passage', 'balcony', 'terrace'].includes(r.type)) continue
    const edges: [boolean, 'x' | 'y', number, number, number][] = [
      [r.y < EPS && r.id !== front.id, 'x', r.x + r.w / 2, 0, r.w], [Math.abs(r.y + r.d - plan.depth) < EPS, 'x', r.x + r.w / 2, plan.depth, r.w],
      [r.x < EPS, 'y', 0, r.y + r.d / 2, r.d], [Math.abs(r.x + r.w - plan.width) < EPS, 'y', plan.width, r.y + r.d / 2, r.d],
    ]
    for (const [outside, axis, x, y, len] of edges) if (outside && len >= 1.2)
      out.push({ kind: 'window', floor: r.floor, axis, x, y, width: r.type === 'bath' ? 0.6 : Math.min(1.5, len * 0.45), rooms: [r.id] })
  }
  return out
}

// Rooms reachable from the entrance through doors (used to check every plan is livable).
export function reachable(plan: HousePlan, ops = openings(plan)) {
  const start = ops.find(o => o.kind === 'entrance')!.rooms[0]
  const seen = new Set([start])
  for (let grew = true; grew;) {
    grew = false
    for (const d of ops) if (d.kind === 'door' && d.rooms.some(id => seen.has(id))) for (const id of d.rooms) if (!seen.has(id)) { seen.add(id); grew = true }
    // the staircase joins the floors
    if (plan.rooms.some(r => r.type === 'stairs' && seen.has(r.id))) for (const r of plan.rooms) if (r.type === 'stairs' && !seen.has(r.id)) { seen.add(r.id); grew = true }
  }
  return seen
}

export const ftIn = (m: number) => { const t = Math.round(m * 39.3701); return t % 12 ? `${Math.floor(t / 12)}'-${t % 12}"` : `${t / 12}'` }

/* ---------- Walkthrough ---------- */
export type Waypoint = { x: number; y: number; floor: 0 | 1; room: string; stop: boolean; look?: { x: number; y: number } }
const centre = (r: HouseRoom) => ({ x: r.x + r.w / 2, y: r.y + r.d / 2 })

// Rooms next to each other through a door (and the two staircases, joined by the stairs).
function doorGraph(plan: HousePlan, ops: Opening[]) {
  const g = new Map<string, { to: string; at?: Opening }[]>()
  const add = (a: string, b: string, at?: Opening) => { (g.get(a) ?? g.set(a, []).get(a)!).push({ to: b, at }) }
  for (const d of ops) if (d.kind === 'door') { add(d.rooms[0], d.rooms[1], d); add(d.rooms[1], d.rooms[0], d) }
  const st = plan.rooms.filter(r => r.type === 'stairs')
  if (st.length === 2) { add(st[0].id, st[1].id); add(st[1].id, st[0].id) }
  return g
}

// A guided walk: in at the front door, through every room in the order you would meet them, upstairs last.
// Passages and staircases are walked through, not stopped in.
export function tour(plan: HousePlan, ops = openings(plan)): Waypoint[] {
  const g = doorGraph(plan, ops)
  const byId = new Map(plan.rooms.map(r => [r.id, r]))
  const start = ops.find(o => o.kind === 'entrance')!
  const startRoom = byId.get(start.rooms[0])!
  // visiting order: breadth-first from the entrance, ground floor before first floor
  const order: string[] = []
  const seen = new Set([startRoom.id])
  for (let q = [startRoom.id]; q.length;) {
    const id = q.shift()!
    order.push(id)
    const next = (g.get(id) ?? []).map(e => e.to).filter(t => !seen.has(t))
      .sort((a, b) => byId.get(a)!.floor - byId.get(b)!.floor)
    for (const t of next) { seen.add(t); q.push(t) }
  }
  order.sort((a, b) => byId.get(a)!.floor - byId.get(b)!.floor) // stable: keeps breadth-first order within a floor
  const stops = order.filter(id => !['passage', 'stairs'].includes(byId.get(id)!.type))
  // shortest door-to-door route between two rooms
  const route = (from: string, to: string) => {
    const prev = new Map<string, { from: string; at?: Opening }>([[from, { from }]])
    for (let q = [from]; q.length && !prev.has(to);) {
      const id = q.shift()!
      for (const e of g.get(id) ?? []) if (!prev.has(e.to)) { prev.set(e.to, { from: id, at: e.at }); q.push(e.to) }
    }
    const hops: { room: string; from: string; at?: Opening }[] = []
    for (let id = to; id !== from; id = prev.get(id)!.from) hops.unshift({ room: id, from: prev.get(id)!.from, at: prev.get(id)!.at })
    return hops
  }
  const pts: Waypoint[] = [{ x: start.x, y: -1.5, floor: 0, room: startRoom.id, stop: false }, { ...centre(startRoom), floor: 0, room: startRoom.id, stop: true }]
  let here = startRoom.id
  for (const id of stops.slice(1)) {
    for (const h of route(here, id)) {
      const r = byId.get(h.room)!
      if (h.at) {
        // walk up to the doorway square-on, through it, and a step into the next room
        const d = h.at, side = (room: HouseRoom) => (d.axis === 'x' ? Math.sign(centre(room).y - d.y) : Math.sign(centre(room).x - d.x))
        const off = (room: HouseRoom, k: number) => (d.axis === 'x' ? { x: d.x, y: d.y + side(room) * k } : { x: d.x + side(room) * k, y: d.y })
        const before = byId.get(h.from)!, step = Math.min(0.6, Math.min(before.w, before.d, r.w, r.d) / 2 - 0.1)
        pts.push({ ...off(before, step), floor: r.floor, room: h.from, stop: false })
        pts.push({ x: d.x, y: d.y, floor: r.floor, room: h.room, stop: false })
        pts.push({ ...off(r, step), floor: r.floor, room: h.room, stop: false })
      }
      else pts.push({ ...centre(r), floor: r.floor, room: h.room, stop: false }) // up the stairs: same spot, next floor
      if (h.room !== id) pts.push({ ...centre(r), floor: r.floor, room: h.room, stop: false })
    }
    // stop just inside the door you came in by and look across the room, the way a photographer frames it
    const target = byId.get(id)!, last = pts[pts.length - 1]
    // fixtures and furniture stand against the back wall: look there, unless you came in right next to it
    const feature = { x: target.x + target.w / 2, y: target.y + target.d * 0.85 }
    const look = (p: { x: number; y: number }) => (Math.hypot(feature.x - p.x, feature.y - p.y) >= 1.6 ? feature : centre(target))
    if (last.room === id && !last.stop) Object.assign(last, { stop: true, look: look(last) })
    else pts.push({ ...centre(target), floor: target.floor, room: id, stop: true })
    here = id
  }
  return pts
}

// Free walking: you can stand anywhere inside a room (away from its walls) or in a doorway.
export function canStand(plan: HousePlan, floor: 0 | 1, x: number, y: number, ops = openings(plan), margin = 0.3) {
  if (plan.rooms.some(r => r.floor === floor && x > r.x + margin && x < r.x + r.w - margin && y > r.y + margin && y < r.y + r.d - margin)) return true
  return ops.some(o => o.floor === floor && (o.kind === 'door' || o.kind === 'entrance') &&
    (o.axis === 'x' ? Math.abs(x - o.x) < o.width / 2 - 0.1 && Math.abs(y - o.y) < margin + 0.1 : Math.abs(y - o.y) < o.width / 2 - 0.1 && Math.abs(x - o.x) < margin + 0.1))
}
