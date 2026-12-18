import { useEffect, useState } from 'react'
import { ArrowLeft, BadgeCheck, Calendar, Compass, Eye, Flame, Gavel, HardHat, MapPin, ShieldAlert, Star } from 'lucide-react'
import { demandOf, lakh, landPrice, minBid, photoUrl, topBid } from '../journey/journey'
import type { Contractor, Demand, Land } from '../journey/journey'
import { loadCatalog } from '../lib/catalogApi'

// Detail pages for a listed plot (photos, rating, demand, bids) and a contractor (photos of their homes, rating, reviews).

export function Stars({ value, size = 14 }: { value: number; size?: number }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${value} out of 5`}>
      {[1, 2, 3, 4, 5].map(i => <Star key={i} size={size} className={i <= Math.round(value) ? 'fill-brass text-brass' : 'text-line'} />)}
    </span>
  )
}

const DEMAND: Record<Demand, { label: string; cls: string }> = {
  high: { label: 'High demand', cls: 'bg-bad/10 text-bad' },
  medium: { label: 'Some interest', cls: 'bg-brass/15 text-ink' },
  low: { label: 'Low demand', cls: 'bg-good/10 text-good' },
}
export function DemandBadge({ l }: { l: Land }) {
  const d = DEMAND[demandOf(l)]
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${d.cls}`}><Flame size={12} />{d.label}</span>
}

function Gallery({ photos = [], alt }: { photos?: string[]; alt: string }) {
  const [k, setK] = useState(0)
  if (!photos.length) return <div className="grid h-72 place-items-center rounded-3xl bg-sand/50 text-ink-3"><MapPin size={32} /></div>
  return (
    <div>
      <img src={photoUrl(photos[k], 1400)} alt={`${alt}, photo ${k + 1}`} referrerPolicy="no-referrer" className="h-72 w-full rounded-3xl object-cover md:h-[420px]" />
      {photos.length > 1 && (
        <div className="mt-3 flex gap-2 overflow-x-auto">
          {photos.map((p, i) => (
            <button key={p + i} onClick={() => setK(i)} aria-label={`Show photo ${i + 1}`} className={`shrink-0 overflow-hidden rounded-xl ring-2 ${i === k ? 'ring-forest' : 'ring-transparent opacity-70 hover:opacity-100'}`}>
              <img src={photoUrl(p, 240)} alt="" referrerPolicy="no-referrer" className="h-16 w-24 object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

const Fact = ({ icon: I, label, value }: { icon: typeof MapPin; label: string; value: React.ReactNode }) => (
  <div className="rounded-2xl border border-line bg-white p-3"><div className="flex items-center gap-1.5 text-xs text-ink-3"><I size={13} />{label}</div><div className="mt-1 font-medium">{value}</div></div>
)
const date = (t: number) => new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })

function useItem<T extends { id: string }>(type: 'plots' | 'contractors', id: string) {
  const [item, setItem] = useState<T | null | undefined>(undefined)
  useEffect(() => { loadCatalog(type, true).then(list => setItem((list as unknown as T[]).find(x => x.id === id) ?? null)) }, [type, id])
  return [item, setItem] as const
}

const Missing = ({ what, back }: { what: string; back: () => void }) => (
  <main className="mx-auto max-w-md px-4 py-24 text-center"><h1 className="font-serif text-3xl">This {what} is no longer listed</h1><button onClick={back} className="btn-primary mt-6">Go back</button></main>
)

export function PlotDetail({ id, back, notify, inDialog }: { id: string; back: () => void; notify: (m: string, t?: 'good' | 'bad') => void; inDialog?: boolean }) {
  const [l, setL] = useItem<Land>('plots', id)
  const [name, setName] = useState('')
  const [amount, setAmount] = useState('')
  const [busy, setBusy] = useState(false)
  if (l === undefined) return <main className="p-16 text-center text-ink-3">Loading…</main>
  if (!l) return <Missing what="plot" back={back} />
  const bids = [...(l.bids ?? [])].sort((a, b) => b.amount - a.amount)
  const bid = async () => {
    setBusy(true)
    try {
      const r = await fetch('api/bid', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ plotId: l.id, name, amount: Number(amount) }) })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error || 'Could not place the bid')
      setL(j.plot); setAmount(''); notify('Your bid is in. The showroom will call the top bidders.', 'good')
      loadCatalog('plots', true)
    } catch (e) { notify(e instanceof Error ? e.message : 'Could not place the bid', 'bad') }
    setBusy(false)
  }
  return (
    <main className="mx-auto max-w-[1200px] px-4 pb-16 pt-6 md:px-8">
      {!inDialog && <button onClick={back} className="flex items-center gap-1.5 text-sm text-ink-2 hover:text-ink"><ArrowLeft size={16} />Back</button>}
      <div className="mt-4 grid gap-8 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div>
          <Gallery photos={l.photos} alt={l.place} />
          <div className="mt-6 flex flex-wrap items-center gap-3"><h1 className="font-serif text-4xl">{l.place}</h1><DemandBadge l={l} /></div>
          <div className="mt-2 flex flex-wrap items-center gap-3 text-sm text-ink-2">
            {l.rating !== undefined && <span className="flex items-center gap-1.5"><Stars value={l.rating} />{l.rating.toFixed(1)} area rating</span>}
            {l.views !== undefined && <span className="flex items-center gap-1"><Eye size={14} />{l.views} views</span>}
            <span className="flex items-center gap-1"><Gavel size={14} />{bids.length} bids</span>
          </div>
          {l.about && <p className="mt-4 text-ink-2">{l.about}</p>}
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Fact icon={MapPin} label="Size" value={`${l.cents} cents`} />
            <Fact icon={MapPin} label="Shape" value={`${l.widthFt} × ${l.depthFt} ft`} />
            <Fact icon={Compass} label="Facing" value={l.facing ?? '—'} />
            <Fact icon={MapPin} label="Road" value={l.road || '—'} />
          </div>
          {!!l.nearby?.length && <div className="mt-5"><span className="label">Nearby</span><div className="mt-2 flex flex-wrap gap-2">{l.nearby.map(n => <span key={n} className="chip border-line bg-white">{n}</span>)}</div></div>}
          {l.note && <p className="mt-4 flex items-center gap-2 text-sm text-bad"><ShieldAlert size={15} />{l.note}</p>}
        </div>

        <aside className="space-y-4 lg:sticky lg:top-6 lg:self-start">
          <div className="card p-5">
            <span className="label">Asking price</span>
            <div className="mt-1 font-serif text-4xl">{lakh(landPrice(l))}</div>
            <div className="text-sm text-ink-3">{lakh(l.pricePerCent)} per cent</div>
            {topBid(l) > 0 && <div className="mt-3 rounded-xl bg-cream p-3 text-sm">Highest bid <b className="float-right">{lakh(topBid(l))}</b></div>}
            <form onSubmit={e => { e.preventDefault(); bid() }} className="mt-4 space-y-2">
              <input value={name} onChange={e => setName(e.target.value.slice(0, 60))} placeholder="Your name" aria-label="Your name" className="w-full rounded-xl border border-line px-3 py-2.5 outline-none focus:border-forest" />
              <input value={amount} onChange={e => setAmount(e.target.value.replace(/\D/g, '').slice(0, 10))} inputMode="numeric" placeholder={`Your bid, at least ₹${minBid(l).toLocaleString('en-IN')}`} aria-label="Bid amount in rupees" className="w-full rounded-xl border border-line px-3 py-2.5 outline-none focus:border-forest" />
              {amount && <p className="text-xs text-ink-3">= {lakh(Number(amount))}</p>}
              <button className="btn-primary w-full" disabled={busy || name.trim().length < 2 || !amount}><Gavel size={16} />Place bid</button>
              <p className="text-xs text-ink-3">A bid is not a payment. Visit the plot and check the papers before paying anything.</p>
            </form>
          </div>
          <div className="card p-5">
            <span className="label">Bids ({bids.length})</span>
            {bids.length ? (
              <ul className="mt-3 divide-y divide-line text-sm">
                {bids.map((b, i) => <li key={i} className="flex items-center justify-between py-2"><span>{i === 0 && <span className="mr-1.5 rounded bg-forest px-1.5 py-0.5 text-[10px] text-white">TOP</span>}{b.name}<span className="ml-2 text-xs text-ink-3">{date(b.at)}</span></span><b>{lakh(b.amount)}</b></li>)}
              </ul>
            ) : <p className="mt-2 text-sm text-ink-3">No bids yet. Be the first.</p>}
          </div>
        </aside>
      </div>
    </main>
  )
}

export function ContractorDetail({ id, back }: { id: string; back: () => void }) {
  const [c] = useItem<Contractor>('contractors', id)
  if (c === undefined) return <main className="p-16 text-center text-ink-3">Loading…</main>
  if (!c) return <Missing what="contractor" back={back} />
  const reviews = c.reviews ?? []
  return (
    <main className="mx-auto max-w-[1200px] px-4 pb-16 pt-6 md:px-8">
      <button onClick={back} className="flex items-center gap-1.5 text-sm text-ink-2 hover:text-ink"><ArrowLeft size={16} />Back</button>
      <div className="mt-4 grid gap-8 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div>
          <Gallery photos={c.photos} alt={`Homes by ${c.name}`} />
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <h1 className="font-serif text-4xl">{c.name}</h1>
            {c.licensed ? <span className="inline-flex items-center gap-1 rounded-full bg-good/10 px-2.5 py-0.5 text-xs font-medium text-good"><BadgeCheck size={13} />Licensed</span>
              : <span className="inline-flex items-center gap-1 rounded-full bg-bad/10 px-2.5 py-0.5 text-xs font-medium text-bad"><ShieldAlert size={13} />No licence</span>}
          </div>
          <div className="mt-2 flex items-center gap-2 text-sm text-ink-2"><Stars value={c.rating} />{c.rating.toFixed(1)} · {reviews.length} reviews · {c.place}</div>
          {c.about && <p className="mt-4 text-ink-2">{c.about}</p>}
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Fact icon={HardHat} label="Rate" value={`₹${c.rate.toLocaleString('en-IN')}/sq.ft`} />
            <Fact icon={Calendar} label="Time to build" value={`${c.months} months`} />
            <Fact icon={BadgeCheck} label="Homes built" value={c.jobs} />
            <Fact icon={Calendar} label="Working since" value={c.since ?? '—'} />
          </div>
          {!!c.skills?.length && <div className="mt-5"><span className="label">Good at</span><div className="mt-2 flex flex-wrap gap-2">{c.skills.map(n => <span key={n} className="chip border-line bg-white">{n}</span>)}</div></div>}
        </div>
        <aside className="card p-5 lg:self-start">
          <span className="label">Reviews</span>
          <div className="mt-2 flex items-end gap-2"><span className="font-serif text-4xl">{c.rating.toFixed(1)}</span><Stars value={c.rating} size={16} /></div>
          {reviews.length ? (
            <ul className="mt-4 space-y-4">
              {reviews.map((r, i) => <li key={i} className="border-t border-line pt-3 text-sm"><div className="flex items-center justify-between"><b className="font-medium">{r.name}</b><Stars value={r.stars} size={12} /></div><p className="mt-1 text-ink-2">{r.text}</p><p className="mt-1 text-xs text-ink-3">{date(r.at)}</p></li>)}
            </ul>
          ) : <p className="mt-3 text-sm text-ink-3">No reviews yet.</p>}
          <p className="mt-4 text-xs text-ink-3">Always ask to see a home they built and get three written quotes.</p>
        </aside>
      </div>
    </main>
  )
}
