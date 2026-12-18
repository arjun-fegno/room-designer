// Home-building journey: two ways to build (from a template, or from scratch), stage by stage,
// from money and land to the house number. Pure functions, no randomness, so it can be tested.
// Rates, rules and listings are indicative sample data for a prototype, never advice or real offers.
import { planFor } from '../house/house.ts'
import type { Bhk, Floors, HousePlan, Plot } from '../house/house.ts'

export type Track = 'template' | 'scratch' | 'ai' // ai: the plan was made with Aria; only the steps after the design are left
export type StageId = 'choose' | 'finance' | 'land' | 'needs' | 'design' | 'approvals' | 'contractor' | 'build' | 'inspect'
export const STAGES: Record<StageId, { name: string; short: string; points: string[] }> = {
  choose: { name: 'Choose a template', short: 'Template', points: ['Amount', 'Size', 'Features of the house', 'Requirement gathering'] },
  finance: { name: 'Money & EMI', short: 'Money & EMI', points: ['Total cost', 'Your savings', 'Monthly EMI'] },
  land: { name: 'Land', short: 'Land', points: ['Your own land', 'Best deals on sale', 'Existing land'] },
  needs: { name: 'Requirements', short: 'Needs', points: ['Rooms', 'Facilities', 'Lifestyle needs'] },
  design: { name: 'Architect & design', short: 'Design', points: ['Floor plan', 'Elevation', 'Revisions'] },
  approvals: { name: 'Estimate', short: 'Estimate', points: ['Construction cost', 'Government documents', 'Negotiation', 'Agreement'] },
  contractor: { name: 'Contractor', short: 'Contractor', points: ['Your contractors', 'Contractors near you', 'Negotiation', 'Agreement'] },
  build: { name: 'Construction', short: 'Build', points: ['Structure stages and updates'] },
  inspect: { name: 'Inspection & house number', short: 'Handover', points: ['Quality checks', 'Occupancy and house number'] },
}
export const TRACKS: Record<Track, { name: string; blurb: string; stages: StageId[] }> = {
  template: { name: 'Build from a template', blurb: 'Pick a ready house design by amount, size and features. Fastest way to start.', stages: ['choose', 'land', 'approvals', 'contractor', 'build', 'inspect'] },
  scratch: { name: 'Build from scratch', blurb: 'Plan the money, find land, list your needs and design your own home.', stages: ['finance', 'land', 'needs', 'design', 'approvals', 'contractor', 'build', 'inspect'] },
  ai: { name: 'Designed with Aria', blurb: 'Your plan, paint and furniture are done with Aria. Now the money, papers, builder and construction.', stages: ['approvals', 'finance', 'contractor', 'build', 'inspect'] },
}

/* ---------- Construction cost ---------- */
export type Finish = 'basic' | 'standard' | 'premium'
// Indicative Kerala rates per sq.ft of built-up area, labour + material, 2026
export const RATE: Record<Finish, number> = { basic: 1900, standard: 2300, premium: 2900 }
export const FINISH_NAME: Record<Finish, string> = { basic: 'Basic', standard: 'Standard', premium: 'Premium' }
// Share of the building cost by part (adds up to 1)
export const COST_SPLIT: [string, number][] = [['Foundation & plinth', 0.15], ['Walls & columns', 0.2], ['Roof slab', 0.15], ['Plastering & painting', 0.12], ['Electrical & plumbing', 0.13], ['Flooring & tiles', 0.12], ['Doors, windows & finishing', 0.13]]
export const EXTRA = { compound: 1100, permitFees: 0.005, contingency: 0.05 } // compound wall per running ft; fees and buffer as a share
export type Estimate = { build: number; parts: { name: string; cost: number }[]; compound: number; fees: number; contingency: number; total: number }
export function estimate(sqft: number, finish: Finish, plot?: Pick<Plot, 'widthFt' | 'depthFt'>): Estimate {
  const build = Math.round(Math.max(0, sqft) * RATE[finish])
  const compound = plot ? Math.round(2 * (plot.widthFt + plot.depthFt) * EXTRA.compound) : 0
  const fees = Math.round(build * EXTRA.permitFees)
  const contingency = Math.round((build + compound) * EXTRA.contingency)
  return { build, parts: COST_SPLIT.map(([name, s]) => ({ name, cost: Math.round(build * s) })), compound, fees, contingency, total: build + compound + fees + contingency }
}

/* ---------- Templates ---------- */
export type Feature = 'car porch' | 'pooja room' | 'work area' | 'balcony' | 'upstairs bedrooms' | 'small plot' | 'garden space'
export type Template = { id: string; name: string; plot: Plot; finish: Finish; features: Feature[]; plan: HousePlan; cost: number }
const T: [string, string, number, number, Bhk, Floors, Finish][] = [
  ['nest', 'Kochu Veedu', 25, 40, 2, 1, 'basic'],
  ['compact', 'Compact Twin', 25, 45, 3, 2, 'standard'],
  ['family', 'Family Courtyard', 40, 60, 3, 1, 'standard'],
  ['nalukettu', 'Modern Nalukettu', 50, 70, 4, 1, 'premium'],
  ['villa', 'Two-floor Villa', 35, 55, 4, 2, 'premium'],
  ['starter', 'Starter Home', 30, 45, 2, 1, 'standard'],
]
function featuresOf(plot: Plot, plan: HousePlan): Feature[] {
  const has = (t: string) => plan.rooms.some(r => r.type === t)
  const f: Feature[] = []
  if (has('parking')) f.push('car porch')
  if (has('pooja')) f.push('pooja room')
  if (has('work')) f.push('work area')
  if (has('balcony')) f.push('balcony')
  if (plan.floors === 2) f.push('upstairs bedrooms')
  if (plot.widthFt * plot.depthFt <= 1200) f.push('small plot')
  if (plot.widthFt * plot.depthFt * 0.0929 - plan.builtUpSqft * 0.0929 / plan.floors > 120) f.push('garden space')
  return f
}
export const TEMPLATES: Template[] = T.map(([id, name, w, d, bhk, floors, finish]) => {
  const plot: Plot = { widthFt: w, depthFt: d, facing: 'East', bedrooms: bhk, floors }
  const plan = planFor(plot, bhk).plan
  if (!plan) throw new Error(`template ${id} does not fit its plot`)
  return { id, name, plot, finish, plan, features: featuresOf(plot, plan), cost: estimate(plan.builtUpSqft, finish, plot).total }
})
export type TemplateFilter = { maxCost?: number; maxPlotSqft?: number; bhk?: Bhk; features?: Feature[] }
export function findTemplates(f: TemplateFilter): Template[] {
  return TEMPLATES
    .filter(t => (!f.maxCost || t.cost <= f.maxCost) && (!f.maxPlotSqft || t.plot.widthFt * t.plot.depthFt <= f.maxPlotSqft) && (!f.bhk || t.plan.bhk === f.bhk) && (f.features ?? []).every(x => t.features.includes(x)))
    .sort((a, b) => a.cost - b.cost)
}

/* ---------- Money & home loan ---------- */
export type Finance = { savings: number; income: number; expenses: number; years: number }
export const BANKS = [
  { name: 'State bank', rate: 8.5, fee: 0.0035 },
  { name: 'Co-operative bank', rate: 9.25, fee: 0.0025 },
  { name: 'Private bank', rate: 8.75, fee: 0.005 },
  { name: 'Housing finance company', rate: 9.5, fee: 0.005 },
]
export const MAX_EMI_SHARE = 0.5 // banks usually keep all EMIs within about half of take-home pay
export const MAX_LTV = 0.8 // and lend up to about 80% of the cost; the rest is your own money
export function emi(principal: number, ratePct: number, years: number): number {
  if (principal <= 0 || years <= 0) return 0
  const r = ratePct / 1200, n = years * 12
  return r === 0 ? Math.round(principal / n) : Math.round((principal * r * (1 + r) ** n) / ((1 + r) ** n - 1))
}
// Biggest loan whose EMI fits the monthly room
export function maxLoan(monthly: number, ratePct: number, years: number): number {
  if (monthly <= 0 || years <= 0) return 0
  const r = ratePct / 1200, n = years * 12
  return Math.floor(r === 0 ? monthly * n : (monthly * ((1 + r) ** n - 1)) / (r * (1 + r) ** n))
}
export type LoanPlan = { bank: string; rate: number; loan: number; emi: number; fee: number; interest: number; budget: number; ok: boolean; note: string }
export function loanPlan(f: Finance, cost: number): LoanPlan[] {
  const room = Math.max(0, f.income * MAX_EMI_SHARE - f.expenses)
  return BANKS.map(b => {
    const need = Math.max(0, cost - f.savings)
    const cap = Math.min(maxLoan(room, b.rate, f.years), Math.floor(cost * MAX_LTV))
    const loan = Math.min(need, cap)
    const e = emi(loan, b.rate, f.years)
    const ok = loan >= need
    const note = need === 0 ? 'Your savings cover it, no loan needed' : ok ? 'Fits your income' : f.savings < cost * (1 - MAX_LTV) ? `Banks want about ${Math.round((1 - MAX_LTV) * 100)}% from you: save ${inr(Math.ceil(cost * (1 - MAX_LTV) - f.savings))} more` : `Short by ${inr(need - loan)}: lower the cost or take a longer term`
    return { bank: b.name, rate: b.rate, loan, emi: e, fee: Math.round(loan * b.fee), interest: e * f.years * 12 - loan, budget: f.savings + loan, ok, note }
  }).sort((a, b) => b.budget - a.budget || a.emi - b.emi)
}

/* ---------- Land ---------- */
export type Land = { id: string; place: string; cents: number; pricePerCent: number; widthFt: number; depthFt: number; road: string; source: 'mine' | 'listing'; note?: string; photos?: string[]
  // listing details (admin): area rating 0-5, demand, facing, about, nearby places, buyers' bids
  rating?: number; demand?: Demand; facing?: string; about?: string; nearby?: string[]; bids?: Bid[]; views?: number }
export type Demand = 'high' | 'medium' | 'low'
export type Bid = { name: string; amount: number; at: number }
// Demand shown to buyers: what the showroom set, else from how many bids came in
export const demandOf = (l: Land): Demand => l.demand ?? ((l.bids?.length ?? 0) >= 4 ? 'high' : (l.bids?.length ?? 0) >= 1 ? 'medium' : 'low')
export const topBid = (l: Land) => Math.max(0, ...(l.bids ?? []).map(b => b.amount))
// A bid must beat the best bid and be at least 80% of the asking price
export const minBid = (l: Land) => Math.max(Math.round(landPrice(l) * 0.8), topBid(l) + 10000)
export const CENT_SQFT = 435.6
const DAY = 86_400_000, T0 = Date.UTC(2026, 10, 1)
// Sample plot photos (Unsplash, free to use) for the demo listings; the admin page can add real ones
export const PLOT_PHOTOS = [
  'https://images.unsplash.com/photo-1527160666479-3131d2b7042d',
  'https://images.unsplash.com/photo-1707009699022-4863a35e5f4d',
  'https://images.unsplash.com/photo-1744358399532-9769248a6d58',
  'https://images.unsplash.com/photo-1749026314459-3fb459710f01',
  'https://images.unsplash.com/photo-1693745412924-b4a3ad33e4a3',
  'https://images.unsplash.com/photo-1591602192372-a9264a610421',
  'https://images.unsplash.com/photo-1764012393825-faba8412c93b',
  'https://images.unsplash.com/photo-1766671965446-ce640da4700e',
  'https://images.unsplash.com/photo-1777063012792-e7c1ae9025da',
  'https://images.unsplash.com/photo-1651769005074-2ef5c6f74276',
  'https://images.unsplash.com/photo-1586803555480-d98e84e39cf2',
  'https://images.unsplash.com/photo-1494187570835-b188e7f0f26e',
  'https://images.unsplash.com/photo-1495107334309-fcf20504a5ab',
  'https://images.unsplash.com/photo-1745757392529-c04da3b8a116',
  'https://images.unsplash.com/photo-1599809563132-4b678fb6f611',
]
export const photoUrl = (u: string, w = 800) => (u.startsWith('https://images.unsplash.com/') && !u.includes('?') ? `${u}?w=${w}&q=70&auto=format&fit=crop` : u)
export const samplePhotos = (n: number) => [0, 1, 2].map(k => PLOT_PHOTOS[(n * 3 + k) % PLOT_PHOTOS.length])
export const SAMPLE_LISTINGS: Land[] = [
  { id: 'l1', place: 'Kakkanad, Ernakulam', cents: 5, pricePerCent: 950000, widthFt: 40, depthFt: 54, road: '6 m road', source: 'listing' , photos: samplePhotos(0), rating: 4.5, demand: 'high', facing: 'East', views: 412, about: 'Level, dry plot in a growing IT area. Clear title, ready to register.', nearby: ['Infopark 3 km', 'School 1 km', 'Hospital 2 km'], bids: [{ name: 'Rahul K.', amount: 4500000, at: T0 + 2 * DAY }, { name: 'Anitha M.', amount: 4600000, at: T0 + 5 * DAY }, { name: 'Faisal P.', amount: 4650000, at: T0 + 9 * DAY }, { name: 'Joseph T.', amount: 4700000, at: T0 + 12 * DAY }] },
  { id: 'l2', place: 'Thrissur East', cents: 6.5, pricePerCent: 520000, widthFt: 45, depthFt: 63, road: '4 m road', source: 'listing' , photos: samplePhotos(1), rating: 4.2, demand: 'medium', facing: 'North', views: 188, about: 'Quiet residential lane, near the temple and bus stop.', nearby: ['Bus stop 300 m', 'Market 1.5 km'], bids: [{ name: 'Sreeja V.', amount: 3100000, at: T0 + 4 * DAY }] },
  { id: 'l3', place: 'Kazhakkoottam, Thiruvananthapuram', cents: 4, pricePerCent: 780000, widthFt: 33, depthFt: 53, road: '5 m road', source: 'listing' , photos: samplePhotos(2), rating: 4.0, demand: 'high', facing: 'West', views: 356, about: 'Close to Technopark. Slight slope at the back.', nearby: ['Technopark 2 km', 'Highway 800 m'], bids: [{ name: 'Arun S.', amount: 2900000, at: T0 + 3 * DAY }, { name: 'Nisha R.', amount: 3000000, at: T0 + 7 * DAY }] },
  { id: 'l4', place: 'Perinthalmanna, Malappuram', cents: 8, pricePerCent: 320000, widthFt: 50, depthFt: 70, road: '8 m road', source: 'listing' , photos: samplePhotos(3), rating: 3.8, demand: 'low', facing: 'South', views: 97, about: 'Large plot with coconut trees, good for a two-storey home with garden.', nearby: ['Town 4 km', 'School 2 km'] },
  { id: 'l5', place: 'Kottayam town', cents: 5.5, pricePerCent: 600000, widthFt: 42, depthFt: 57, road: '3 m road', source: 'listing', note: 'Narrow road: check car access' , photos: samplePhotos(4), rating: 3.6, demand: 'medium', facing: 'East', views: 141, about: 'Town plot, walking distance to shops.', nearby: ['KSRTC stand 1 km', 'Medical college 5 km'], bids: [{ name: 'Thomas J.', amount: 2800000, at: T0 + 6 * DAY }] },
]
export const landPrice = (l: Land) => Math.round(l.cents * l.pricePerCent)
// Cheapest land a house fits on, within the money left for land
export function bestDeals(listings: Land[], bhk: Bhk, maxLand: number): (Land & { fits: boolean; price: number })[] {
  return listings.map(l => ({ ...l, price: landPrice(l), fits: !!planFor({ widthFt: l.widthFt, depthFt: l.depthFt, facing: 'East', bedrooms: bhk, floors: 1 }, bhk).plan || !!planFor({ widthFt: l.widthFt, depthFt: l.depthFt, facing: 'East', bedrooms: bhk, floors: 2 }, bhk).plan }))
    .filter(l => !maxLand || l.price <= maxLand)
    .sort((a, b) => Number(b.fits) - Number(a.fits) || a.pricePerCent - b.pricePerCent)
}
// Papers to check before you buy or build on land
export const LAND_CHECKS = ['Title deed in the seller’s name', 'Encumbrance certificate (13+ years)', 'Latest land tax receipt', 'Possession certificate from the village office', 'Not paddy or wetland in the data bank', 'Road access width', 'Survey sketch matches the plot']

/* ---------- Requirements ---------- */
export type Needs = { bhk: Bhk; floors: Floors; facilities: string[]; lifestyle: string[] }
export const FACILITIES = ['Car porch', 'Pooja room', 'Work area', 'Store room', 'Home office', 'Rainwater harvesting', 'Solar panels', 'Well', 'Sit-out', 'Open terrace']
export const LIFESTYLE = ['Elders at home (ground-floor bedroom)', 'Work from home', 'Kids', 'Pets', 'Guests often', 'Low maintenance', 'Wheelchair friendly']
export function needsToPlot(n: Needs, land: Pick<Land, 'widthFt' | 'depthFt'> | null): Plot {
  return { widthFt: land?.widthFt ?? 40, depthFt: land?.depthFt ?? 60, facing: 'East', bedrooms: n.bhk, floors: n.floors }
}

/* ---------- Approvals ---------- */
export type Doc = { id: string; name: string; from: string; auto: boolean; needs: string[] }
// Kerala building permit path, in the order they are needed. `auto` = we can fill it from what you entered.
export const DOCS: Doc[] = [
  { id: 'title', name: 'Title deed & tax receipt', from: 'You', auto: false, needs: [] },
  { id: 'ec', name: 'Encumbrance certificate', from: 'Sub-registrar office', auto: false, needs: [] },
  { id: 'possession', name: 'Possession certificate', from: 'Village office', auto: false, needs: ['title'] },
  { id: 'sketch', name: 'Site plan & location sketch', from: 'Generated from your plan', auto: true, needs: [] },
  { id: 'drawings', name: 'Building drawings (plan, section, elevation)', from: 'Generated from your plan', auto: true, needs: ['sketch'] },
  { id: 'form', name: 'Building permit application', from: 'Filled for you (K-SMART)', auto: true, needs: ['title', 'possession', 'drawings'] },
  { id: 'permit', name: 'Building permit', from: 'Panchayat / municipality', auto: false, needs: ['form', 'ec'] },
  { id: 'power', name: 'Temporary power connection', from: 'KSEB', auto: true, needs: ['permit'] },
]
export type DocState = Record<string, 'todo' | 'ready' | 'done'>
export function docStatus(state: DocState, d: Doc): 'blocked' | 'todo' | 'ready' | 'done' {
  const s = state[d.id] ?? 'todo'
  if (s === 'done' || s === 'ready') return s
  return d.needs.every(n => state[n] === 'done' || state[n] === 'ready') ? 'todo' : 'blocked'
}
// Fill every paper we can, in order, as soon as what it needs is in place
export function autoClear(state: DocState): DocState {
  const next = { ...state }
  let moved = true
  while (moved) {
    moved = false
    for (const d of DOCS) if (d.auto && (next[d.id] ?? 'todo') === 'todo' && d.needs.every(n => next[n] === 'done' || next[n] === 'ready')) { next[d.id] = 'ready'; moved = true }
  }
  return next
}

/* ---------- Negotiation & agreement ---------- */
// Counter-offer: meet in the middle of their quote and your target, never above their quote or below your target
export function counter(quote: number, target: number, round: number): number {
  if (quote <= target) return quote
  const step = [0.5, 0.65, 0.8][Math.min(round, 2)]
  return Math.round(target + (quote - target) * step)
}
export const PAYMENTS: [string, number][] = [['Signing the agreement', 0.1], ['Foundation done', 0.15], ['Plinth & walls to lintel', 0.2], ['Roof slab cast', 0.2], ['Plastering & wiring', 0.15], ['Flooring & finishing', 0.15], ['Handover', 0.05]]
export function schedule(total: number) {
  let paid = 0
  return PAYMENTS.map(([at, s], i) => { const amt = i === PAYMENTS.length - 1 ? total - paid : Math.round(total * s); paid += amt; return { at, amount: amt } })
}

export type Contractor = { id: string; name: string; place: string; rating: number; jobs: number; rate: number; months: number; source: 'mine' | 'nearby'; licensed: boolean
  team?: number // crew size: 1 = an individual who works alone (plus hired labour), more = a team or company
  photos?: string[]; about?: string; skills?: string[]; reviews?: Review[]; since?: number }
export type Review = { name: string; stars: number; text: string; at: number }
// Sample photos of homes (Unsplash, free to use) for the demo contractors
export const HOUSE_PHOTOS = [
  'https://images.unsplash.com/photo-1642667670006-6b3059ccf96d',
  'https://images.unsplash.com/photo-1678780910715-9592ca6d2098',
  'https://images.unsplash.com/photo-1605276374104-dee2a0ed3cd6',
  'https://images.unsplash.com/photo-1605146769289-440113cc3d00',
  'https://images.unsplash.com/photo-1580587771525-78b9dba3b914',
  'https://images.unsplash.com/photo-1512917774080-9991f1c4c750',
  'https://images.unsplash.com/photo-1629692747458-b3360f3267d0',
  'https://images.unsplash.com/photo-1747192904662-e03e8da1e0ab',
  'https://images.unsplash.com/photo-1508450859948-4e04fabaa4ea',
  'https://images.unsplash.com/photo-1723110994499-df46435aa4b3',
  'https://images.unsplash.com/photo-1785585508871-ba4cf66d6728',
  'https://images.unsplash.com/photo-1593786267440-550458cc882a',
]
const housePhotos = (n: number) => [0, 1, 2].map(k => HOUSE_PHOTOS[(n * 3 + k) % HOUSE_PHOTOS.length])

export const SAMPLE_CONTRACTORS: Contractor[] = [
  { id: 'c1', name: 'Sample Builders', place: 'Ernakulam', rating: 4.6, jobs: 48, rate: 2350, months: 9, source: 'nearby', licensed: true, team: 35, photos: housePhotos(0), since: 2009, about: 'Family-run builder doing modern Kerala homes, fixed-price contracts.', skills: ['Contemporary', 'Two-storey', 'Turnkey'], reviews: [{ name: 'Manoj P.', stars: 5, text: 'Finished a month early, very clean work.', at: T0 }, { name: 'Lekha S.', stars: 4, text: 'Good quality, a few small delays on tiling.', at: T0 + 8 * DAY }] },
  { id: 'c2', name: 'Demo Constructions', place: 'Thrissur', rating: 4.3, jobs: 31, rate: 2150, months: 10, source: 'nearby', licensed: true, team: 14, photos: housePhotos(1), since: 2013, about: 'Budget and mid-range homes around Thrissur.', skills: ['Budget homes', 'Renovation'], reviews: [{ name: 'Biju K.', stars: 4, text: 'Fair price, honest with bills.', at: T0 + 3 * DAY }] },
  { id: 'c3', name: 'Example Homes', place: 'Kottayam', rating: 4.8, jobs: 22, rate: 2600, months: 8, source: 'nearby', licensed: true, team: 9, photos: housePhotos(2), since: 2016, about: 'Premium finishes, traditional Kerala roofs and nalukettu designs.', skills: ['Traditional', 'Premium', 'Wood work'], reviews: [{ name: 'Anna G.', stars: 5, text: 'Beautiful roof work. Worth the price.', at: T0 + 2 * DAY }, { name: 'Vinod R.', stars: 5, text: 'Kept us updated every week with photos.', at: T0 + 10 * DAY }] },
  { id: 'c4', name: 'Test Labour Contract', place: 'Malappuram', rating: 3.9, jobs: 60, rate: 1850, months: 12, source: 'nearby', licensed: false, team: 1, photos: housePhotos(3), since: 2005, about: 'Labour contract only; you buy the materials.', skills: ['Labour only'], reviews: [{ name: 'Shaji M.', stars: 3, text: 'Cheap but needs close watching.', at: T0 + 5 * DAY }] },
  { id: 'c5', name: 'Rajan K. (sample)', place: 'Palakkad', rating: 4.7, jobs: 19, rate: 1950, months: 11, source: 'nearby', licensed: true, team: 1, photos: housePhotos(1), since: 2011, about: 'Independent civil contractor. Stays on site every day and hires local masons for each stage.', skills: ['Budget homes', 'Laterite walls', 'Personal supervision'], reviews: [{ name: 'Anil V.', stars: 5, text: 'Was on site every single day. Honest with every bill.', at: T0 + 3 * DAY }, { name: 'Sini R.', stars: 4, text: 'Took a bit longer, but quality was good.', at: T0 + 20 * DAY }] },
  { id: 'c6', name: 'Shibu Mathew (sample)', place: 'Kottayam', rating: 4.4, jobs: 12, rate: 2100, months: 10, source: 'nearby', licensed: true, team: 1, photos: housePhotos(2), since: 2015, about: 'Engineer who builds a few homes a year himself. Good for small plots and tight budgets.', skills: ['Small plots', 'Cost control'], reviews: [{ name: 'Deepa M.', stars: 5, text: 'Saved us a lot on materials.', at: T0 + 5 * DAY }, { name: 'Ajith K.', stars: 4, text: 'Clear about costs from day one.', at: T0 + 12 * DAY }] },
  { id: 'c7', name: 'Hameed P. (sample)', place: 'Kozhikode', rating: 4.1, jobs: 27, rate: 1800, months: 12, source: 'nearby', licensed: false, team: 1, photos: housePhotos(3), since: 2003, about: 'Experienced mason contractor, labour plus supervision. You buy materials.', skills: ['Masonry', 'Plastering', 'Labour contract'], reviews: [{ name: 'Fathima N.', stars: 4, text: 'Very neat plastering work.', at: T0 + 9 * DAY }, { name: 'Ramesh B.', stars: 3, text: 'Good work, slow replies on the phone.', at: T0 + 30 * DAY }] },
]
// Best value first: rating and licence count, then price
// Individual or team, from the crew size
export const isTeam = (c: Pick<Contractor, 'team'>) => (c.team ?? 10) > 1
export function rankContractors(list: Contractor[], sqft: number) {
  return list.map(c => ({ ...c, quote: Math.round(c.rate * sqft), score: c.rating * 20 + (c.licensed ? 10 : -20) + Math.min(c.jobs, 50) / 5 - (c.rate - 2000) / 50 }))
    .sort((a, b) => b.score - a.score)
}

export function agreement(o: { owner: string; party: string; kind: 'contractor' | 'approval'; work: string; amount: number; months: number; place: string }): string {
  const date = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })
  return [
    `CONSTRUCTION AGREEMENT (DRAFT)`, ``,
    `Date: ${date}`, `Owner: ${o.owner || '__________'}`, `${o.kind === 'contractor' ? 'Contractor' : 'Party'}: ${o.party || '__________'}`, `Site: ${o.place || '__________'}`, ``,
    `1. Work: ${o.work}.`,
    `2. Price: ${inr(o.amount)}, fixed for the drawings and specification attached. Changes only in writing, priced before work starts.`,
    `3. Time: ${o.months} months from the agreement. Delay beyond this, other than for rain or approved changes, costs 0.1% of the price per week, up to 5%.`,
    `4. Payments, only after each stage is checked:`,
    ...schedule(o.amount).map(p => `   - ${p.at}: ${inr(p.amount)}`),
    `5. Quality: materials as per the specification and IS codes. The owner or engineer may check any stage before the next starts.`,
    `6. Defects: the contractor fixes defects found within 12 months of handover at their own cost. 5% is held until then.`,
    `7. Safety and labour: the contractor is responsible for workers, insurance and site safety.`,
    `8. Disputes: talk first; then mediation; then the courts at ${o.place || 'the site'}.`, ``,
    `Owner signature: ____________        ${o.kind === 'contractor' ? 'Contractor' : 'Party'} signature: ____________`, ``,
    `Draft from a prototype. Have a lawyer check it before signing.`,
  ].join('\n')
}

/* ---------- Construction & inspection ---------- */
export type Milestone = { id: string; name: string; week: number; checks: string[] }
export const MILESTONES: Milestone[] = [
  { id: 'found', name: 'Foundation', week: 3, checks: ['Pit depth as per drawing', 'Rubble / RCC footing as designed', 'Anti-termite treatment done'] },
  { id: 'plinth', name: 'Plinth beam', week: 5, checks: ['Plinth level matches drawing', 'Damp-proof course laid', 'Steel cover and spacing checked'] },
  { id: 'walls', name: 'Walls to lintel', week: 10, checks: ['Walls in plumb and line', 'Openings at drawing size', 'Lintel concrete cured 7 days'] },
  { id: 'slab', name: 'Roof slab', week: 15, checks: ['Shuttering level and firm', 'Steel checked before casting', 'Slab cured 14 days', 'Cube test passed'] },
  { id: 'services', name: 'Wiring & plumbing', week: 19, checks: ['Conduits before plaster', 'Pipes pressure-tested', 'Earthing done'] },
  { id: 'plaster', name: 'Plastering', week: 23, checks: ['No hollow sound on tapping', 'Corners straight', 'Cured 7 days'] },
  { id: 'floor', name: 'Flooring & tiles', week: 28, checks: ['Slopes to drains in bathrooms', 'No hollow tiles', 'Joints filled'] },
  { id: 'finish', name: 'Doors, paint & fittings', week: 34, checks: ['Doors close freely', 'Taps and flush leak-free', 'All switches and sockets work'] },
]
// One update on the site timeline: posted by the contractor (with photos) or a reply from the homeowner
export type SiteNote = { at: number; text: string; by?: 'contractor' | 'you'; photos?: string[] }
// ready: the contractor says the stage is finished; done: the homeowner checked it and released the payment
// Each stage: contractor posts updates -> marks it finished (ready) -> owner checks, gives feedback and approves
// (approved) -> owner releases the stage payment (done, paidAt)
export type BuildLog = Record<string, { done: boolean; ready?: boolean; approved?: boolean; feedback?: string; rating?: number; paidAt?: number; checked: string[]; notes: SiteNote[] }>
// Stage payment: 10% advance with the foundation, 85% spread over the stages, 5% kept till handover
export const stagePay = (total: number, id: string) => { const i = MILESTONES.findIndex(m => m.id === id); return Math.round(total * 0.85 / MILESTONES.length + (i === 0 ? total * 0.1 : 0)) }
export function progress(log: BuildLog) {
  const done = MILESTONES.filter(m => log[m.id]?.done).length
  const next = MILESTONES.find(m => !log[m.id]?.done) ?? null
  return { done, total: MILESTONES.length, pct: Math.round((done / MILESTONES.length) * 100), next }
}
// A stage can be marked done only once its quality checks are ticked and the stage before it is done
export function canComplete(log: BuildLog, id: string): string | null {
  const i = MILESTONES.findIndex(m => m.id === id)
  if (i < 0) return 'Unknown stage'
  if (i > 0 && !log[MILESTONES[i - 1].id]?.done) return `Finish ${MILESTONES[i - 1].name} first`
  const left = MILESTONES[i].checks.filter(c => !log[id]?.checked.includes(c))
  return left.length ? `${left.length} quality check${left.length > 1 ? 's' : ''} left` : null
}
export const HANDOVER = [
  { id: 'completion', name: 'Completion certificate from your engineer', needs: 'All construction stages done' },
  { id: 'occupancy', name: 'Apply for occupancy certificate (K-SMART)', needs: 'Completion certificate' },
  { id: 'inspect', name: 'Local body site inspection', needs: 'Occupancy application' },
  { id: 'tax', name: 'Property tax assessed', needs: 'Occupancy certificate' },
  { id: 'number', name: 'House number allotted', needs: 'Property tax paid' },
  { id: 'kseb', name: 'Permanent power & water connections', needs: 'House number' },
]

/* ---------- The whole journey ---------- */
export type Msg = { from: 'you' | 'them'; text: string; at: number }
// A contractor's reply to a customer's message (sample: worked out from what was asked, not a real person)
export function contractorReply(c: Contractor, text: string, sqft: number): string {
  const t = text.toLowerCase(), quote = Math.round(c.rate * sqft)
  if (/price|rate|cost|quote|discount|less|budget|lakh|₹/.test(t)) return `My rate is ₹${c.rate.toLocaleString('en-IN')}/sq.ft, so about ₹${(quote / 100000).toFixed(1)} lakh for your ${sqft.toLocaleString('en-IN')} sq.ft. If you confirm this month I can do ${Math.round(c.rate * 0.95).toLocaleString('en-IN')}.`
  if (/visit|site|meet|come|see/.test(t)) return 'I can come to the site this Saturday morning. Please share the location.'
  if (/time|month|when|start|finish|long/.test(t)) return `I can start in 2 weeks and finish in about ${c.months} months.`
  if (/licen|insur|warrant|guarantee/.test(t)) return c.licensed ? 'Yes, I am licensed, and I give 12 months on any defects.' : 'I am not licensed. Your engineer would need to sign the drawings.'
  if (/team|crew|worker|alone/.test(t)) return isTeam(c) ? `We are a team of ${c.team}, with our own masons, carpenters and electricians.` : 'I work on my own and hire trusted local masons for each stage. I stay on site myself.'
  return 'Thanks for your message. I will call you back today.'
}
export type Journey = {
  track: Track | null; stage: StageId
  done: StageId[]
  owner: string
  template: string | null
  finance: Finance
  land: Land | null; myLand: Land[]
  needs: Needs
  finish: Finish
  docs: DocState
  approvalDeal: { quote: number; target: number; round: number; agreed: number | null }
  contractor: string | null; myContractors: Contractor[]
  contractorDeal: { quote: number; target: number; round: number; agreed: number | null }
  build: BuildLog
  handover: string[]
  messages?: Record<string, Msg[]> // chats with contractors, by contractor id
  quotes?: Record<string, Quote> // quote requests and negotiation, by contractor id
  aiPlan?: HousePlan | null; aiPlot?: Plot // set (not saved) when the plan comes from Aria
}
export const freshJourney = (): Journey => ({
  track: null, stage: 'choose', done: [], owner: '', template: null,
  finance: { savings: 1500000, income: 120000, expenses: 10000, years: 20 },
  land: null, myLand: [],
  needs: { bhk: 3, floors: 1, facilities: ['Sit-out', 'Work area'], lifestyle: [] },
  finish: 'standard', docs: {},
  approvalDeal: { quote: 0, target: 0, round: 0, agreed: null },
  contractor: null, myContractors: [],
  contractorDeal: { quote: 0, target: 0, round: 0, agreed: null },
  build: {}, handover: [],
})
export const templateOf = (j: Journey) => TEMPLATES.find(t => t.id === j.template) ?? null
// The house this journey is building: the template's plan, or one drawn from your needs on your land
export function houseOf(j: Journey): { plan: HousePlan | null; reason?: string; plot: Plot } {
  if (j.aiPlan && j.aiPlot) return { plan: j.aiPlan, plot: j.aiPlot }
  const t = j.track === 'template' ? templateOf(j) : null
  if (t) return { plan: t.plan, plot: t.plot }
  const plot = needsToPlot(j.needs, j.land)
  const r = planFor(plot, j.needs.bhk)
  return { plan: r.plan ?? null, reason: r.reason, plot }
}
export function costOfJourney(j: Journey): Estimate | null {
  const { plan, plot } = houseOf(j)
  const finish = j.track === 'template' ? templateOf(j)?.finish ?? j.finish : j.finish
  return plan ? estimate(plan.builtUpSqft, finish, plot) : null
}
export const nextStage = (j: Journey): StageId | null => {
  if (!j.track) return null
  const list = TRACKS[j.track].stages
  return list[list.indexOf(j.stage) + 1] ?? null
}

export const inr = (n: number) => '₹' + Math.round(n).toLocaleString('en-IN')
export const lakh = (n: number) => n >= 1e7 ? `₹${(n / 1e7).toFixed(2)} Cr` : `₹${(n / 1e5).toFixed(1)} L`

/* ---------- Quotes & negotiation with contractors ----------
   Owner asks for quotes -> each contractor sends its price -> owner offers lower -> contractor accepts or
   counters -> owner accepts a price -> that contractor is hired (contractorDeal.agreed).
   Replies come from the contractor portal (#/contractor). For the demo, sample contractors reply by
   themselves unless "answer quotes myself" is on in the portal (localStorage ird:pro-manual = '1'). */
export type QuoteStatus = 'asked' | 'quoted' | 'offer' | 'counter' | 'agreed' | 'declined'
export type QuoteLog = { by: 'you' | 'them'; amount: number; at: number; text?: string }
export type Quote = { status: QuoteStatus; amount: number; first?: number; months?: number; log: QuoteLog[]; due?: number }
const L = (n: number) => `₹${(n / 100000).toFixed(1)} L`
export const manualQuotes = () => { try { return localStorage.getItem('ird:pro-manual') === '1' } catch { return false } }

export function askQuotes(j: Journey, ids: string[], now = Date.now()): Journey {
  const q = { ...(j.quotes ?? {}) }
  ids.forEach((id, i) => { if (!q[id] || q[id].status === 'declined') q[id] = { status: 'asked', amount: 0, log: [{ by: 'you', amount: 0, at: now, text: 'Please send your quote for this house' }], due: now + 1500 + i * 900 } })
  return { ...j, quotes: q }
}
export function makeOffer(j: Journey, id: string, amount: number, now = Date.now()): Journey | string {
  const q = j.quotes?.[id]; if (!q || !['quoted', 'counter'].includes(q.status)) return 'Wait for their quote first'
  if (!(amount > 0)) return 'Give an amount'
  if (amount >= q.amount) return acceptQuote(j, id)
  return { ...j, quotes: { ...j.quotes, [id]: { ...q, status: 'offer', log: [...q.log, { by: 'you', amount: Math.round(amount), at: now }], due: now + 2500 } } }
}
// Owner accepts the contractor's latest price: that contractor is hired
export function acceptQuote(j: Journey, id: string, now = Date.now()): Journey | string {
  const q = j.quotes?.[id]; if (!q || !['quoted', 'counter'].includes(q.status)) return 'No price from them to accept yet'
  return hire(j, id, q.amount, { ...q, status: 'agreed', log: [...q.log, { by: 'you', amount: q.amount, at: now, text: 'Accepted' }], due: undefined })
}
function hire(j: Journey, id: string, amount: number, q: Quote): Journey {
  const quotes = { ...j.quotes, [id]: q }
  for (const k in quotes) if (k !== id && !['agreed', 'declined'].includes(quotes[k].status)) quotes[k] = { ...quotes[k], status: 'declined', due: undefined }
  return { ...j, quotes, contractor: id, contractorDeal: { quote: q.first ?? amount, target: amount, round: q.log.filter(x => x.by === 'you' && x.amount && x.text !== 'Accepted').length, agreed: amount } }
}
// Contractor's answer (portal, or the sample contractor itself)
export function contractorAnswer(j: Journey, id: string, a: { kind: 'quote' | 'accept' | 'counter' | 'decline'; amount?: number; months?: number; text?: string }, now = Date.now()): Journey {
  const q = j.quotes?.[id]; if (!q) return j
  if (a.kind === 'quote') return { ...j, quotes: { ...j.quotes, [id]: { ...q, status: 'quoted', amount: a.amount!, first: a.amount, months: a.months, log: [...q.log, { by: 'them', amount: a.amount!, at: now, text: a.text }], due: undefined } } }
  if (a.kind === 'decline') return { ...j, quotes: { ...j.quotes, [id]: { ...q, status: 'declined', log: [...q.log, { by: 'them', amount: 0, at: now, text: a.text ?? 'Sorry, we cannot take this job' }], due: undefined } } }
  const offer = q.log.filter(x => x.by === 'you' && x.amount).at(-1)?.amount ?? q.amount
  if (a.kind === 'accept') return hire(j, id, offer, { ...q, status: 'agreed', amount: offer, log: [...q.log, { by: 'them', amount: offer, at: now, text: a.text ?? 'Agreed. Happy to build your home.' }], due: undefined })
  return { ...j, quotes: { ...j.quotes, [id]: { ...q, status: 'counter', amount: a.amount!, log: [...q.log, { by: 'them', amount: a.amount!, at: now, text: a.text }], due: undefined } } }
}
// Sample contractor's own reply: quote = rate x area; accepts an offer within 6% of its quote, else meets halfway
export function autoAnswer(j: Journey, c: Contractor & { quote: number }, now = Date.now()): Journey {
  const q = j.quotes?.[c.id]; if (!q || q.due === undefined || q.due > now) return j
  if (q.status === 'asked') return contractorAnswer(j, c.id, { kind: 'quote', amount: c.quote, months: c.months, text: `for the full structure and finishing, ${c.months} months` }, now)
  if (q.status !== 'offer') return j
  const first = q.first ?? c.quote, floor = Math.round(first * 0.94), offer = q.log.filter(x => x.by === 'you' && x.amount).at(-1)!.amount
  if (offer >= floor) return contractorAnswer(j, c.id, { kind: 'accept' }, now)
  const meet = Math.max(floor, Math.round((offer + q.amount) / 2 / 1000) * 1000)
  return contractorAnswer(j, c.id, { kind: 'counter', amount: meet, text: meet === floor ? `${L(meet)} is our best price` : `We can do ${L(meet)}` }, now)
}
export function tickQuotes(j: Journey, list: (Contractor & { quote: number })[], now = Date.now()): Journey {
  if (manualQuotes() || !j.quotes) return j
  let out = j
  for (const c of list) out = autoAnswer(out, c, now)
  return out
}
