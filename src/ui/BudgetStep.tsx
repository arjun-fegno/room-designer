import { useState } from 'react'
import { ArrowLeft, ArrowRight, Info } from 'lucide-react'
import { STYLES, inr } from '../lib/catalogue'
import { makePlan } from '../lib/engine'
import type { Session } from '../App'

export const PRESETS = [50000, 100000, 200000]
const SWATCH: Record<string, string[]> = { modern: ['#26272a', '#f6f6f3', '#9a9a96'], warm: ['#a87b52', '#c8775a', '#e9e3da'], luxe: ['#f4f1ec', '#c9a55c', '#2f5446'] }

export function BudgetPicker({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const isPreset = PRESETS.includes(value)
  const [custom, setCustom] = useState(isPreset ? '' : String(value))
  const [customOn, setCustomOn] = useState(!isPreset)
  const setFromText = (t: string) => {
    const digits = t.replace(/[^\d]/g, '').slice(0, 8)
    setCustom(digits)
    const n = Number(digits)
    if (n >= 10000) onChange(n)
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      {PRESETS.map(p => (
        <button key={p} onClick={() => { setCustomOn(false); onChange(p) }}
          className={`chip px-5 py-2.5 text-base ${value === p && !customOn ? 'border-forest bg-forest text-white' : 'border-line bg-white hover:border-ink-3'}`}>
          {inr(p)}
        </button>
      ))}
      <label className={`chip flex items-center gap-1 px-4 py-2 text-base ${customOn ? 'border-forest bg-white ring-1 ring-forest' : 'border-line bg-white'}`}>
        <span className="text-ink-3">Custom ₹</span>
        <input inputMode="numeric" placeholder="e.g. 150000" value={custom ? Number(custom).toLocaleString('en-IN') : ''}
          onFocus={() => setCustomOn(true)} onChange={e => setFromText(e.target.value)}
          className="w-28 bg-transparent outline-none" aria-label="Custom budget in rupees" />
      </label>
      {customOn && custom !== '' && Number(custom) < 10000 && <span className="text-sm text-bad">Minimum ₹10,000</span>}
    </div>
  )
}

export default function BudgetStep({ s, update, back, next }: { s: Session; update: (p: Partial<Session>) => void; back: () => void; next: () => void }) {
  const cheapest = makePlan('budget', s.budget, s.style, s.room, {})
  return (
    <main className="mx-auto max-w-[1000px] px-4 pb-16 pt-6 md:px-8 md:pt-10">
      <span className="label">Step 2 of 4</span>
      <h1 className="mt-2 font-serif text-3xl md:text-4xl">What's your total budget?</h1>
      <p className="mt-2 text-ink-2">Products only. We'll never recommend a combination that costs more than this.</p>
      <div className="mt-6"><BudgetPicker value={s.budget} onChange={budget => update({ budget })} /></div>
      <div className={`mt-4 flex items-start gap-2 rounded-xl p-3 text-sm ${cheapest.fits && !cheapest.dropped.length ? 'bg-good/10 text-good' : 'bg-brass/15 text-[#7a5f33]'}`}>
        <Info size={16} className="mt-0.5 shrink-0" />
        <span>
          {cheapest.fits
            ? <>A complete {s.room.name.toLowerCase()} starts at <b>{inr(cheapest.total)}</b> with catalogue products{cheapest.dropped.length ? ` (${cheapest.note?.toLowerCase()})` : ''}. Your budget of <b>{inr(s.budget)}</b> leaves room to upgrade.</>
            : cheapest.note}
        </span>
      </div>

      <h2 className="mt-10 font-serif text-2xl">Pick a style</h2>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        {STYLES.map(st => (
          <button key={st.id} onClick={() => update({ style: st.id })} aria-pressed={s.style === st.id}
            className={`card p-5 text-left transition ${s.style === st.id ? 'border-forest ring-2 ring-forest' : 'hover:border-ink-3'}`}>
            <div className="flex gap-1.5">{SWATCH[st.id].map(c => <span key={c} className="h-8 w-8 rounded-full border border-line" style={{ background: c }} />)}</div>
            <div className="mt-4 font-medium">{st.name}</div>
            <div className="text-sm text-ink-3">{st.blurb}</div>
          </button>
        ))}
      </div>

      <div className="sticky bottom-0 -mx-4 mt-10 flex items-center justify-between gap-3 border-t border-line bg-cream/95 px-4 py-3 backdrop-blur md:static md:mx-0 md:border-0 md:bg-transparent md:p-0">
        <button className="btn-ghost" onClick={back}><ArrowLeft size={16} />Back</button>
        <button className="btn-primary px-6 py-3" onClick={next}>Open design studio <ArrowRight size={16} /></button>
      </div>
    </main>
  )
}
