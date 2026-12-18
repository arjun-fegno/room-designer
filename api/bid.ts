// A buyer bids on a listed plot. Public, rate limited. Only a first name and initial are kept, never a phone number.
import { landPrice, minBid } from '../src/journey/journey.ts'
import type { Land } from '../src/journey/journey.ts'
import { HttpError, errorResponse, json, readJson } from './_lib/http.ts'
import { setDoc, storeConfigured } from './_lib/store.ts'
import { limit } from './_lib/limit.ts'
import { loadCatalogDoc } from './catalog.ts'

export async function POST(req: Request) {
  try {
    if (!storeConfigured()) throw new HttpError(503, 'Storage is not set up yet')
    await limit(req, 'bid', 10, 3600, 'Too many bids from you this hour. Please try later.')
    const b = (await readJson(req, 2000)) as { plotId?: unknown; name?: unknown; amount?: unknown }
    const name = typeof b.name === 'string' ? b.name.trim().replace(/\s+/g, ' ') : ''
    if (name.length < 2 || name.length > 60) throw new HttpError(400, 'Enter your name')
    const amount = Math.round(Number(b.amount))
    const plots = await loadCatalogDoc('plots') as Land[]
    const l = plots.find(x => x.id === b.plotId)
    if (!l) throw new HttpError(404, 'This plot is no longer listed')
    if (!Number.isFinite(amount) || amount > landPrice(l) * 3) throw new HttpError(400, 'Enter a sensible amount')
    if (amount < minBid(l)) throw new HttpError(400, `Your bid must be at least ₹${minBid(l).toLocaleString('en-IN')}`)
    const parts = name.split(' '), shown = parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.` : parts[0]
    const next = { ...l, bids: [...(l.bids ?? []), { name: shown, amount, at: Date.now() }].slice(-50) }
    await setDoc('plots', plots.map(x => (x.id === l.id ? next : x)))
    return json({ plot: next })
  } catch (e) { return errorResponse(e) }
}
