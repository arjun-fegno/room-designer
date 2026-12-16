// Aria on the whole-home planner: runs her tools on the planner (so the screen follows the conversation),
// describes what is on screen for her, and a keyword "offline brain" for when no AI key is set.
import { STYLES, byId, inr } from '../lib/catalogue.ts'
import type { Category, Style } from '../lib/catalogue.ts'
import type { PlanKind } from '../lib/engine.ts'
import { GROUPS, catName, checkPlot, houseLines, houseTotals, makeHousePlan, planFor, plansFor } from './house.ts'
import type { Bhk, Facing, Group, HouseDesign, HousePlan, Plot } from './house.ts'

export type HouseState = { plot: Plot; budget: number; style: Style; plan: HousePlan | null; design: HouseDesign }
export type HouseView = 'outside' | 'walk' | '3d' | 'plan'
export type HouseUI = { go: (step: 'plot' | 'plans' | 'design' | 'quote') => void; view: (v: HouseView) => void; contact: (summary: string, visit: boolean) => void }
type Out = { result: unknown; error?: boolean }

const VIEWS: Record<string, HouseView> = { outside: 'outside', walkthrough: 'walk', inside: '3d', plan: 'plan' }

function summary(h: HouseState) {
  if (!h.plan) return null
  const t = houseTotals(h.plan, h.design, h.budget)
  return {
    plan: h.plan.name, built_up_sqft: h.plan.builtUpSqft, total: inr(t.total), budget: inr(h.budget),
    [t.over ? 'over_budget_by' : 'remaining']: inr(Math.abs(t.remaining)),
    products: GROUPS.map(g => ({ area: g.name, items: houseLines(h.plan!, h.design).filter(l => l.group === g.id).map(l => `${catName(l.category)}: ${l.product.name.trim()} (${inr(l.cost)})`) })).filter(g => g.items.length),
  }
}

export function createHouseExecutor(get: () => HouseState, set: (h: HouseState) => void, ui: HouseUI) {
  return function execute(name: string, input: Record<string, unknown>): Out {
    const h = get()
    if (name === 'set_plot') {
      const plot: Plot = { ...h.plot }
      if (typeof input.width_ft === 'number') plot.widthFt = Math.round(input.width_ft)
      if (typeof input.depth_ft === 'number') plot.depthFt = Math.round(input.depth_ft)
      if (input.floors === 1 || input.floors === 2) plot.floors = input.floors
      if ([2, 3, 4].includes(input.bedrooms as number)) plot.bedrooms = input.bedrooms as Bhk
      if (['North', 'East', 'South', 'West'].includes(input.facing as string)) plot.facing = input.facing as Facing
      const bad = checkPlot(plot)
      if (bad) return { result: bad, error: true }
      let budget = h.budget
      if (typeof input.budget === 'number') {
        if (input.budget < 50000) return { result: 'The budget for products should be at least ₹50,000', error: true }
        budget = Math.min(Math.round(input.budget), 100_000_000)
      }
      const style = STYLES.find(s => s.id === input.style)?.id ?? h.style
      const sizeChanged = plot.widthFt !== h.plot.widthFt || plot.depthFt !== h.plot.depthFt || plot.floors !== h.plot.floors
      set({ ...h, plot, budget, style, ...(sizeChanged ? { plan: null, design: {} } : {}) })
      if (sizeChanged && h.plan) ui.go('plot')
      return { result: {
        plot: `${plot.widthFt}×${plot.depthFt} ft, ${plot.floors === 2 ? 'two floors (G+1)' : 'single floor'}, ${plot.facing} facing`, budget: inr(budget), style,
        plans: plansFor(plot).map(r => (r.plan ? { bedrooms: r.bhk, fits: true, built_up_sqft: r.plan.builtUpSqft } : { bedrooms: r.bhk, fits: false, why: r.reason })),
      } }
    }
    if (name === 'choose_plan') {
      const bhk = input.bedrooms as Bhk
      if (![2, 3, 4].includes(bhk)) return { result: 'Choose 2, 3 or 4 bedrooms', error: true }
      const plot = { ...h.plot, bedrooms: bhk }
      const r = planFor(plot, bhk)
      if (!r.plan) return { result: r.reason, error: true }
      const best = makeHousePlan('value', h.budget, h.style, r.plan)
      const next = { ...h, plot, plan: r.plan, design: best.fits ? best.design : {} }
      set(next)
      ui.go('design'); ui.view('outside')
      return { result: { ...summary(next), rooms: r.plan.rooms.map(x => x.name), ...(best.fits ? {} : { note: best.note }) } }
    }
    if (!h.plan) return { result: 'There is no floor plan yet. Learn the plot size and bedrooms, then call choose_plan.', error: true }
    if (name === 'design_home') {
      const kind = input.prefer as PlanKind
      if (!['budget', 'value', 'premium'].includes(kind)) return { result: 'prefer must be budget, value or premium', error: true }
      const p = makeHousePlan(kind, h.budget, h.style, h.plan)
      if (!p.fits) return { result: p.note ?? 'That does not fit the budget', error: true }
      const next = { ...h, design: p.design }
      set(next)
      return { result: summary(next) }
    }
    if (name === 'change_product') {
      const g = GROUPS.find(x => x.id === input.area)
      const c = input.category as Category
      if (!g) return { result: 'area must be living, kitchen or bath', error: true }
      if (!g.cats.includes(c)) return { result: `${g.name} take only: ${g.cats.map(catName).join(', ')}`, error: true }
      const p = typeof input.product_id === 'string' ? byId(input.product_id) : undefined
      if (!p || p.category !== c) return { result: `No ${catName(c).toLowerCase()} with that id in the catalogue`, error: true }
      const next = { ...h, design: { ...h.design, [g.id]: { ...h.design[g.id as Group], [c]: p.id } } }
      set(next)
      return { result: summary(next) }
    }
    if (name === 'show') {
      const v = VIEWS[input.view as string]
      if (!v) return { result: 'view must be outside, walkthrough, inside or plan', error: true }
      ui.go('design'); ui.view(v)
      return { result: `Showing the ${input.view}` }
    }
    if (name === 'request_contact') {
      ui.go('quote'); ui.contact(String(input.summary ?? '').slice(0, 500), input.wants_showroom_visit === true)
      return { result: 'The quote and WhatsApp form are open; the customer fills in their number.' }
    }
    return { result: `Unknown tool ${name}`, error: true }
  }
}

// What is on screen, sent with every message so Aria never works from stale turns.
export function houseState(h: HouseState, step: string, view: HouseView): string {
  const p = h.plot
  const lines = [
    `step: ${step}${h.plan ? `, view: ${view}` : ''}`,
    `plot: ${p.widthFt}×${p.depthFt} ft, ${p.floors === 2 ? 'two floors' : 'single floor'}, ${p.facing} facing, ${p.bedrooms} bedrooms wanted`,
    `budget for products: ${inr(h.budget)}, style: ${h.style}`,
  ]
  const s = summary(h)
  if (s) lines.push(`plan: ${s.plan}, ${s.built_up_sqft} sq.ft; total ${s.total}${'remaining' in s ? `, ${s.remaining} left` : `, ${s.over_budget_by} over budget`}`,
    ...s.products.map(g => `${g.area}: ${g.items.join('; ')}`))
  else lines.push('plan: none yet')
  return `<home_state>\n${lines.join('\n')}\n</home_state>`
}

const words = (n: number) => inr(n)

// English keywords only: enough for the demo to work with no AI key.
export function houseOffline(text: string, h: HouseState, execute: ReturnType<typeof createHouseExecutor>): string {
  const t = text.toLowerCase()
  const input: Record<string, unknown> = { width_ft: null, depth_ft: null, floors: null, bedrooms: null, facing: null, budget: null, style: null }
  const dims = t.match(/(\d{2,3}(?:\.\d+)?)\s*(?:ft|feet|')?\s*(?:x|by|\*|×)\s*(\d{2,3}(?:\.\d+)?)/)
  if (dims) { input.width_ft = Number(dims[1]); input.depth_ft = Number(dims[2]) }
  const cents = t.match(/(\d+(?:\.\d+)?)\s*cents?\b/)
  if (!dims && cents) { const w = Math.sqrt((Number(cents[1]) * 435.6) / 1.5); input.width_ft = Math.round(w); input.depth_ft = Math.round(w * 1.5) }
  if (/two floors?|2 floors?|g\s*\+\s*1|double stor|duplex|first floor/.test(t)) input.floors = 2
  else if (/single floor|one floor|single stor/.test(t)) input.floors = 1
  const beds = t.match(/([234])\s*(?:bhk|bed)/) ?? t.match(/(two|three|four)\s*(?:bhk|bed)/)
  if (beds) input.bedrooms = ({ two: 2, three: 3, four: 4 } as Record<string, number>)[beds[1]] ?? Number(beds[1])
  const lakh = t.match(/(\d+(?:\.\d+)?)\s*(?:lakh|lakhs|lac|l)\b/)
  if (lakh) input.budget = Math.round(Number(lakh[1]) * 100000)
  if (/warm|natural|wood/.test(t)) input.style = 'warm'
  else if (/luxe|luxur|marble|classic/.test(t)) input.style = 'luxe'
  else if (/modern|minimal/.test(t)) input.style = 'modern'

  const said: string[] = []
  if (Object.values(input).some(v => v !== null)) {
    const r = execute('set_plot', input)
    if (r.error) return String(r.result)
  }
  if (input.width_ft !== null || input.bedrooms !== null || input.floors !== null) {
    const r = execute('choose_plan', { bedrooms: (input.bedrooms as number) ?? h.plot.bedrooms })
    if (r.error) return `${r.result}. Try two floors or fewer bedrooms.`
    const s = r.result as { plan: string; built_up_sqft: number; total: string; remaining?: string }
    said.push(`Here's your ${s.plan} home, ${s.built_up_sqft} sq.ft, with tiles and fittings in every room for ${s.total}${s.remaining ? `, leaving ${s.remaining}` : ''}.`)
    said.push('Want to walk through it, or see it from outside?')
    return said.join(' ')
  }
  if (/cheap|less|lower|save/.test(t)) return reply(execute('design_home', { prefer: 'budget' }), 'I picked the lowest-cost products for every room')
  if (/premium|luxur|best|rich/.test(t)) return reply(execute('design_home', { prefer: 'premium' }), 'I upgraded every room to the best look within your budget')
  if (/outside|exterior|front|elevation/.test(t)) return reply(execute('show', { view: 'outside' }), "Here's your home from the street")
  if (/walk|tour|inside|through/.test(t)) return reply(execute('show', { view: 'walkthrough' }), "Let's walk through your home, room by room")
  if (/plan|drawing|layout/.test(t)) return reply(execute('show', { view: 'plan' }), "Here's the floor plan")
  if (/quote|whatsapp|price|visit|call/.test(t)) return reply(execute('request_contact', { summary: text, wants_showroom_visit: /visit/.test(t) }), "Here's your whole-home quote. Add your number and I'll send it to your WhatsApp")
  if (input.budget !== null || input.style !== null) return `Noted: ${input.budget !== null ? `budget ${words(input.budget as number)}` : ''}${input.style ? ` ${input.style} style` : ''}. Tell me your plot size and bedrooms and I'll draw the plan.`
  return 'Tell me your plot size (for example 40 by 60 feet, or 5 cents), how many bedrooms, single or two floors, and your budget.'
}

function reply(r: Out, ok: string) {
  if (r.error) return String(r.result)
  const s = r.result as { total?: string }
  return s && typeof s === 'object' && s.total ? `${ok}: ${s.total} in all.` : `${ok}.`
}
