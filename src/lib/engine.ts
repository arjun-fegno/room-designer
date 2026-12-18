// Deterministic, budget-aware recommendation engine. Pure functions, no randomness:
// the same inputs always give the same plans. Every price comes from the catalogue.
import { CATEGORIES, byId, inCategory, inr } from './catalogue.ts'
import type { Category, Product, Room, Style } from './catalogue.ts'

export type Design = Partial<Record<Category, string>>
export type PlanKind = 'budget' | 'value' | 'premium'

export const WASTAGE = 1.1 // 10% tile wastage

export const qty = (p: Product, room: Room) =>
  p.category === 'floorTile' ? Math.ceil(room.floorSqft * WASTAGE)
  : p.category === 'wallTile' ? Math.ceil(room.wallSqft * WASTAGE)
  : 1

export const lineCost = (p: Product, room: Room) => p.price * qty(p, room)

export const REQUIRED: Category[] = ['floorTile', 'wallTile', 'toilet', 'basin', 'faucet', 'shower']
export const categoriesFor = (room: Room) =>
  CATEGORIES.map(c => c.id).filter(c => c !== 'kitchenFaucet' && (c !== 'bathtub' || room.hasTub)) // kitchen taps belong to the whole-home planner

export type Line = { category: Category; product: Product; qty: number; cost: number }

export function lines(design: Design, room: Room): Line[] {
  return categoriesFor(room).flatMap(c => {
    const p = design[c] ? byId(design[c]!) : undefined
    return p ? [{ category: c, product: p, qty: qty(p, room), cost: lineCost(p, room) }] : []
  })
}

export function totals(design: Design, budget: number, room: Room) {
  const total = lines(design, room).reduce((s, l) => s + l.cost, 0)
  return { total, remaining: budget - total, pct: budget > 0 ? (total / budget) * 100 : 0, over: total > budget }
}

export const styleFit = (p: Product, s: Style) => (p.styles.includes(s) ? 1 : 0)

export const SCORE: Record<PlanKind, (p: Product, s: Style) => number> = {
  budget: (p, s) => p.quality * 0.2 + styleFit(p, s),
  value: (p, s) => p.quality + p.looks + 2.5 * styleFit(p, s),
  premium: (p, s) => p.looks * 1.6 + p.quality * 0.6 + 4 * styleFit(p, s),
}
// Share of the budget each plan aims to spend at most.
export const CAP: Record<PlanKind, number> = { budget: 0.55, value: 0.8, premium: 1 }

export const PLAN_META: Record<PlanKind, { name: string; tagline: string }> = {
  budget: { name: 'Budget Friendly', tagline: 'Lowest cost, essentials done right' },
  value: { name: 'Best Value', tagline: 'Balanced quality, looks and price' },
  premium: { name: 'Premium Look', tagline: 'Showroom finish, still within budget' },
}

export type Plan = {
  kind: PlanKind
  design: Design
  total: number
  remaining: number
  fits: boolean
  reasons: Partial<Record<Category, string>>
  dropped: Category[]
  note?: string
}

const OPTIONAL_DROP_ORDER: Category[] = ['bathtub', 'vanity', 'accessories']

export function makePlan(kind: PlanKind, budget: number, style: Style, room: Room, pinned: Design): Plan {
  const score = (p: Product) => SCORE[kind](p, style)
  const cats = categoriesFor(room)
  const cost = (id?: string) => (id ? lineCost(byId(id)!, room) : 0)
  const sum = (d: Design) => cats.reduce((s, c) => s + cost(d[c]), 0)
  const reasons: Plan['reasons'] = {}

  // 1. Start from the cheapest product per category (style match breaks ties), keeping user picks.
  const design: Design = {}
  for (const c of cats) {
    if (pinned[c]) { design[c] = pinned[c]; reasons[c] = 'Your pick — kept as selected'; continue }
    const cheapest = [...inCategory(c)].sort((a, b) => a.price - b.price || styleFit(b, style) - styleFit(a, style) || a.id.localeCompare(b.id))[0]
    design[c] = cheapest.id
    reasons[c] = 'Lowest-priced option in this category'
  }

  // 2. If the essentials alone do not fit, drop optional categories (never user picks).
  const dropped: Category[] = []
  for (const c of OPTIONAL_DROP_ORDER) {
    if (sum(design) <= budget) break
    if (design[c] && !pinned[c]) { delete design[c]; delete reasons[c]; dropped.push(c) }
  }
  if (sum(design) > budget) {
    const t = sum(design)
    return { kind, design, total: t, remaining: budget - t, fits: false, reasons, dropped,
      note: `Even the lowest-priced combination costs ${inr(t)}, which is ${inr(t - budget)} over budget. Remove some of your picks or raise the budget.` }
  }

  // 3. Greedy upgrades: best score gain per rupee, while staying under this plan's cap.
  const cap = Math.max(budget * CAP[kind], sum(design))
  for (;;) {
    let best: { c: Category; p: Product; ratio: number } | null = null
    const total = sum(design)
    for (const c of cats) {
      if (pinned[c] || dropped.includes(c)) continue
      const cur = byId(design[c]!)!
      for (const p of inCategory(c)) {
        const gain = score(p) - score(cur)
        const extra = lineCost(p, room) - lineCost(cur, room)
        if (gain <= 0 || total + extra > cap) continue
        const ratio = gain / Math.max(extra, 1)
        if (!best || ratio > best.ratio || (ratio === best.ratio && p.id < best.p.id)) best = { c, p, ratio }
      }
    }
    if (!best) break
    design[best.c] = best.p.id
    reasons[best.c] = reasonFor(kind, best.p, style)
  }

  const total = sum(design)
  return { kind, design, total, remaining: budget - total, fits: total <= budget, reasons, dropped,
    note: dropped.length ? `Skipped ${dropped.map(catName).join(', ')} to stay within budget.` : undefined }
}

const catName = (c: Category) => CATEGORIES.find(x => x.id === c)!.name

function reasonFor(kind: PlanKind, p: Product, style: Style) {
  const fit = p.styles.includes(style) ? 'matches your style' : 'neutral with your style'
  if (kind === 'premium') return `Top visual rating (${p.looks}/10) that still fits the budget; ${fit}`
  if (kind === 'value') return `Best quality-per-rupee upgrade (quality ${p.quality}/10); ${fit}`
  return `Small upgrade with high value; ${fit}`
}

export const makePlans = (budget: number, style: Style, room: Room, pinned: Design) =>
  (['budget', 'value', 'premium'] as PlanKind[]).map(k => makePlan(k, budget, style, room, pinned))

// Cheaper products in the same category, closest price first, with the saving.
export function cheaperAlternatives(design: Design, c: Category, room: Room) {
  const cur = design[c] ? byId(design[c]!) : undefined
  if (!cur) return []
  return inCategory(c)
    .filter(p => p.price < cur.price)
    .sort((a, b) => b.price - a.price)
    .map(p => ({ product: p, saving: lineCost(cur, room) - lineCost(p, room) }))
}

// When over budget: single swaps that save the most for the smallest loss in looks.
export function savingSuggestions(design: Design, budget: number, room: Room, style: Style) {
  const { total } = totals(design, budget, room)
  const over = total - budget
  return categoriesFor(room)
    .flatMap(c => cheaperAlternatives(design, c, room).map(a => {
      const cur = byId(design[c]!)!
      const looksLost = Math.max(cur.looks - a.product.looks, 0) + (styleFit(cur, style) - styleFit(a.product, style)) * 2
      return { category: c, ...a, fixes: a.saving >= over, rank: a.saving / (1 + Math.max(looksLost, 0)) }
    }))
    .sort((a, b) => Number(b.fixes) - Number(a.fixes) || b.rank - a.rank || a.product.id.localeCompare(b.product.id))
    .filter((s, i, arr) => arr.findIndex(x => x.category === s.category) === i) // one per category
    .slice(0, 3)
}
