// Whole-home planner: plot -> concept floor plans -> products for every room within one budget.
// Pure functions, no randomness. Prices come from the catalogue; quantities from room sizes.
import { CATEGORIES, byId, inCategory, inr } from '../lib/catalogue.ts'
import type { Category, Product, Style } from '../lib/catalogue.ts'
import { CAP, SCORE, WASTAGE, styleFit } from '../lib/engine.ts'
import type { Design, PlanKind } from '../lib/engine.ts'

export type RoomType = 'sitout' | 'living' | 'dining' | 'kitchen' | 'bedroom' | 'bath' | 'work'
// x across the plot (m), y from the front (road side) to the back (m)
export type HouseRoom = { id: string; type: RoomType; name: string; x: number; y: number; w: number; d: number }
export type Facing = 'North' | 'East' | 'South' | 'West'
export type Plot = { widthFt: number; depthFt: number; facing: Facing; bedrooms: Bhk }
export type Bhk = 2 | 3 | 4
export type HousePlan = { bhk: Bhk; name: string; rooms: HouseRoom[]; width: number; depth: number; builtUpSqft: number }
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
const AREA: Record<Bhk, { min: number; target: number }> = { 2: { min: 650, target: 950 }, 3: { min: 1000, target: 1350 }, 4: { min: 1400, target: 1850 } } // sq.ft, single floor
export const MAX_PLOT_FT = 300

// Rows from the front of the house to the back: [depth share, [room type, width share]...]
type Row = [number, [RoomType, number][]]
const TEMPLATES: Record<Bhk, Row[]> = {
  2: [[0.3, [['sitout', 0.3], ['living', 0.7]]], [0.34, [['kitchen', 0.35], ['dining', 0.4], ['bath', 0.25]]], [0.36, [['bedroom', 0.45], ['bath', 0.2], ['bedroom', 0.35]]]],
  3: [[0.27, [['sitout', 0.25], ['living', 0.75]]], [0.33, [['kitchen', 0.3], ['dining', 0.42], ['bath', 0.28]]], [0.4, [['bedroom', 0.3], ['bath', 0.14], ['bedroom', 0.28], ['bedroom', 0.28]]]],
  4: [[0.25, [['sitout', 0.2], ['living', 0.5], ['bedroom', 0.3]]], [0.35, [['kitchen', 0.28], ['dining', 0.37], ['bath', 0.15], ['work', 0.2]]], [0.4, [['bedroom', 0.3], ['bath', 0.15], ['bedroom', 0.28], ['bedroom', 0.27]]]],
}
const LABEL: Record<RoomType, string> = { sitout: 'Sit-out', living: 'Living', dining: 'Dining', kitchen: 'Kitchen', bedroom: 'Bedroom', bath: 'Bathroom', work: 'Work area' }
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
  let W = plot.widthFt * FT - 2 * SETBACK.side
  let D = plot.depthFt * FT - SETBACK.front - SETBACK.rear
  if (W < 6 || D < 6) return { bhk, reason: 'The plot is too narrow once the building setbacks are left' }
  const area = W * D * SQFT
  if (area < AREA[bhk].min) return { bhk, reason: `Needs about ${AREA[bhk].min} sq.ft; this plot allows ${Math.floor(area)} sq.ft on one floor` }
  if (area > AREA[bhk].target) { // big plot: keep a sensible house size (a little deeper than wide), the rest is garden
    const m2 = AREA[bhk].target / SQFT
    W = Math.min(W, Math.sqrt(m2 * 0.85)); D = m2 / W
    if (D > plot.depthFt * FT - SETBACK.front - SETBACK.rear) { D = plot.depthFt * FT - SETBACK.front - SETBACK.rear; W = m2 / D }
  }
  const rooms: HouseRoom[] = []
  const counts: Partial<Record<RoomType, number>> = {}
  const total: Partial<Record<RoomType, number>> = {}
  for (const [, cells] of TEMPLATES[bhk]) for (const [t] of cells) total[t] = (total[t] ?? 0) + 1
  let y = 0
  for (const [share, cells] of TEMPLATES[bhk]) {
    const d = D * share
    let x = 0
    for (const [type, ws] of cells) {
      const w = W * ws
      const n = (counts[type] = (counts[type] ?? 0) + 1)
      rooms.push({ id: `${type}${n}`, type, name: total[type]! > 1 ? `${LABEL[type]} ${n}` : LABEL[type], x: round(x), y: round(y), w: round(w), d: round(d) })
      x += w
    }
    y += d
  }
  return { bhk, plan: { bhk, name: `${bhk} BHK`, rooms, width: round(W), depth: round(D), builtUpSqft: Math.round(W * D * SQFT) } }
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
