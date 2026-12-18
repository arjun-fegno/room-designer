// Whole-home planner: plot -> concept floor plans -> products for every room within one budget.
// Pure functions, no randomness. Prices come from the catalogue; quantities from room sizes.
import { CATEGORIES, byId, inCategory, inr } from '../lib/catalogue.ts'
import type { Category, Product, Style } from '../lib/catalogue.ts'
import { CAP, SCORE, WASTAGE, styleFit } from '../lib/engine.ts'
import type { Design, PlanKind } from '../lib/engine.ts'

export type RoomType = 'sitout' | 'living' | 'dining' | 'kitchen' | 'bedroom' | 'bath' | 'work' | 'pooja' | 'parking' | 'stairs' | 'passage' | 'balcony' | 'terrace' | 'upper' | 'study' | 'store'
// x across the plot (m), y from the front (road side) to the back (m)
export type HouseRoom = { id: string; type: RoomType; name: string; floor: 0 | 1; x: number; y: number; w: number; d: number }
export type Facing = 'North' | 'East' | 'South' | 'West'
export type Floors = 1 | 2
export type Plot = { widthFt: number; depthFt: number; facing: Facing; bedrooms: Bhk; floors?: Floors }
export type Bhk = 2 | 3 | 4
export type HousePlan = { bhk: Bhk; floors: Floors; name: string; rooms: HouseRoom[]; width: number; depth: number; builtUpSqft: number; layout?: Layout; edited?: boolean }
// The plan's editable layout: for each floor, columns left to right; each column has rooms front to back.
// Shares are fractions of the house width (columns) or depth (rooms in a column). Edits change the layout and redraw the plan.
export type LayoutCell = { type: RoomType; share: number; name?: string }
export type LayoutColumn = { share: number; passage?: boolean; cells: LayoutCell[] }
export type Layout = LayoutColumn[][]
export type PlanResult = { bhk: Bhk; plan?: HousePlan; reason?: string }

// Rooms of one kind share their products: one floor tile for living areas and bedrooms, one set for all bathrooms.
export type Group = 'living' | 'bath' | 'kitchen'
export type HouseDesign = Partial<Record<Group, Design>> & { byRoom?: Record<string, Design>; opts?: Record<string, string> } // byRoom: a room's own products, over its group's
// How the tiles and fittings are laid and finished, per room id or per group (the room's own wins):
// "pattern:<k>" straight | diagonal | herringbone, "grout:<k>" a colour, "height:<k>" dado (2.1 m) | full, "tap:<k>" chrome | black | gold,
// and "wall:<room>:<front|back|left|right>" a wall tile product id for one wall.
export const TILE_OPTS = {
  pattern: { straight: { name: 'Straight', waste: 1 }, diagonal: { name: 'Diagonal', waste: 1.1 }, herringbone: { name: 'Herringbone', waste: 1.15 } },
  grout: { '#f4f1ea': 'White', '#9a9a96': 'Grey', '#2b2b2b': 'Black' },
  height: { full: 'To the ceiling', dado: 'Up to 2.1 m' },
  tap: { chrome: { name: 'Chrome', hex: '#c9ccd0' }, black: { name: 'Matte black', hex: '#2a2a2c' }, gold: { name: 'Brushed gold', hex: '#c9a55c' } },
} as const
export const optFor = (design: HouseDesign, key: string, r: { id: string; type: RoomType }) => design.opts?.[`${key}:${r.id}`] ?? design.opts?.[`${key}:${groupOf(r.type)}`]
// The products one room uses: its own picks over its group's
export const forRoom = (design: HouseDesign, r: { id: string; type: RoomType }): HouseDesign => {
  const own = design.byRoom?.[r.id]; if (!own) return design
  const g = groupOf(r.type); return { ...design, [g]: { ...design[g], ...own } }
}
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
const GROUND: Column[] = [[0.625, [['sitout', 0.16], ['living', 0.36], ['dining', 0.4], ['pooja', 0.08]]], [0.375, [['parking', 0.2], ['stairs', 0.26], ['bath', 0.2], ['kitchen', 0.34]]]]
const UP_RIGHT: Column = [0.375, [['balcony', 0.2], ['stairs', 0.26], ['bath', 0.14], ['bedroom', 0.4]]]
const TWO_FLOORS: Record<Bhk, Column[]> = {
  2: [[0.625, [['bedroom', 0.5], ['upper', 0.5]], true], UP_RIGHT],
  3: [[0.625, [['bedroom', 0.45], ['bath', 0.15], ['bedroom', 0.4]], true], UP_RIGHT],
  4: [[0.625, [['bedroom', 0.34], ['bath', 0.12], ['bedroom', 0.28], ['bedroom', 0.26]], true], UP_RIGHT],
}
const LABEL: Record<RoomType, string> = { sitout: 'Sit-out', living: 'Living', dining: 'Dining', kitchen: 'Kitchen', bedroom: 'Bedroom', bath: 'Bathroom', work: 'Work area', pooja: 'Pooja', parking: 'Car parking', stairs: 'Staircase', passage: 'Passage', balcony: 'Balcony', terrace: 'Open terrace', upper: 'Family living', study: 'Study', store: 'Store room' }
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
  const layout: Layout = (floors === 1 ? [ONE_FLOOR[bhk]] : [GROUND, TWO_FLOORS[bhk]]).map(cols => cols.map(([share, col, passage]) => ({ share, passage, cells: col.map(([type, share]) => ({ type, share })) })))
  return { bhk, plan: layPlan(bhk, floors, W, D, layout) }
}

// Draw the rooms of a layout inside a W x D metre house.
export function layPlan(bhk: Bhk, floors: Floors, W: number, D: number, layout: Layout, edited = false): HousePlan {
  const cells: (Omit<HouseRoom, 'id' | 'name'> & { label?: string; at: [number, number, number] })[] = []
  layout.forEach((cols, fi) => {
    const floor = fi as 0 | 1
    const ws = cols.reduce((s, c) => s + c.share, 0)
    let x = 0
    cols.forEach((col, ci) => {
      const w = W * col.share / ws - (col.passage ? PASSAGE : 0)
      const ds = col.cells.reduce((s, c) => s + c.share, 0)
      let y = 0
      col.cells.forEach((c, ri) => { const d = D * c.share / ds; cells.push({ type: c.type, floor, x, y, w, d, label: c.name, at: [fi, ci, ri] }); y += d })
      x += w
      if (col.passage) { cells.push({ type: 'passage', floor, x, y: 0, w: PASSAGE, d: D, at: [fi, ci, -1] }); x += PASSAGE }
    })
  })
  // number rooms ground floor first, then front to back, left to right, so "Bedroom 1" is downstairs at the front
  cells.sort((a, b) => a.floor - b.floor || a.y - b.y || a.x - b.x)
  const total: Partial<Record<RoomType, number>> = {}, counts: Partial<Record<RoomType, number>> = {}
  for (const c of cells) total[c.type] = (total[c.type] ?? 0) + 1
  const rooms: HouseRoom[] = cells.map(c => {
    const n = (counts[c.type] = (counts[c.type] ?? 0) + 1)
    return { id: `${c.type}${n}`, type: c.type, name: c.label ?? (total[c.type]! > 1 && c.type !== 'stairs' ? `${LABEL[c.type]} ${n}` : LABEL[c.type]), floor: c.floor, x: round(c.x), y: round(c.y), w: round(c.w), d: round(c.d), at: c.at } as HouseRoom
  })
  const open = rooms.filter(r => r.type === 'terrace').reduce((s, r) => s + r.w * r.d, 0)
  const bedrooms = rooms.filter(r => r.type === 'bedroom').length as Bhk
  const b = (bedrooms >= 1 ? bedrooms : bhk) as Bhk
  return { bhk: b, floors, name: `${b} BHK${floors === 2 ? ' · G+1' : ''}${edited ? ' · custom' : ''}`, rooms, width: round(W), depth: round(D), builtUpSqft: Math.round((W * D * floors - open) * SQFT), layout, edited }
}

/* ---------- Editing a plan (by voice through Aria, or by hand) ---------- */
// Strict placement rules (checked on every plan, whoever drew it)
const GROUND_ONLY: RoomType[] = ['parking', 'sitout', 'kitchen', 'living', 'dining', 'work']
const UPPER_ONLY: RoomType[] = ['balcony', 'upper', 'passage', 'terrace'].filter(t => t !== 'passage' && t !== 'terrace') as RoomType[]
const AT_ROAD: RoomType[] = ['parking', 'sitout']
// Usual room sizes in metres (width, depth) for rooms added to a plan
const ROOM_SIZE: Partial<Record<RoomType, [number, number]>> = {
  parking: [3, 5.5], sitout: [3, 2], bedroom: [3.3, 3.6], bath: [1.6, 2.4], pooja: [1.5, 1.8], study: [2.7, 3], store: [1.5, 2],
  work: [2.4, 2.4], kitchen: [3, 3.3], dining: [3.3, 3.3], living: [4, 4], balcony: [3, 1.5], upper: [3.5, 3.5], terrace: [3, 3],
}
// A layout in metres: column shares are widths, cell shares are depths. Columns that come out shorter than the house
// are padded at the back (never in front of the stairs), so every column is the full depth.
type MCol = LayoutColumn
function toMetres(plan: HousePlan): Layout {
  return plan.layout!.map(cols => {
    const ws = cols.reduce((s, c) => s + c.share, 0)
    return cols.map(c => { const ds = c.cells.reduce((s, x) => s + x.share, 0); return { ...c, share: plan.width * c.share / ws, cells: c.cells.map(x => ({ ...x, share: plan.depth * x.share / ds })) } })
  })
}
const cloneM = (l: Layout): Layout => l.map(f => f.map(c => ({ ...c, cells: c.cells.map(x => ({ ...x })) })))
function fromMetres(m: Layout): { L: Layout; W: number; D: number } {
  const W = Math.max(...m.map(f => f.reduce((s, c) => s + c.share, 0)))
  const D = Math.max(...m.flat().map(c => c.cells.reduce((s, x) => s + x.share, 0)))
  for (const f of m) for (const c of f) {
    const gap = D - c.cells.reduce((s, x) => s + x.share, 0)
    if (gap > 0.001) { const pick = [...c.cells].filter(x => !['stairs', 'passage', 'pooja', 'bath', 'store'].includes(x.type)).sort((a, b) => b.share - a.share)[0] ?? c.cells[c.cells.length - 1]; pick.share += gap } // the biggest room takes the extra depth
  }
  for (const f of m) { const gap = W - f.reduce((s, c) => s + c.share, 0); if (gap > 0.001) f[f.length - 1].share += gap }
  return { L: m, W, D }
}
export const ROOM_TYPES = Object.keys(LABEL) as RoomType[]
export const roomLabel = (t: RoomType) => LABEL[t]
const FIXED: RoomType[] = ['stairs', 'passage'] // the staircase must line up on both floors
const clone = (l: Layout): Layout => l.map(f => f.map(c => ({ ...c, cells: c.cells.map(x => ({ ...x })) })))
const where = (plan: HousePlan, id: string) => (plan.rooms.find(r => r.id === id) as (HouseRoom & { at?: [number, number, number] }) | undefined)?.at
export type PlanEdit =
  | { op: 'resize'; room: string; width_ft?: number; depth_ft?: number; bigger?: boolean }
  | { op: 'add'; type: RoomType; near?: string; name?: string }
  | { op: 'remove'; room: string }
  | { op: 'swap'; room: string; with: string }
  | { op: 'change'; room: string; type?: RoomType; name?: string }
  | { op: 'house'; width_ft?: number; depth_ft?: number }

// Apply one edit. Returns the new plan, or why it can't be done. maxW/maxD: the most the plot allows, in metres.
export function editPlan(plan: HousePlan, e: PlanEdit, maxW: number, maxD: number): { plan?: HousePlan; error?: string; did?: string; warnings?: string[] } {
  if (!plan.layout) return { error: 'This plan cannot be edited; draw it again first' }
  const L = clone(plan.layout)
  let W = plan.width, D = plan.depth
  const room = 'room' in e ? plan.rooms.find(r => r.id === e.room) : undefined
  if ('room' in e && !room) return { error: `No room ${e.room}. Rooms: ${plan.rooms.map(r => `${r.id} (${r.name})`).join(', ')}` }
  const at = room ? where(plan, room.id) : undefined
  if (room && (!at || at[2] < 0)) return { error: `The ${room.name} cannot be changed` }
  const MIN = 1.8 // m, smallest room side
  const done = (did: string) => {
    const p = layPlan(plan.bhk, plan.floors, W, D, L, true)
    if (e.op === 'resize') { const n = p.rooms.find(r => r.id === room!.id); if (n) did = `${n.name} is now ${Math.round(n.w / FT)} × ${Math.round(n.d / FT)} ft` }
    // too small = under the limit AND made smaller by this edit (a room that was already tight doesn't block every edit)
    const was = new Map(plan.rooms.map(r => [r.id, r]))
    const tiny = p.rooms.find(r => { if (r.type === 'passage' || r.type === 'stairs' || (r.w >= MIN - 0.01 && r.d >= 1.19)) return false; const b = was.get(r.id); return !b || r.w < b.w - 0.05 || r.d < b.d - 0.05 })
    if (tiny) { const n = p.rooms.find(r => r.id === tiny.id)!; return { error: `That would make the ${n.name} only ${Math.round(n.w / FT)} × ${Math.round(n.d / FT)} ft, too small to use. Try a smaller change or remove a room first.` } }
    const bad = checkPlan(p)
    if (bad) return { error: bad }
    const before = new Set(planWarnings(plan))
    return { plan: p, did, warnings: planWarnings(p).filter(x => !before.has(x)) }
  }
  switch (e.op) {
    case 'resize': {
      const [f, ci, ri] = at!, col = L[f][ci], ds = col.cells.reduce((s, c) => s + c.share, 0)
      if (FIXED.includes(room!.type)) return { error: 'The staircase size is fixed' }
      if (e.depth_ft || (e.bigger !== undefined && !e.width_ft)) { // front-to-back: take from / give to the other rooms in the column
        const want = e.depth_ft ? e.depth_ft * FT : room!.d * (e.bigger ? 1.2 : 0.83)
        const delta = (want - room!.d) / D * ds
        const others = col.cells.filter((_, i) => i !== ri && !FIXED.includes(col.cells[i].type)), os = others.reduce((s, c) => s + c.share, 0)
        if (!os || os - delta <= 0) return { error: 'No space left in that part of the house' }
        if (delta > 0) {
          // growing: take only from rooms with depth to spare (above 1.3 m), and grow as much as fits
          const minShare = 1.3 / D * ds, spare = others.map(c => Math.max(0, c.share - minShare)), sp = spare.reduce((a, b) => a + b, 0)
          if (sp < delta * 0.25) return { error: 'No space left in that part of the house; make another room in that row smaller first' }
          const d2 = Math.min(delta, sp)
          others.forEach((c, i) => { c.share -= d2 * spare[i] / sp }); col.cells[ri].share += d2
        } else { others.forEach(c => { c.share -= delta * c.share / os }); col.cells[ri].share += delta }
      }
      if (e.width_ft) { // side to side: the whole column changes, the others give or take
        if (L.length === 2) return { error: 'On a two-floor house, widths are tied to the floor above; change the depth instead' }
        const ws = L[f].reduce((s, c) => s + c.share, 0), delta = (e.width_ft * FT - room!.w) / W * ws
        const others = L[f].filter((_, i) => i !== ci), os = others.reduce((s, c) => s + c.share, 0)
        if (os - delta <= 0) return { error: 'No space left across the house' }
        others.forEach(c => { c.share -= delta * c.share / os }); L[f][ci].share += delta
      }
      return done('')
    }
    case 'add': {
      const near = e.near ? plan.rooms.find(r => r.id === e.near) : undefined, a = near && where(plan, near.id)
      const front = e.type === 'parking' || e.type === 'sitout'
      if (!front && (!near || !a || a[2] < 0)) return { error: `Say which room to put it next to. Rooms: ${plan.rooms.map(r => `${r.id} (${r.name})`).join(', ')}` }
      if (near && FIXED.includes(near.type)) return { error: 'Pick a room other than the staircase' }
      const [rw, rd] = ROOM_SIZE[e.type] ?? [3, 3]
      const tries: { L: Layout; W: number; D: number; where: string }[] = []
      const M = toMetres(plan)
      if (front) { // at the road: in front of a ground-floor column (the outer ones first), or as a new column on the side
        const g = M[0], order = [...g.keys()].sort((x, y) => Number(y === 0 || y === g.length - 1) - Number(x === 0 || x === g.length - 1))
        for (const ci of order) { if (AT_ROAD.includes(g[ci].cells[0].type)) continue; const m = cloneM(M); m[0][ci].cells.unshift({ type: e.type, share: rd, name: e.name }); tries.push({ ...fromMetres(m), where: `at the front, ${ci === 0 ? 'on the left' : ci === g.length - 1 ? 'on the right' : 'in the middle'}` }) }
        for (const side of ['right', 'left'] as const) {
          const m = cloneM(M), Dm = plan.depth
          const col = (f: number): MCol => f === 0
            ? { share: rw, cells: [{ type: e.type, share: Math.min(rd, Dm) }, ...(Dm - rd >= 2 ? [{ type: 'work' as RoomType, share: Dm - rd, name: 'Utility' }] : [])] }
            : { share: rw, cells: [{ type: 'terrace', share: Dm }] }
          m.forEach((f, fi) => side === 'right' ? f.push(col(fi)) : f.unshift(col(fi)))
          tries.push({ ...fromMetres(m), where: `along the ${side} side` })
        }
      } else {
        const [f, ci, ri] = a!
        for (const at of [ri + 1, ri, M[f][ci].cells.length]) { const m = cloneM(M); m[f][ci].cells.splice(at, 0, { type: e.type, share: rd, name: e.name }); tries.push({ ...fromMetres(m), where: `next to ${near!.name}` }) }
        // last resort when the plot is full: take the space from that room
        // also use the free strip at the back of the plot first
        for (const at of [ri + 1, M[f][ci].cells.length]) {
          const m = cloneM(M), cell = m[f][ci].cells[ri], free = Math.max(0, maxD - plan.depth), take = Math.min(Math.max(0, rd - free), cell.share - 2.1)
          if (take < 0 || take + free < 1.5) continue
          cell.share -= take; m[f][ci].cells.splice(at, 0, { type: e.type, share: take + free, name: e.name })
          tries.push({ ...fromMetres(m), where: `next to ${near!.name}${take > 0.1 ? `, taking ${Math.round(take / FT)} ft from it` : ''}` })
        }
      }
      let why = ''
      for (const t of tries) {
        if (t.W > maxW + 0.01 || t.D > maxD + 0.01) { why ||= 'plot'; continue }
        L.splice(0, L.length, ...t.L); W = t.W; D = t.D
        const r = done(`Added ${e.name ?? LABEL[e.type]} (${Math.round(rw / FT)} × ${Math.round(rd / FT)} ft) ${t.where}; the house is now ${Math.round(W / FT)} × ${Math.round(D / FT)} ft`)
        if (r.plan) return r
        why = r.error ?? why
      }
      L.splice(0, L.length, ...clone(plan.layout)); W = plan.width; D = plan.depth
      const big = [...plan.rooms].filter(r => ['living', 'dining', 'bedroom', 'upper'].includes(r.type)).sort((x, y) => y.w * y.d - x.w * x.d)[0]
      return { error: why === 'plot'
        ? `No free space left on the plot: the house can be at most ${Math.round(maxW / FT)} × ${Math.round(maxD / FT)} ft here and a ${LABEL[e.type].toLowerCase()} needs about ${Math.round(rw / FT)} × ${Math.round(rd / FT)} ft. Offer the customer: make the ${big?.name ?? 'largest room'} smaller to make room, remove a room they need less, ${plan.floors === 1 ? 'or move bedrooms to a second floor' : 'or put it on the other floor'}.`
        : `It does not fit there: ${why}. Try next to a different room.` }
    }
    case 'remove': {
      const [f, ci, ri] = at!, col = L[f][ci]
      if (FIXED.includes(room!.type)) return { error: 'The staircase cannot be removed on a two-floor house' }
      if (col.cells.length === 1) return { error: 'That room fills a whole side of the house; change it to another room instead' }
      const gone = col.cells.splice(ri, 1)[0]
      const to = col.cells[ri - 1] && !FIXED.includes(col.cells[ri - 1].type) ? ri - 1 : Math.min(ri, col.cells.length - 1)
      col.cells[to].share += gone.share
      return done(`Removed ${room!.name}; ${col.cells[to].name ?? LABEL[col.cells[to].type]} got the space`)
    }
    case 'swap': {
      const other = plan.rooms.find(r => r.id === e.with), b = other && where(plan, other.id)
      if (!other || !b || b[2] < 0) return { error: `No room ${e.with}` }
      if (FIXED.includes(room!.type) || FIXED.includes(other.type)) return { error: 'The staircase cannot move' }
      const A = L[at![0]][at![1]].cells[at![2]], B = L[b[0]][b[1]].cells[b[2]]
      ;[A.type, B.type, A.name, B.name] = [B.type, A.type, B.name, A.name]
      return done(`Swapped ${room!.name} and ${other.name}`)
    }
    case 'change': {
      if (FIXED.includes(room!.type) || (e.type && FIXED.includes(e.type))) return { error: 'The staircase cannot change' }
      const c = L[at![0]][at![1]].cells[at![2]]
      if (e.type) { c.type = e.type; if (!e.name) delete c.name }
      if (e.name) c.name = e.name.slice(0, 30)
      return done(`${room!.name} is now ${e.name ?? LABEL[e.type!]}`)
    }
    case 'house': {
      if (e.width_ft) W = Math.min(e.width_ft * FT, maxW)
      if (e.depth_ft) D = Math.min(e.depth_ft * FT, maxD)
      const capped = (e.width_ft && e.width_ft * FT > maxW) || (e.depth_ft && e.depth_ft * FT > maxD)
      return done(`House is now ${Math.round(W / FT)} × ${Math.round(D / FT)} ft${capped ? ' (the most the plot allows)' : ''}`)
    }
  }
}
// The most the house can be on this plot, in metres
export const buildable = (p: Plot) => { const sb = setbacksFor(p); return { W: p.widthFt * FT - 2 * sb.side, D: p.depthFt * FT - sb.front - sb.rear } }

export const plansFor = (plot: Plot) => ([2, 3, 4] as Bhk[]).map(b => planFor(plot, b))

// Areas the products cover. Bathrooms are tiled to 2.1 m; kitchens get a 0.6 m backsplash along two walls.
export const floorSqft = (r: HouseRoom) => r.w * r.d * SQFT
export const wallSqft = (r: HouseRoom) =>
  r.type === 'bath' ? Math.max(0, 2 * (r.w + r.d) * 2.1 - 1.6) * SQFT : r.type === 'kitchen' ? (r.w + r.d) * 0.6 * SQFT : 0

type Need = { floor: number; wall: number; count: number }
export const needOf = (rs: HouseRoom[]): Need => ({ floor: rs.reduce((s, r) => s + floorSqft(r), 0), wall: rs.reduce((s, r) => s + wallSqft(r), 0), count: rs.length })
export function needs(plan: HousePlan, g: Group): Need {
  const rs = plan.rooms.filter(r => groupOf(r.type) === g)
  return { floor: rs.reduce((s, r) => s + floorSqft(r), 0), wall: rs.reduce((s, r) => s + wallSqft(r), 0), count: rs.length }
}

export const qtyOf = (p: Product, n: Need) =>
  p.category === 'floorTile' ? Math.ceil(n.floor * WASTAGE) : p.category === 'wallTile' ? Math.ceil(n.wall * WASTAGE) : n.count
export const costOf = (p: Product, n: Need) => p.price * qtyOf(p, n)

// one wall's tiled area: in a kitchen or bathroom its share of the room's tiled walls; elsewhere the full wall, 2.7 m high, less ~15% for openings
const EDGES4 = ['front', 'back', 'left', 'right'] as const
const ownWallSqft = (r: HouseRoom, e: string) => {
  const len = e === 'front' || e === 'back' ? r.w : r.d
  return groupOf(r.type) === 'living' ? len * 2.7 * 0.85 * SQFT : wallSqft(r) * len / (2 * (r.w + r.d))
}
export type HouseLine = { group: Group; category: Category; product: Product; qty: number; cost: number }
export function houseLines(plan: HousePlan, design: HouseDesign): HouseLine[] {
  const lines: HouseLine[] = []
  for (const g of GROUPS) {
    const rooms = plan.rooms.filter(r => groupOf(r.type) === g.id)
    if (!rooms.length) continue
    for (const c of g.cats) {
      // rooms with their own product for this slot, then the rest with the group's product
      const by = new Map<string, HouseRoom[]>()
      for (const r of rooms) { const id = design.byRoom?.[r.id]?.[c] ?? design[g.id]?.[c]; if (id) by.set(id, [...(by.get(id) ?? []), r]) }
      for (const [id, rs] of by) {
        const p = byId(id); if (!p || p.category !== c) continue
        // diagonal and herringbone floors cut more tiles: 10% / 15% extra
        const waste = c === 'floorTile' ? Math.max(...rs.map(r => TILE_OPTS.pattern[(optFor(design, 'pattern', r) ?? 'straight') as keyof typeof TILE_OPTS.pattern]?.waste ?? 1)) : 1
        const n = needOf(rs)
        // walls that carry their own tile are not tiled again with the room's wall tile
        if (c === 'wallTile') n.wall = Math.max(0, n.wall - rs.reduce((s, r) => s + EDGES4.reduce((t, e) => t + (design.opts?.[`wall:${r.id}:${e}`] ? ownWallSqft(r, e) : 0), 0), 0))
        lines.push({ group: g.id, category: c, product: p, qty: Math.ceil(qtyOf(p, n) * waste), cost: Math.round(costOf(p, n) * waste) })
      }
    }
  }
  // a tiled wall in any room (a feature wall in the living room or a bedroom too): that wall's area, 2.7 m high, less ~15% for openings
  for (const [k, id] of Object.entries(design.opts ?? {})) {
    const m = k.match(/^wall:(.+):(front|back|left|right)$/); if (!m) continue
    const r = plan.rooms.find(x => x.id === m[1]), p = byId(id); if (!r || !p || p.category !== 'wallTile') continue
    const sqft = ownWallSqft(r, m[2]), qty = Math.ceil(sqft * WASTAGE)
    lines.push({ group: groupOf(r.type), category: 'wallTile', product: p, qty, cost: p.price * qty })
  }
  return lines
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
  bedroom: ['dining', 'living', 'passage', 'upper', 'bedroom', 'kitchen'], bath: ['bedroom', 'dining', 'living', 'kitchen', 'passage', 'upper'],
  pooja: ['dining', 'living'], study: ['living', 'dining', 'passage', 'upper', 'bedroom'], store: ['kitchen', 'work', 'dining', 'passage'], parking: ['sitout'], stairs: ['living', 'dining', 'passage', 'upper'], upper: ['passage', 'stairs'],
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
      const width = r.type === 'bath' || r.type === 'pooja' || r.type === 'store' ? 0.7 : 0.8 // 2'4" bath/pooja, 2'8" rooms: common Kerala sizes
      out.push({ kind: 'door', floor: r.floor, axis: n.s!.axis, x: n.s!.x, y: n.s!.y, width, rooms: [r.id, n.o.id] })
      linked.add(key(r.id, n.o.id))
      break
    }
  }
  const front = plan.rooms.find(r => r.type === 'sitout') ?? plan.rooms.find(r => r.type === 'living')
  if (front) out.push({ kind: 'entrance', floor: 0, axis: 'x', x: front.x + front.w / 2, y: 0, width: 1.0, rooms: [front.id] })
  // the car drives in from the road
  for (const r of plan.rooms.filter(x => x.type === 'parking' && x.y < EPS)) out.push({ kind: 'gate', floor: 0, axis: 'x', x: r.x + r.w / 2, y: 0, width: Math.min(2.7, r.w * 0.85), rooms: [r.id] })
  // windows on outside walls (not the sit-out, which is open, and not where the entrance is)
  for (const r of plan.rooms) {
    if (['sitout', 'work', 'parking', 'stairs', 'passage', 'balcony', 'terrace'].includes(r.type)) continue
    const edges: [boolean, 'x' | 'y', number, number, number][] = [
      [r.y < EPS && r.id !== front?.id, 'x', r.x + r.w / 2, 0, r.w], [Math.abs(r.y + r.d - plan.depth) < EPS, 'x', r.x + r.w / 2, plan.depth, r.w],
      [r.x < EPS, 'y', 0, r.y + r.d / 2, r.d], [Math.abs(r.x + r.w - plan.width) < EPS, 'y', plan.width, r.y + r.d / 2, r.d],
    ]
    for (const [outside, axis, x, y, len] of edges) if (outside && len >= 1.2)
      out.push({ kind: 'window', floor: r.floor, axis, x, y, width: r.type === 'bath' ? 0.6 : Math.min(1.5, len * 0.45), rooms: [r.id] })
  }
  return out
}

// Rooms reachable from the entrance through doors (used to check every plan is livable).
export function reachable(plan: HousePlan, ops = openings(plan)) {
  const start = ops.find(o => o.kind === 'entrance')?.rooms[0]
  if (!start) return new Set<string>()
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

/* ---------- Plans designed by Aria (or the showroom's templates) ---------- */
// How big the house can be on this plot, for this many bedrooms and floors, in metres (or why it can't).
export function houseBox(plot: Plot, bedrooms: number, floors: Floors): { W?: number; D?: number; reason?: string } {
  const bad = checkPlot(plot)
  if (bad) return { reason: bad }
  const sb = setbacksFor(plot)
  const maxD = plot.depthFt * FT - sb.front - sb.rear
  let W = plot.widthFt * FT - 2 * sb.side, D = maxD
  if (W < 6 || D < 6) return { reason: 'The plot is too narrow once the building setbacks are left' }
  const b = Math.min(4, Math.max(2, bedrooms)) as Bhk, extra = Math.max(0, bedrooms - 4) * 220 // sq.ft per bedroom over 4
  const need = { min: AREA[floors][b].min * (bedrooms < 2 ? 0.75 : 1) + extra, target: AREA[floors][b].target + extra }
  const area = W * D * SQFT * floors
  if (area < need.min) return { reason: `Needs about ${Math.round(need.min)} sq.ft${floors === 2 ? ' over two floors' : ''}; this plot allows ${Math.floor(area)} sq.ft${floors === 2 ? '' : ' on one floor'}` }
  if (area > need.target) {
    const m2 = need.target / SQFT / floors
    W = Math.min(W, Math.sqrt(m2 * 0.85)); D = m2 / W
    if (D > maxD) { D = maxD; W = m2 / D }
  }
  return { W, D }
}

// A layout as Aria or the admin writes it: floors, each with columns left to right, each with rooms front (road) to back.
export type LayoutSpec = { floors: { columns: { width: number; rooms: { type: string; depth: number; name?: string | null }[] }[] }[] }
const SPEC_TYPES: RoomType[] = ['sitout', 'living', 'dining', 'kitchen', 'bedroom', 'bath', 'work', 'pooja', 'parking', 'stairs', 'passage', 'balcony', 'terrace', 'upper', 'study', 'store']

export function specToLayout(spec: LayoutSpec): { layout?: Layout; error?: string } {
  const fl = spec?.floors
  if (!Array.isArray(fl) || fl.length < 1 || fl.length > 2) return { error: 'floors must have 1 or 2 entries (ground, first)' }
  const layout: Layout = []
  for (const [fi, f] of fl.entries()) {
    if (!Array.isArray(f?.columns) || f.columns.length < 1 || f.columns.length > 4) return { error: `Floor ${fi + 1}: use 1 to 4 columns` }
    const cols: LayoutColumn[] = []
    for (const [ci, c] of f.columns.entries()) {
      if (!(c?.width > 0) || !Array.isArray(c.rooms) || c.rooms.length < 1 || c.rooms.length > 7) return { error: `Floor ${fi + 1}, column ${ci + 1}: needs a width above 0 and 1 to 7 rooms` }
      const cells: LayoutCell[] = []
      for (const r of c.rooms) {
        if (!SPEC_TYPES.includes(r?.type as RoomType)) return { error: `Unknown room type "${r?.type}". Use: ${SPEC_TYPES.join(', ')}` }
        if (!(r.depth > 0)) return { error: 'Every room needs a depth above 0' }
        cells.push({ type: r.type as RoomType, share: r.depth, ...(r.name ? { name: String(r.name).slice(0, 30) } : {}) })
      }
      cols.push({ share: c.width, cells })
    }
    layout.push(cols)
  }
  return { layout }
}

// Turn a layout into a real plan on this plot, and check it works: fits, an entrance at the front, rooms not too small,
// a door into every room, and on two floors a staircase in the same place on both.
export function layoutPlan(plot: Plot, layout: Layout, name?: string): { plan?: HousePlan; error?: string } {
  const floors = layout.length as Floors
  const beds = layout.flat().flatMap(c => c.cells).filter(c => c.type === 'bedroom').length
  if (!beds) return { error: 'The plan needs at least one bedroom' }
  const box = houseBox(plot, beds, floors)
  if (!box.W) return { error: box.reason }
  const plan = layPlan(Math.min(4, Math.max(2, beds)) as Bhk, floors, box.W, box.D!, layout, false)
  plan.bhk = beds as Bhk
  plan.name = name ? `${name}` : `${beds} BHK${floors === 2 ? ' · G+1' : ''}`
  const bad = checkPlan(plan) ?? planWarnings(plan)[0]
  if (bad) return { error: bad }
  return { plan }
}

// Plan templates (the showroom's defaults, editable on the admin page)
export type PlanTemplate = { id: string; name: string; about?: string; spec: LayoutSpec }
const toSpec = (floors: Column[][]): LayoutSpec => ({ floors: floors.map(cols => ({ columns: cols.flatMap(([share, rooms, passage]) => [
  { width: share - (passage ? 0.08 : 0), rooms: rooms.map(([type, depth]) => ({ type, depth })) },
  ...(passage ? [{ width: 0.08, rooms: [{ type: 'passage', depth: 1 }] }] : []),
]) })) })
export const SAMPLE_PLAN_TEMPLATES: PlanTemplate[] = [
  { id: 't2', name: 'Compact 2 BHK', about: 'Single floor, bedrooms on one side, living in the middle', spec: toSpec([ONE_FLOOR[2]]) },
  { id: 't3', name: 'Kerala 3 BHK', about: 'Single floor, living and dining down the centre, pooja room', spec: toSpec([ONE_FLOOR[3]]) },
  { id: 't4', name: 'Family 4 BHK', about: 'Single floor for a large family', spec: toSpec([ONE_FLOOR[4]]) },
  { id: 't2g', name: '2 BHK duplex', about: 'Car parking and kitchen below, bedrooms upstairs', spec: toSpec([GROUND, TWO_FLOORS[2]]) },
  { id: 't3g', name: '3 BHK duplex', about: 'Two floors, three bedrooms upstairs', spec: toSpec([GROUND, TWO_FLOORS[3]]) },
  { id: 't4g', name: '4 BHK duplex', about: 'Two floors, four bedrooms upstairs', spec: toSpec([GROUND, TWO_FLOORS[4]]) },
]

// Is this plan livable? An entrance at the front, a kitchen and a bathroom, rooms not too small, stairs lined up, a door into every room.
// Structural rules: the plan cannot be drawn or built without these. Edits must keep them.
export function checkPlan(plan: HousePlan): string | null {
  if (!plan.rooms.some(r => r.type === 'kitchen')) return 'The plan needs a kitchen'
  if (!plan.rooms.some(r => r.type === 'bath')) return 'The plan needs at least one bathroom'
  if (plan.floors === 2) {
    const s0 = plan.rooms.find(r => r.type === 'stairs' && r.floor === 0), s1 = plan.rooms.find(r => r.type === 'stairs' && r.floor === 1)
    if (!s0 || !s1) return 'A two-floor plan needs a stairs room on both floors'
    const ox = Math.min(s0.x + s0.w, s1.x + s1.w) - Math.max(s0.x, s1.x), oy = Math.min(s0.y + s0.d, s1.y + s1.d) - Math.max(s0.y, s1.y)
    if (ox < 0.8 || oy < 1.5) return 'The stairs must be in the same place on both floors: same column, same width, and the same total depth of rooms in front of it'
  }
  return null
}
// Design advice: new plans follow all of it; when the customer edits, these are warnings Aria explains, not blocks.
export function planWarnings(plan: HousePlan): string[] {
  const w: string[] = []
  for (const r of plan.rooms) {
    if (GROUND_ONLY.includes(r.type) && r.floor !== 0) w.push(`${r.name} is usually on the ground floor`)
    if (UPPER_ONLY.includes(r.type) && r.floor !== 1) w.push(`${r.name} is usually on the first floor`)
    if (AT_ROAD.includes(r.type) && r.y > 0.05) w.push(`${r.name} is not at the front (road side), so a car / guests can't come straight in`)
  }
  const count = (t: RoomType) => plan.rooms.filter(r => r.type === t).length
  if (count('kitchen') > 1) w.push('There are two kitchens')
  if (count('living') > 1) w.push('There are two living rooms')
  const beds = count('bedroom'), baths = count('bath')
  if (beds >= 3 && baths < 2) w.push(`${beds} bedrooms share only ${baths} bathroom`)
  for (const p of plan.rooms.filter(r => r.type === 'pooja')) {
    const touch = plan.rooms.find(b => b.type === 'bath' && b.floor === p.floor && Math.min(p.x + p.w, b.x + b.w) - Math.max(p.x, b.x) > -0.01 && Math.min(p.y + p.d, b.y + b.d) - Math.max(p.y, b.y) > -0.01 && (Math.min(p.x + p.w, b.x + b.w) - Math.max(p.x, b.x) > 0.3 || Math.min(p.y + p.d, b.y + b.d) - Math.max(p.y, b.y) > 0.3))
    if (touch) w.push(`${p.name} shares a wall with ${touch.name} (against Vastu)`)
  }
  if (!plan.rooms.find(r => r.floor === 0 && r.y < 0.05 && (r.type === 'sitout' || r.type === 'living'))) w.push('There is no sit-out or living room at the front entrance')
  const small = plan.rooms.find(r => !['passage', 'stairs', 'pooja', 'store', 'balcony', 'bath', 'work', 'sitout', 'parking', 'terrace'].includes(r.type) && (r.w < 1.9 || r.d < 1.9))
  if (small) w.push(`${small.name} is only ${ftIn(small.w)} × ${ftIn(small.d)}, quite small`)
  const seen = reachable(plan), shut = plan.rooms.filter(r => !seen.has(r.id))
  if (shut.length) w.push(`${shut.map(r => r.name).join(', ')} can only be reached through another room (no door from the living, dining or a passage)`)
  return w
}
