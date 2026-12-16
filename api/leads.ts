// POST: a customer sends their design (with consent). GET: the showroom's lead inbox (PIN-protected).
import { timingSafeEqual } from 'node:crypto'
import { ROOMS, STYLES, byId } from '../src/lib/catalogue.ts'
import { lines, totals } from '../src/lib/engine.ts'
import type { Design } from '../src/lib/engine.ts'
import { GROUPS, checkPlot, houseLines, houseTotals, planFor } from '../src/house/house.ts'
import type { Bhk, Facing, HouseDesign } from '../src/house/house.ts'
import { HttpError, errorResponse, json, readJson } from './_lib/http.ts'
import { addLead, listLeads, storeConfigured } from './_lib/store.ts'
import { count, hit, limit, visitor } from './_lib/limit.ts'

const SOURCES = ['aria', 'ar', 'quote'] as const
const str = (v: unknown, min: number, max: number, field: string) => {
  if (typeof v !== 'string' || v.trim().length < min || v.trim().length > max) throw new HttpError(400, `${field} must be ${min}-${max} characters`)
  return v.trim()
}

// Heat: how ready this lead is to buy, so the showroom calls the hottest first.
function heatOf(l: { source: string; visit: boolean; total: number; budget: number; items: number; notes: string }) {
  let h = { aria: 20, ar: 25, quote: 15 }[l.source] ?? 10
  if (l.visit) h += 25
  if (l.total > 0 && l.total <= l.budget) h += 15
  if (l.budget >= 500000) h += 20; else if (l.budget >= 200000) h += 12
  if (l.items >= 6) h += 10
  if (l.notes.length > 40) h += 5
  return Math.min(h, 100)
}

export async function POST(req: Request) {
  try {
    if (!storeConfigured()) return json({ error: 'Lead storage is not set up yet' }, 503)
    await limit(req, 'lead', 5, 3600, 'You have already sent your design. The showroom will be in touch soon.')
    const b = (await readJson(req, 20_000)) as Record<string, unknown>
    const name = str(b.name, 2, 80, 'name')
    const phone = String(b.phone ?? '').replace(/[\s\-()]/g, '')
    if (!/^(\+?91)?[6-9]\d{9}$/.test(phone)) throw new HttpError(400, 'Enter a valid 10-digit Indian mobile number')
    if (b.consent !== true) throw new HttpError(400, 'Consent is required')
    const source = SOURCES.includes(b.source as never) ? (b.source as string) : 'quote'
    const notes = typeof b.notes === 'string' ? b.notes.slice(0, 1000) : ''
    const visit = b.visit === true
    const prefer = b.prefer === 'call' ? 'call' : 'whatsapp'

    if (b.house && typeof b.house === 'object') {
      const saved = houseLead(b.house as Record<string, unknown>, { name, phone, prefer, visit, source, notes })
      await addLead(saved)
      return json({ ok: true, id: saved.id })
    }

    // Re-derive the design from catalogue ids: never trust prices sent by the browser.
    const d = (b.design ?? {}) as Record<string, unknown>
    const room = ROOMS.find(r => r.id === d.room) ?? ROOMS[1]
    const style = STYLES.find(s => s.id === d.style)?.id ?? 'modern'
    const budget = Math.min(Math.max(Math.round(Number(d.budget) || 0), 10000), 100_000_000)
    const design: Design = {}
    for (const id of Array.isArray(d.items) ? d.items.slice(0, 12) : []) {
      const p = typeof id === 'string' ? byId(id) : undefined
      if (p) design[p.category] = p.id
    }
    const ls = lines(design, room)
    const t = totals(design, budget, room)
    const lead = {
      id: crypto.randomUUID(), createdAt: new Date().toISOString(), name, phone: phone.slice(-10), prefer, visit, source, notes,
      room: room.name, style, budget, total: t.total, over: t.over,
      items: ls.map(l => ({ id: l.product.id, name: l.product.name.trim(), brand: l.product.brand, qty: l.qty, cost: l.cost })),
    }
    const saved = { ...lead, heat: heatOf({ ...lead, items: ls.length }) }
    await addLead(saved)
    return json({ ok: true, id: saved.id })
  } catch (e) {
    return errorResponse(e)
  }
}

// Whole-home design: rebuild the floor plan from the plot and price every product from the catalogue.
function houseLead(hb: Record<string, unknown>, who: { name: string; phone: string; prefer: string; visit: boolean; source: string; notes: string }) {
  const pl = (hb.plot ?? {}) as Record<string, unknown>
  const bedrooms = [2, 3, 4].includes(pl.bedrooms as number) ? (pl.bedrooms as Bhk) : null
  if (!bedrooms) throw new HttpError(400, 'Choose 2, 3 or 4 bedrooms')
  if (pl.floors !== undefined && pl.floors !== 1 && pl.floors !== 2) throw new HttpError(400, 'Choose one or two floors')
  const plot = { widthFt: Number(pl.widthFt), depthFt: Number(pl.depthFt), facing: (['North', 'East', 'South', 'West'].includes(pl.facing as string) ? pl.facing : 'East') as Facing, bedrooms, floors: (pl.floors === 2 ? 2 : 1) as 1 | 2 }
  const bad = checkPlot(plot)
  if (bad) throw new HttpError(400, bad)
  const { plan, reason } = planFor(plot, bedrooms)
  if (!plan) throw new HttpError(400, reason ?? 'That plan does not fit this plot')
  const style = STYLES.find(s => s.id === hb.style)?.id ?? 'modern'
  const budget = Math.min(Math.max(Math.round(Number(hb.budget) || 0), 50000), 100_000_000)
  const raw = (hb.design ?? {}) as Record<string, Record<string, unknown>>
  const design: HouseDesign = {}
  for (const g of GROUPS) for (const c of g.cats) { // only known rooms and categories; houseLines drops ids from the wrong category
    const id = raw?.[g.id]?.[c]
    if (typeof id === 'string' && byId(id)) (design[g.id] ??= {})[c] = id
  }
  const ls = houseLines(plan, design)
  const t = houseTotals(plan, design, budget)
  const lead = {
    id: crypto.randomUUID(), createdAt: new Date().toISOString(), ...who, phone: who.phone.slice(-10),
    room: `${plan.name} home, ${plan.builtUpSqft} sq.ft (${plot.widthFt}×${plot.depthFt} ft plot)`, style, budget, total: t.total, over: t.over,
    items: ls.map(l => ({ id: l.product.id, name: `${GROUPS.find(g => g.id === l.group)!.name}: ${l.product.name.trim()}`, brand: l.product.brand, qty: l.qty, cost: l.cost })),
  }
  return { ...lead, heat: Math.min(100, heatOf({ ...lead, items: ls.length }) + 15) } // a whole home is a bigger order
}

export async function GET(req: Request) {
  try {
    const pin = process.env.INBOX_PIN || (process.env.VERCEL ? '' : '0000') // local dev default PIN 0000
    if (!pin) return json({ error: 'Set INBOX_PIN in the Vercel project to open the inbox' }, 503)
    if (process.env.VERCEL && pin.length < 6) return json({ error: 'Set an inbox PIN of at least 6 digits in the Vercel project' }, 503)
    // lock-outs stop the PIN being guessed: 5 wrong tries per visitor per 15 minutes, 50 across all visitors per hour
    const ip = visitor(req)
    if ((await count(`pin-fail:${ip}`)) >= 5) return json({ error: 'Too many wrong PINs. Please try again in 15 minutes.' }, 429)
    if ((await count('pin-fail:site')) >= 50) return json({ error: 'The inbox is locked for an hour after too many wrong PINs.' }, 429)
    const given = Buffer.from(req.headers.get('x-inbox-pin') ?? '')
    const want = Buffer.from(pin)
    if (given.length !== want.length || !timingSafeEqual(given, want)) {
      await hit(`pin-fail:${ip}`, 900); await hit('pin-fail:site', 3600)
      return json({ error: 'Wrong PIN' }, 401)
    }
    if (!storeConfigured()) return json({ error: 'Lead storage is not set up yet', leads: [] }, 503)
    return json({ leads: await listLeads() })
  } catch (e) {
    return errorResponse(e)
  }
}
