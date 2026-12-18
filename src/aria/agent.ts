// Aria in the browser: runs her tools against the live design and drives the conversation loop.
import type Anthropic from '@anthropic-ai/sdk'
import { CATEGORIES, ROOMS, inCategory, byId, inr } from '../lib/catalogue'
import type { Category, Style } from '../lib/catalogue'
import { PLAN_META, categoriesFor, lines, makePlans, totals } from '../lib/engine'
import type { Design, Plan, PlanKind } from '../lib/engine'
import type { Session } from '../session'

export type AriaUI = { openLead: (summary: string, visit: boolean) => void; openAr: () => void }
type Msg = Anthropic.Beta.BetaMessageParam

const CAT_IDS = CATEGORIES.map(c => c.id)

// What Claude sees about the screen at the start of every user turn.
export function designState(s: Session) {
  const t = totals(s.design, s.budget, s.room)
  const ls = lines(s.design, s.room)
  return [
    `room: ${s.room.id} (${s.room.name}), budget: ${inr(s.budget)}, style: ${s.style}`,
    `products total: ${inr(t.total)}, ${t.over ? `OVER budget by ${inr(-t.remaining)}` : `remaining ${inr(t.remaining)}`}`,
    ls.length ? `in design: ${ls.map(l => `${l.category}=${l.product.id} (${l.product.name.trim()}, ${inr(l.cost)})`).join('; ')}` : 'in design: nothing yet (existing old fixtures shown)',
    `not chosen: ${categoriesFor(s.room).filter(c => !s.design[c]).join(', ') || 'none'}`,
  ].join('\n')
}

const summary = (s: Session) => {
  const t = totals(s.design, s.budget, s.room)
  return { room: s.room.id, budget: s.budget, style: s.style, total: t.total, remaining: t.remaining, fits_budget: !t.over,
    products: lines(s.design, s.room).map(l => ({ category: l.category, id: l.product.id, name: l.product.name.trim(), cost: l.cost })) }
}

const planSummary = (p: Plan) => ({ plan: p.kind, name: PLAN_META[p.kind].name, total: p.total, fits_budget: p.fits, remaining: p.remaining, note: p.note ?? null,
  products: Object.values(p.design).map(id => byId(id!)!).map(x => `${x.category}: ${x.name.trim()}`) })

export function createExecutor(get: () => Session, set: (patch: Partial<Session>) => void, ui: AriaUI) {
  let lastPlans: Plan[] | null = null
  const execute = (name: string, input: Record<string, unknown>): { result: unknown; error?: boolean } => {
    const s = get()
    switch (name) {
      case 'update_design': {
        const patch: Partial<Session> = {}
        const room = input.room ? ROOMS.find(r => r.id === input.room) : undefined
        if (input.room && !room) return { result: `Unknown room ${input.room}`, error: true }
        if (room) patch.room = room
        if (input.budget != null) {
          const b = Number(input.budget)
          if (!Number.isFinite(b) || b < 10000 || b > 100_000_000) return { result: 'Budget must be between ₹10,000 and ₹10 crore', error: true }
          patch.budget = Math.round(b)
        }
        if (input.style) {
          if (!['modern', 'warm', 'luxe'].includes(input.style as string)) return { result: `Unknown style ${input.style}`, error: true }
          patch.style = input.style as Style
        }
        const targetRoom = patch.room ?? s.room
        const design: Design = { ...s.design }, picks: Design = { ...s.picks }
        for (const c of (input.remove as string[] | undefined) ?? []) {
          if (!CAT_IDS.includes(c as Category)) return { result: `Unknown category ${c}`, error: true }
          delete design[c as Category]; delete picks[c as Category]
        }
        for (const sel of (input.select as { category: string; product_id: string }[] | undefined) ?? []) {
          const p = byId(sel.product_id)
          if (!p) return { result: `Unknown product id ${sel.product_id}`, error: true }
          if (p.category === 'bathtub' && !targetRoom.hasTub) return { result: `The ${targetRoom.name} has no space for a bathtub`, error: true }
          design[p.category] = p.id; picks[p.category] = p.id
        }
        if (!targetRoom.hasTub) { delete design.bathtub; delete picks.bathtub }
        set({ ...patch, design, picks })
        return { result: summary({ ...s, ...patch, design, picks }) }
      }
      case 'redesign_room': {
        const set1 = execute('update_design', { room: input.room ?? null, budget: input.budget ?? null, style: input.style ?? null, select: [], remove: [] })
        if (set1.error) return set1
        const plans = makePlans(get().budget, get().style, get().room, get().picks)
        lastPlans = plans
        const order: PlanKind[] = input.prefer === 'budget' ? ['budget', 'value'] : input.prefer === 'premium' ? ['premium', 'value', 'budget'] : ['value', 'budget', 'premium']
        const pick = order.map(k => plans.find(p => p.kind === k)!).find(p => p.fits)
        if (!pick) return { result: { fits: false, note: plans[0].note, cheapest_total: plans[0].total, budget: get().budget }, error: true }
        set({ design: pick.design })
        return { result: { applied_plan: PLAN_META[pick.kind].name, ...summary(get()) } }
      }
      case 'make_plans': {
        lastPlans = makePlans(s.budget, s.style, s.room, s.picks)
        return { result: lastPlans.map(planSummary) }
      }
      case 'apply_plan': {
        const kind = input.plan as PlanKind
        const plan = (lastPlans ?? makePlans(s.budget, s.style, s.room, s.picks)).find(p => p.kind === kind)
        if (!plan) return { result: `Unknown plan ${kind}`, error: true }
        if (!plan.fits) return { result: `The ${PLAN_META[kind].name} plan does not fit the budget: ${plan.note ?? ''}`, error: true }
        set({ design: plan.design })
        return { result: summary({ ...s, design: plan.design }) }
      }
      case 'request_contact': {
        ui.openLead(String(input.summary ?? '').slice(0, 1000), input.wants_showroom_visit === true)
        return { result: 'The contact form is now on screen. Tell the customer to fill it in; do not ask for their number yourself.' }
      }
      case 'open_ar': {
        ui.openAr()
        return { result: 'The AR QR code is on screen. Tell the customer to scan it with an Android phone and point it at their bathroom floor.' }
      }
    }
    return { result: `Unknown tool ${name}`, error: true }
  }
  return execute
}

export class OfflineError extends Error {}

// One customer utterance -> Claude turns + tool runs until Claude stops calling tools. Returns what Aria says.
// `picture`: a JPEG data URL from the video call camera, sent with this message only.
// `state`: what is on screen now, as text; `mode`: 'house' for the whole-home planner's Aria.
export type Execute = (name: string, input: Record<string, unknown>) => { result: unknown; error?: boolean }
export async function talk(history: Msg[], userText: string, state: string, execute: Execute, onProvider?: (p: string) => void, picture?: string, language?: string, mode?: 'house'): Promise<string> {
  // earlier camera pictures are replaced by a note, so each request carries at most one picture and stays small
  for (const m of history) if (Array.isArray(m.content)) m.content = m.content.map(b => (b.type === 'image' ? { type: 'text' as const, text: '[camera picture shown earlier]' } : b)) as typeof m.content
  const pic = picture?.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/)
  history.push({ role: 'user', content: [
    { type: 'text', text: state },
    ...(pic ? [{ type: 'image' as const, source: { type: 'base64' as const, media_type: pic[1] as 'image/jpeg', data: pic[2] } }] : []),
    // the language the customer picked in the panel: Aria answers (and speaks) in it, whatever language the words are in
    ...(language ? [{ type: 'text' as const, text: `<reply_language>${language}</reply_language>` }] : []),
    { type: 'text', text: userText },
  ] })
  const said: string[] = []
  for (let step = 0; step < 8; step++) {
    const r = await fetch('api/aria', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ messages: history, mode }) })
    const data = await r.json().catch(() => ({}))
    if (r.status === 503 && data.offline) { history.pop(); throw new OfflineError(data.error) }
    if (!r.ok) { history.pop(); throw new Error(data.error || `Aria error ${r.status}`) }
    if (data.provider) onProvider?.(data.provider)
    const content = data.content as Anthropic.Beta.BetaContentBlock[]
    history.push({ role: 'assistant', content: content as Anthropic.Beta.BetaContentBlockParam[] }) // unchanged, incl. thinking blocks
    if (data.stop_reason === 'refusal') return "Sorry, I can't help with that. Let's get back to your design."
    for (const b of content) if (b.type === 'text' && b.text.trim()) said.push(b.text.trim())
    const uses = content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === 'tool_use')
    if (!uses.length || data.stop_reason !== 'tool_use') break
    const results: Anthropic.Beta.BetaToolResultBlockParam[] = uses.map(u => {
      const out = execute(u.name, (u.input ?? {}) as Record<string, unknown>)
      return { type: 'tool_result', tool_use_id: u.id, content: JSON.stringify(out.result), is_error: out.error }
    })
    history.push({ role: 'user', content: results }) // all results in one message
  }
  return said.join(' ') || 'Done. Take a look at the room.'
}

/* ---------------- Offline brain ----------------
   Used when no AI key is configured, so the demo never dead-ends. Simple keyword rules over the
   same tools, English only. */
export function offlineTalk(text: string, s: Session, execute: ReturnType<typeof createExecutor>): string {
  const t = text.toLowerCase()
  const out: string[] = []
  const input = { room: null as string | null, budget: null as number | null, style: null as string | null, select: [] as { category: string; product_id: string }[], remove: [] as string[] }
  const lakh = t.match(/(\d+(?:\.\d+)?)\s*(?:lakh|lakhs|lac|l\b)/)
  const rupees = t.match(/(?:₹|rs\.?|inr)?\s*(\d{1,3}(?:,\d{2,3})+|\d{5,8})/)
  if (lakh) input.budget = Math.round(parseFloat(lakh[1]) * 100000)
  else if (rupees) input.budget = parseInt(rupees[1].replace(/,/g, ''), 10)
  if (/small|compact|tiny|apartment/.test(t)) input.room = 'compact'
  else if (/master|ensuite|large|big|spacious/.test(t)) input.room = 'ensuite'
  else if (/family|medium/.test(t)) input.room = 'family'
  if (/luxur|luxe|marble|classic|premium|royal|elegant/.test(t)) input.style = 'luxe'
  else if (/warm|wood|natural|cosy|cozy|earthy|beige/.test(t)) input.style = 'warm'
  else if (/modern|minimal|black|sleek|contemporary/.test(t)) input.style = 'modern'
  if (/no (bath)?tub|without (a )?(bath)?tub|skip the tub/.test(t)) input.remove.push('bathtub')
  const finish = /gold|brass/.test(t) ? '#c9a55c' : /black|dark|matt/.test(t) ? '#232427' : null
  if (finish) for (const c of ['faucet', 'shower'] as Category[]) {
    const p = inCategory(c).find(x => x.visual.color === finish)
    if (p) input.select.push({ category: c, product_id: p.id })
  }
  const changed = input.room || input.budget || input.style || input.remove.length || input.select.length
  if (changed) execute('update_design', input)

  if (/quote|whatsapp|call me|contact|visit|showroom|book|send/.test(t)) {
    execute('request_contact', { summary: `Customer said: "${text.slice(0, 200)}"`, wants_showroom_visit: /visit|showroom|book/.test(t) })
    return "Lovely. I've opened a short form so I can send this design to your WhatsApp."
  }
  if (/\bar\b|camera|my (own )?bathroom|see it|phone/.test(t)) {
    execute('open_ar', {})
    return 'Scan this QR code with your Android phone and point it at your bathroom floor to see the products there.'
  }

  // Only a finish change (e.g. "gold taps"): confirm it without re-planning the whole room.
  if (input.select.length && !input.room && !input.budget && !input.style && !/plan|design|cheap|premium/.test(t)) {
    const r = totals(get_(s, input.select), s.budget, s.room)
    return `Done, I've switched to ${finish === '#c9a55c' ? 'brushed gold' : 'matt black'} fittings. Your total is now ${inr(r.total)}${r.over ? `, which is ${inr(-r.remaining)} over budget` : `, with ${inr(r.remaining)} left`}.`
  }

  const kind: PlanKind = /cheap|less|lower|reduce|save|budget friendly/.test(t) ? 'budget' : /premium|luxur|best|top|expensive/.test(t) ? 'premium' : 'value'
  if (changed || /design|plan|suggest|recommend|cheap|premium|start|help|make/.test(t)) {
    const plans = execute('make_plans', {}).result as { plan: PlanKind; fits_budget: boolean; total: number }[]
    const pick = plans.find(p => p.plan === kind && p.fits_budget) ?? plans.find(p => p.fits_budget)
    if (!pick) return `Even the most affordable combination goes over ${inr(input.budget ?? s.budget)}. Could you stretch the budget a little?`
    const applied = execute('apply_plan', { plan: pick.plan }).result as { total: number; remaining: number }
    out.push(`I've designed a ${PLAN_META[pick.plan].name.toLowerCase()} ${STYLE_WORD[(input.style as Style) ?? s.style]} bathroom for ${inr(applied.total)}, leaving ${inr(applied.remaining)} of your budget.`)
    out.push('Want it darker, cheaper, or shall I send it to your WhatsApp?')
    return out.join(' ')
  }
  return 'Tell me your bathroom size, budget and the feel you like, for example: small bathroom, two lakh, warm and natural.'
}
// design after the selections just applied (execute already pushed them to the screen)
const get_ = (s: Session, sel: { category: string; product_id: string }[]): Design => ({ ...s.design, ...Object.fromEntries(sel.map(x => [x.category, x.product_id])) })
const STYLE_WORD: Record<Style, string> = { modern: 'modern', warm: 'warm, natural', luxe: 'classic luxe' }
