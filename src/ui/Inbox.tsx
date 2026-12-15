// The showroom's lead inbox (?inbox). PIN-protected because it shows customers' phone numbers.
import { useEffect, useMemo, useState } from 'react'
import { Flame, Loader2, Lock, MessageCircle, Phone, RefreshCw } from 'lucide-react'
import { STYLES, inr } from '../lib/catalogue'
import { Logo, Tag } from './common'

type Lead = {
  id: string; createdAt: string; name: string; phone: string; prefer: 'whatsapp' | 'call'; visit: boolean; source: 'aria' | 'ar' | 'quote'
  notes: string; room: string; style: string; budget: number; total: number; over: boolean; heat: number
  items: { id: string; name: string; brand: string; qty: number; cost: number }[]
}
const PIN_KEY = 'room-designer:inbox-pin'
const SOURCE = { aria: 'Talked to Aria', ar: 'Tried AR at home', quote: 'Asked for a quote' }
const heatTone = (h: number) => (h >= 60 ? { label: 'Hot', tone: 'bad' as const } : h >= 35 ? { label: 'Warm', tone: 'brass' as const } : { label: 'Cold', tone: 'neutral' as const })
const ago = (iso: string) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000)
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
}

export default function Inbox() {
  const [pin, setPin] = useState(() => { try { return sessionStorage.getItem(PIN_KEY) ?? '' } catch { return '' } })
  const [entered, setEntered] = useState(pin)
  const [leads, setLeads] = useState<Lead[] | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [sort, setSort] = useState<'heat' | 'new'>('heat')

  const load = async (p = pin) => {
    if (!p) return
    setLoading(true); setError('')
    try {
      const r = await fetch('api/leads', { headers: { 'x-inbox-pin': p } })
      const data = await r.json().catch(() => ({}))
      if (r.status === 401) { setError('Wrong PIN.'); setPin(''); try { sessionStorage.removeItem(PIN_KEY) } catch { /* ignore */ } ; return }
      if (!r.ok) { setError(data.error || 'Could not load the leads. Please try again.'); return }
      setLeads(data.leads); try { sessionStorage.setItem(PIN_KEY, p) } catch { /* ignore */ }
    } catch { setError('No connection.') } finally { setLoading(false) }
  }
  useEffect(() => { load() }, [pin])

  const sorted = useMemo(() => [...(leads ?? [])].sort((a, b) => (sort === 'heat' ? b.heat - a.heat : 0) || b.createdAt.localeCompare(a.createdAt)), [leads, sort])
  const stats = useMemo(() => {
    const l = leads ?? []
    return { count: l.length, hot: l.filter(x => x.heat >= 60).length, visits: l.filter(x => x.visit).length, value: l.reduce((s, x) => s + x.total, 0) }
  }, [leads])

  if (!pin) return (
    <main className="mx-auto max-w-sm px-6 py-20">
      <Logo />
      <h1 className="mt-10 font-serif text-3xl">Lead inbox</h1>
      <p className="mt-1 text-sm text-ink-2">For the showroom team. Enter the inbox PIN.</p>
      <form onSubmit={e => { e.preventDefault(); setPin(entered.trim()) }} className="mt-6 flex gap-2">
        <label className="sr-only" htmlFor="inbox-pin">PIN</label>
        <input id="inbox-pin" type="password" inputMode="numeric" autoComplete="current-password" value={entered} onChange={e => setEntered(e.target.value)} className="flex-1 rounded-xl border border-line bg-white px-3 py-2.5 outline-none focus:border-forest" />
        <button className="btn-primary"><Lock size={15} />Open</button>
      </form>
      {error && <p role="alert" className="mt-3 text-sm text-bad">{error}</p>}
    </main>
  )

  return (
    <main className="mx-auto max-w-[1200px] px-4 py-6 md:px-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <Logo />
        <div className="flex gap-2">
          <div className="flex rounded-full border border-line bg-white p-0.5 text-sm" role="radiogroup" aria-label="Sort leads">
            {(['heat', 'new'] as const).map(k => <button key={k} role="radio" aria-checked={sort === k} onClick={() => setSort(k)} className={`rounded-full px-3 py-1 ${sort === k ? 'bg-forest text-white' : 'text-ink-2'}`}>{k === 'heat' ? 'Hottest first' : 'Newest first'}</button>)}
          </div>
          <button onClick={() => load()} className="btn-ghost px-3 py-1.5"><RefreshCw size={14} className={loading ? 'animate-spin' : ''} />Refresh</button>
        </div>
      </header>

      <h1 className="mt-6 font-serif text-3xl">Lead inbox</h1>
      <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        {[['Leads', stats.count], ['Hot leads', stats.hot], ['Want a showroom visit', stats.visits], ['Designs worth', inr(stats.value)]].map(([l, v]) => (
          <div key={l as string} className="card p-4"><div className="label">{l}</div><div className="mt-1 font-serif text-2xl tabular-nums">{v}</div></div>
        ))}
      </div>
      {error && <p role="alert" className="mt-4 rounded-xl bg-bad/10 p-3 text-sm text-bad">{error}</p>}
      {loading && !leads && <p className="mt-6 flex items-center gap-2 text-ink-3"><Loader2 size={16} className="animate-spin" />Loading leads…</p>}
      {leads && leads.length === 0 && <p className="mt-6 rounded-xl bg-white p-6 text-center text-ink-2">No leads yet. They appear here when customers send their design from Aria, the AR view, or "Get my quote".</p>}

      <div className="mt-5 grid gap-4 md:grid-cols-2">
        {sorted.map(l => {
          const h = heatTone(l.heat)
          return (
            <article key={l.id} className="card p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2"><h2 className="text-lg font-semibold">{l.name}</h2><Tag tone={h.tone}><Flame size={11} />{h.label} · {l.heat}</Tag>{l.visit && <Tag tone="good">Wants a visit</Tag>}</div>
                  <p className="text-sm text-ink-3">{SOURCE[l.source]} · {ago(l.createdAt)} · prefers {l.prefer === 'call' ? 'a call' : 'WhatsApp'}</p>
                </div>
                <div className="flex shrink-0 gap-1.5">
                  <a href={`tel:+91${l.phone}`} className="grid h-9 w-9 place-items-center rounded-full border border-line hover:border-forest" aria-label={`Call ${l.name}`}><Phone size={15} /></a>
                  <a href={`https://wa.me/91${l.phone}?text=${encodeURIComponent(`Hi ${l.name.split(' ')[0]}, thanks for designing your ${l.room.toLowerCase()} with us!`)}`} target="_blank" rel="noreferrer" className="grid h-9 w-9 place-items-center rounded-full bg-forest text-white" aria-label={`WhatsApp ${l.name}`}><MessageCircle size={15} /></a>
                </div>
              </div>
              <p className="mt-1 select-all font-mono text-sm text-ink-2">+91 {l.phone.slice(0, 5)} {l.phone.slice(5)}</p>
              {l.notes && <p className="mt-3 rounded-lg bg-cream p-2.5 text-sm text-ink-2">{l.notes}</p>}
              <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
                <span><span className="text-ink-3">Room </span>{l.room}</span>
                <span><span className="text-ink-3">Style </span>{STYLES.find(s => s.id === l.style)?.name ?? l.style}</span>
                <span><span className="text-ink-3">Budget </span>{inr(l.budget)}</span>
                <span className={l.over ? 'text-bad' : ''}><span className="text-ink-3">Design </span>{inr(l.total)}</span>
              </div>
              {l.items.length > 0 && (
                <details className="mt-3 text-sm">
                  <summary className="cursor-pointer text-forest">{l.items.length} products</summary>
                  <ul className="mt-2 space-y-1">{l.items.map(i => <li key={i.id} className="flex justify-between gap-3"><span className="truncate"><span className="text-ink-3">{i.brand} · </span>{i.name}</span><span className="tabular-nums">{inr(i.cost)}</span></li>)}</ul>
                </details>
              )}
            </article>
          )
        })}
      </div>
    </main>
  )
}
