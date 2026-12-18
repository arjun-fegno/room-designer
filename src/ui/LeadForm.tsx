import { useEffect, useState } from 'react'
import { Check, Loader2, MessageCircle, Phone, X } from 'lucide-react'
import { inr } from '../lib/catalogue'
import { lines, totals } from '../lib/engine'
import type { Session } from '../session'
import type { HouseDesign, Plot } from '../house/house'
import type { Style } from '../lib/catalogue'

// A whole-home design: the server rebuilds the plan from the plot and prices it itself.
export type HouseLead = { plot: Plot; budget: number; style: Style; design: HouseDesign; label: string; count: number; total: number }

export type LeadRequest = { source: 'aria' | 'ar' | 'quote'; notes?: string; visit?: boolean }
const SHOWROOM_WA = import.meta.env.VITE_SHOWROOM_WHATSAPP as string | undefined // e.g. 919895410410

// Sends the design to the showroom as a lead. Phone numbers are only collected here, with explicit consent.
export default function LeadForm({ s, house, req, close }: { s?: Session; house?: HouseLead; req: LeadRequest; close: () => void }) {
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [prefer, setPrefer] = useState<'whatsapp' | 'call'>('whatsapp')
  const [visit, setVisit] = useState(!!req.visit)
  const [consent, setConsent] = useState(false)
  const [state, setState] = useState<'idle' | 'sending' | 'done' | 'local'>('idle')
  const [error, setError] = useState('')
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }; addEventListener('keydown', k); return () => removeEventListener('keydown', k) }, [close])
  const total = house ? house.total : totals(s!.design, s!.budget, s!.room).total
  const count = house ? house.count : lines(s!.design, s!.room).length
  const label = house ? house.label : s!.room.name
  const digits = phone.replace(/[\s\-()+]/g, '').replace(/^91(?=\d{10}$)/, '')
  const phoneOk = /^[6-9]\d{9}$/.test(digits)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (name.trim().length < 2) return setError('Please enter your name.')
    if (!phoneOk) return setError('Please enter a valid 10-digit mobile number.')
    if (!consent) return setError('Please tick the box so the showroom may contact you.')
    setError(''); setState('sending')
    const lead = { name: name.trim(), phone: digits, prefer, visit, consent: true, source: req.source, notes: req.notes ?? '',
      ...(house ? { house: { plot: house.plot, budget: house.budget, style: house.style, design: house.design } }
        : { design: { room: s!.room.id, budget: s!.budget, style: s!.style, items: Object.values(s!.design) } }) }
    try {
      const r = await fetch('api/leads', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(lead) })
      const data = await r.json().catch(() => ({}))
      if (r.ok) return setState('done')
      if (r.status === 503) { // storage not set up: keep it on this device so nothing is lost
        try { localStorage.setItem('room-designer:pending-leads', JSON.stringify([lead, ...JSON.parse(localStorage.getItem('room-designer:pending-leads') || '[]')])) } catch { /* storage blocked */ }
        return setState('local')
      }
      setError(data.error || 'Could not send right now. Please try again.'); setState('idle')
    } catch {
      setError('No connection. Please check your internet and try again.'); setState('idle')
    }
  }

  const waText = encodeURIComponent(`Hi, I'm ${name.trim()}. I designed my ${label.toLowerCase()} (${count} products, ${inr(total)}). Please share a quote.`)

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="lead-title" className="fixed inset-0 z-[60] grid place-items-center bg-ink/50 p-4 backdrop-blur-sm" onClick={close}>
      <div className="fade-up w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="lead-title" className="font-serif text-2xl">{state === 'done' || state === 'local' ? 'Sent to the showroom' : 'Send this design to my WhatsApp'}</h2>
            <p className="mt-1 text-sm text-ink-3">{label} · {count} products · {inr(total)} <span className="text-ink-3">(indicative)</span></p>
          </div>
          <button onClick={close} className="rounded-full p-1 text-ink-3 hover:bg-cream" aria-label="Close"><X size={18} /></button>
        </div>

        {state === 'done' || state === 'local' ? (
          <div className="mt-5 space-y-3 text-sm">
            <p className="flex items-center gap-2 text-good"><Check size={18} />Thanks {name.trim().split(' ')[0]}! The showroom team will {prefer === 'call' ? 'call' : 'WhatsApp'} you{visit ? ' to fix a visit' : ''}.</p>
            {state === 'local' && <p className="rounded-lg bg-cream p-2 text-xs text-ink-2">Saved on this device. The showroom's lead inbox isn't connected yet, so it will be sent once it is set up.</p>}
            {SHOWROOM_WA && <a className="btn-primary w-full" href={`https://wa.me/${SHOWROOM_WA}?text=${waText}`} target="_blank" rel="noreferrer"><MessageCircle size={16} />Message the showroom now</a>}
            <button className="btn-ghost w-full" onClick={close}>Back to my design</button>
          </div>
        ) : (
          <form onSubmit={submit} className="mt-5 space-y-3" noValidate>
            <label className="block text-sm"><span className="text-ink-2">Your name</span>
              <input id="lead-name" autoComplete="name" value={name} onChange={e => setName(e.target.value)} className="mt-1 w-full rounded-xl border border-line px-3 py-2.5 outline-none focus:border-forest" />
            </label>
            <label className="block text-sm"><span className="text-ink-2">Mobile number</span>
              <div className="mt-1 flex rounded-xl border border-line focus-within:border-forest">
                <span className="grid place-items-center px-3 text-ink-3">+91</span>
                <input id="lead-phone" inputMode="tel" autoComplete="tel-national" value={phone} onChange={e => setPhone(e.target.value)} placeholder="98765 43210" className="w-full rounded-r-xl py-2.5 pr-3 outline-none" />
              </div>
            </label>
            <div className="flex gap-2 text-sm" role="radiogroup" aria-label="How should we contact you?">
              {([['whatsapp', MessageCircle, 'WhatsApp'], ['call', Phone, 'Phone call']] as const).map(([v, I, l]) => (
                <button type="button" key={v} role="radio" aria-checked={prefer === v} onClick={() => setPrefer(v)}
                  className={`chip flex flex-1 items-center justify-center gap-1.5 ${prefer === v ? 'border-forest bg-forest text-white' : 'border-line'}`}><I size={14} />{l}</button>
              ))}
            </div>
            <label className="flex items-center gap-2 text-sm"><input id="lead-visit" type="checkbox" checked={visit} onChange={e => setVisit(e.target.checked)} className="h-4 w-4 accent-[var(--color-forest)]" />Book a free showroom visit</label>
            <label className="flex items-start gap-2 text-xs text-ink-2"><input id="lead-consent" type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[var(--color-forest)]" />I agree that the showroom may contact me about this design. My details are used only for this.</label>
            {error && <p role="alert" className="text-sm text-bad">{error}</p>}
            <button type="submit" disabled={state === 'sending'} className="btn-primary w-full py-3">{state === 'sending' ? <><Loader2 size={16} className="animate-spin" />Sending…</> : 'Send my design'}</button>
          </form>
        )}
      </div>
    </div>
  )
}
