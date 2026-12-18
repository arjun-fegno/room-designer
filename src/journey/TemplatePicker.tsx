import { useState } from 'react'
import { ArrowLeft, Check } from 'lucide-react'
import { PlanFloors } from '../house/PlanSvg'
import { FINISH_NAME, findTemplates, lakh } from './journey'
import type { Feature, Template } from './journey'
import type { Bhk } from '../house/house'

const FEATURES: Feature[] = ['car porch', 'pooja room', 'work area', 'balcony', 'upstairs bedrooms', 'small plot', 'garden space']

// Template + AI: the customer picks a ready design here, then shapes it with Aria
export default function TemplatePicker({ pick, back }: { pick: (t: Template) => void; back: () => void }) {
  const [maxCost, setMaxCost] = useState(0), [bhk, setBhk] = useState<Bhk | 0>(0), [features, setFeatures] = useState<Feature[]>([])
  const list = findTemplates({ maxCost, bhk: bhk || undefined, features })
  const chip = (on: boolean) => `chip ${on ? 'border-forest bg-forest text-white' : 'border-line bg-white'}`
  return (
    <main className="mx-auto max-w-[1200px] px-4 pb-16 pt-8 md:px-8">
      <button onClick={back} className="mb-4 flex items-center gap-1.5 text-sm text-ink-3 hover:text-ink"><ArrowLeft size={15} />Your projects</button>
      <h1 className="font-serif text-4xl">Pick a template</h1>
      <p className="mt-1 text-ink-2">Choose a starting design. Aria then helps you change it to fit your family.</p>
      <div className="mt-5 flex flex-wrap gap-x-6 gap-y-3 text-sm">
        <div className="flex flex-wrap items-center gap-1.5"><span className="mr-1 text-ink-3">Amount</span>{([[0, 'Any'], [3000000, '30 L'], [4000000, '40 L'], [6000000, '60 L']] as [number, string][]).map(([v, l]) => <button key={v} onClick={() => setMaxCost(v)} className={chip(maxCost === v)}>{l}</button>)}</div>
        <div className="flex flex-wrap items-center gap-1.5"><span className="mr-1 text-ink-3">Bedrooms</span>{([0, 2, 3, 4] as (Bhk | 0)[]).map(v => <button key={v} onClick={() => setBhk(v)} className={chip(bhk === v)}>{v || 'Any'}</button>)}</div>
        <div className="flex flex-wrap items-center gap-1.5"><span className="mr-1 text-ink-3">Must have</span>{FEATURES.map(f => <button key={f} onClick={() => setFeatures(x => x.includes(f) ? x.filter(y => y !== f) : [...x, f])} className={chip(features.includes(f))}>{f}</button>)}</div>
      </div>
      {!list.length && <div className="card mt-6 p-8 text-center text-ink-2">No template matches. Remove a filter.</div>}
      <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {list.map(t => (
          <li key={t.id}>
            <button onClick={() => pick(t)} className="card group w-full overflow-hidden text-left transition hover:border-forest hover:shadow-md">
              <PlanFloors plan={t.plan} compact className={`h-44 bg-paper p-3 ${t.plan.floors === 2 ? 'grid-cols-2' : ''}`} />
              <div className="p-4">
                <h2 className="font-serif text-xl">{t.name}</h2>
                <p className="text-sm text-ink-2">{t.plan.name} · {t.plan.builtUpSqft.toLocaleString('en-IN')} sq.ft · {FINISH_NAME[t.finish]}</p>
                <p className="mt-2 text-lg font-semibold">{lakh(t.cost)}</p>
                <div className="mt-2 flex flex-wrap gap-1">{t.features.map(f => <span key={f} className="rounded-full bg-cream px-2 py-0.5 text-[11px] text-ink-2">{f}</span>)}</div>
                <span className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-forest"><Check size={15} />Use this, design with Aria</span>
              </div>
            </button>
          </li>
        ))}
      </ul>
    </main>
  )
}
