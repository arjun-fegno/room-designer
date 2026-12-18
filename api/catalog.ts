// Plots for sale and contractors, managed by showroom staff on the admin page and read by the app and Aria.
// GET ?type=plots|contractors: public list. POST {type, item}: add or update (admin). DELETE {type, id}: remove (admin).
import { SAMPLE_CONTRACTORS, SAMPLE_LISTINGS } from '../src/journey/journey.ts'
import type { Contractor, Land } from '../src/journey/journey.ts'
import { SAMPLE_PAINTS } from '../src/house/paint.ts'
import type { Paint } from '../src/house/paint.ts'
import { ROOMS, SAMPLE_CATEGORIES, SAMPLE_FURNITURE } from '../src/furniture/furniture.ts'
import type { Furniture, FurnitureCategory, Room } from '../src/furniture/furniture.ts'
import { SAMPLE_PLAN_TEMPLATES, layoutPlan, specToLayout } from '../src/house/house.ts'
import type { LayoutSpec, PlanTemplate } from '../src/house/house.ts'
import { HttpError, errorResponse, json, readJson } from './_lib/http.ts'
import { getDoc, setDoc, storeConfigured } from './_lib/store.ts'
import { limit } from './_lib/limit.ts'
import { requireAdmin } from './_lib/admin.ts'

type Type = 'plots' | 'contractors' | 'furniture' | 'categories' | 'plans' | 'paints'
const TYPES: Type[] = ['plots', 'contractors', 'furniture', 'categories', 'plans', 'paints']
type Item = Land | Contractor | Furniture | FurnitureCategory | PlanTemplate | Paint
const SEED: Record<Type, Item[]> = { plots: SAMPLE_LISTINGS, contractors: SAMPLE_CONTRACTORS, furniture: SAMPLE_FURNITURE, categories: SAMPLE_CATEGORIES, plans: SAMPLE_PLAN_TEMPLATES, paints: SAMPLE_PAINTS }
const MAX_ITEMS = 500

const typeOf = (v: unknown): Type => { if (!TYPES.includes(v as Type)) throw new HttpError(400, 'type must be plots, contractors, furniture, categories, plans or paints'); return v as Type }
// First use: start from the sample data so the demo has something to show
const load = async (t: Type) => (await getDoc<Item[]>(t)) ?? SEED[t]

const text = (v: unknown, field: string, min: number, max: number) => {
  if (typeof v !== 'string' || v.trim().length < min || v.trim().length > max) throw new HttpError(400, `${field} must be ${min}-${max} characters`)
  return v.trim()
}
const num = (v: unknown, field: string, min: number, max: number) => {
  const n = typeof v === 'string' ? Number(v) : v
  if (typeof n !== 'number' || !Number.isFinite(n) || n < min || n > max) throw new HttpError(400, `${field} must be a number from ${min} to ${max}`)
  return n
}
const newId = (p: string) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`
const idOf = (v: unknown, p: string) => (typeof v === 'string' && /^[a-z0-9]{1,40}$/.test(v) ? v : newId(p))

// Photo links: https only, at most 8 (one per line in the admin form)
function photos(v: unknown): string[] {
  const list = Array.isArray(v) ? v : typeof v === 'string' ? v.split(/\s+/) : []
  const out = list.map(x => String(x).trim()).filter(Boolean)
  for (const u of out) { let ok = false; try { const url = new URL(u); ok = url.protocol === 'https:' && u.length <= 500 } catch { /* not a URL */ } if (!ok) throw new HttpError(400, 'Each photo must be an https:// link') }
  if (out.length > 8) throw new HttpError(400, 'At most 8 photos per plot')
  return out
}
// Short text list: array, or one per line / comma
function lines(v: unknown, max: number, len: number): string[] | undefined {
  const list = (Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[\n,]/) : []).map(x => String(x).trim().slice(0, len)).filter(Boolean).slice(0, max)
  return list.length ? list : undefined
}
function plot(b: Record<string, unknown>): Land {
  const widthFt = num(b.widthFt, 'Width', 10, 300), depthFt = num(b.depthFt, 'Depth', 10, 300)
  return {
    id: idOf(b.id, 'l'), source: 'listing',
    place: text(b.place, 'Place', 2, 80),
    widthFt, depthFt,
    cents: b.cents === undefined || b.cents === '' ? Math.round((widthFt * depthFt) / 43.56) / 10 : num(b.cents, 'Cents', 0.5, 1000),
    pricePerCent: num(b.pricePerCent, 'Price per cent', 1000, 100_000_000),
    road: typeof b.road === 'string' ? b.road.trim().slice(0, 40) : '',
    note: typeof b.note === 'string' && b.note.trim() ? b.note.trim().slice(0, 200) : undefined,
    photos: photos(b.photos),
    rating: b.rating === undefined || b.rating === '' ? undefined : num(b.rating, 'Rating', 0, 5),
    demand: ['high', 'medium', 'low'].includes(b.demand as string) ? b.demand as Land['demand'] : undefined,
    facing: typeof b.facing === 'string' && b.facing.trim() ? b.facing.trim().slice(0, 20) : undefined,
    about: typeof b.about === 'string' && b.about.trim() ? b.about.trim().slice(0, 600) : undefined,
    nearby: lines(b.nearby, 8, 60),
    bids: Array.isArray(b.bids) ? (b.bids as Land['bids'])!.slice(0, 50) : undefined, // kept as they were; buyers add bids through api/bid
    views: typeof b.views === 'number' ? b.views : undefined,
  }
}
// 3D model: an https .gltf or .glb link
function modelUrl(v: unknown): string | undefined {
  if (typeof v !== 'string' || !v.trim()) return undefined
  let ok = false
  try { const u = new URL(v.trim()); ok = u.protocol === 'https:' && /\.(gltf|glb)$/i.test(u.pathname) && v.length <= 500 } catch { /* not a URL */ }
  if (!ok) throw new HttpError(400, '3D model must be an https link to a .gltf or .glb file')
  return v.trim()
}
// A plan template: name, a line about it, and its layout (checked on a sample 40 x 60 ft plot so it is usable)
function planTemplate(b: Record<string, unknown>): PlanTemplate {
  let spec = b.spec
  if (typeof spec === 'string') { try { spec = JSON.parse(spec) } catch { throw new HttpError(400, 'Layout is not valid JSON') } }
  const l = specToLayout(spec as LayoutSpec)
  if (!l.layout) throw new HttpError(400, `Layout: ${l.error}`)
  const test = layoutPlan({ widthFt: 45, depthFt: 70, facing: 'East', bedrooms: 3 }, l.layout)
  if (!test.plan) throw new HttpError(400, `Layout: ${test.error}`)
  return { id: idOf(b.id, 't'), name: text(b.name, 'Name', 2, 60), about: typeof b.about === 'string' && b.about.trim() ? b.about.trim().slice(0, 200) : undefined, spec: spec as LayoutSpec }
}
function paint(b: Record<string, unknown>): Paint {
  const hex = typeof b.hex === 'string' && /^#[0-9a-fA-F]{6}$/.test(b.hex) ? b.hex : null
  if (!hex) throw new HttpError(400, 'Colour must be like #E4D3B4')
  return { id: idOf(b.id, 'c'), name: text(b.name, 'Name', 2, 40), hex, mood: text(b.mood ?? '', 'Feel', 0, 80), brand: text(b.brand ?? '', 'Brand', 0, 60), rate: num(b.rate, 'Price per sq.ft', 1, 500) }
}
function category(b: Record<string, unknown>): FurnitureCategory {
  const room = ROOMS.some(r => r.id === b.room) ? b.room as Room : 'any'
  return { id: idOf(b.id, 'k'), name: text(b.name, 'Name', 2, 40), room }
}
async function furniture(b: Record<string, unknown>): Promise<Furniture> {
  const cats = await load('categories') as FurnitureCategory[]
  if (!cats.some(c => c.id === b.category)) throw new HttpError(400, 'Pick a category')
  const opt = (v: unknown, n: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : undefined)
  return {
    id: idOf(b.id, 'f'), name: text(b.name, 'Name', 2, 80), category: b.category as string,
    price: Math.round(num(b.price, 'Price', 100, 10_000_000)),
    brand: opt(b.brand, 40), style: ['modern', 'warm', 'luxe'].includes(b.style as string) ? b.style as string : undefined,
    size: opt(b.size, 40), about: opt(b.about, 400), photos: photos(b.photos), model: modelUrl(b.model), credit: opt(b.credit, 80),
    rating: b.rating === undefined || b.rating === '' ? undefined : num(b.rating, 'Rating', 0, 5),
    stock: b.stock === undefined || b.stock === '' ? undefined : Math.round(num(b.stock, 'Stock', 0, 100000)),
  }
}
function contractor(b: Record<string, unknown>): Contractor {
  return {
    id: idOf(b.id, 'c'), source: 'nearby',
    name: text(b.name, 'Name', 2, 80), place: text(b.place, 'Place', 2, 80),
    rating: num(b.rating, 'Rating', 0, 5), jobs: Math.round(num(b.jobs, 'Homes built', 0, 100000)),
    rate: Math.round(num(b.rate, 'Rate per sq.ft', 500, 20000)), months: Math.round(num(b.months, 'Months', 1, 60)),
    licensed: b.licensed === true || b.licensed === 'true',
    team: b.team === undefined || b.team === '' ? undefined : Math.round(num(b.team, 'Crew size', 1, 2000)),
    photos: photos(b.photos),
    about: typeof b.about === 'string' && b.about.trim() ? b.about.trim().slice(0, 600) : undefined,
    skills: lines(b.skills, 8, 40),
    since: b.since === undefined || b.since === '' ? undefined : Math.round(num(b.since, 'Working since', 1950, 2100)),
    reviews: Array.isArray(b.reviews) ? (b.reviews as Contractor['reviews'])!.slice(0, 100) : undefined,
  }
}

export { load as loadCatalogDoc }

export async function GET(req: Request) {
  try {
    await limit(req, 'catalog', 300, 600, 'Too many requests, please wait a minute.')
    const t = typeOf(new URL(req.url).searchParams.get('type'))
    return json({ items: await load(t) })
  } catch (e) { return errorResponse(e) }
}

export async function POST(req: Request) {
  try {
    await requireAdmin(req)
    if (!storeConfigured()) throw new HttpError(503, 'Storage is not set up yet')
    const b = (await readJson(req, 20_000)) as { type?: unknown; item?: Record<string, unknown> }
    const t = typeOf(b.type)
    if (!b.item || typeof b.item !== 'object') throw new HttpError(400, 'item is required')
    const item: Item = t === 'plots' ? plot(b.item) : t === 'contractors' ? contractor(b.item) : t === 'categories' ? category(b.item) : t === 'plans' ? planTemplate(b.item) : t === 'paints' ? paint(b.item) : await furniture(b.item)
    const list = await load(t)
    const i = list.findIndex(x => x.id === item.id)
    const next = i >= 0 ? list.map((x, j) => (j === i ? item : x)) : [item, ...list]
    if (next.length > MAX_ITEMS) throw new HttpError(400, `At most ${MAX_ITEMS} ${t}`)
    await setDoc(t, next)
    return json({ item, items: next })
  } catch (e) { return errorResponse(e) }
}

export async function DELETE(req: Request) {
  try {
    await requireAdmin(req)
    if (!storeConfigured()) throw new HttpError(503, 'Storage is not set up yet')
    const b = (await readJson(req, 2000)) as { type?: unknown; id?: unknown }
    const t = typeOf(b.type)
    const next = (await load(t)).filter(x => x.id !== b.id)
    await setDoc(t, next)
    return json({ items: next })
  } catch (e) { return errorResponse(e) }
}
