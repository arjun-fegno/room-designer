import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { MessageCircle, Send, Star, X, ArrowLeft, ArrowRight, Banknote, Building2, Check, ClipboardCheck, FileText, Gavel, HardHat, Home as HomeIcon, Landmark, LayoutGrid, ListChecks, Lock, MapPin, Plus, RotateCcw, Ruler, Sparkles, Wand2 } from 'lucide-react'
import { PlanFloors } from '../house/PlanSvg'
import { getProject, saveProject } from '../projects'
import { cachedCatalog, loadCatalog } from '../lib/catalogApi'
import PlotPhotos from '../ui/PlotPhotos'
import { askQuotes, makeOffer, acceptQuote, tickQuotes, stagePay, contractorReply, isTeam, photoUrl } from './journey'
import { WEBGL } from '../three/snapshot'
import { RenderBoundary } from '../ui/common'
import type { Bhk, Floors } from '../house/house'
import {
  DOCS, FACILITIES, FINISH_NAME, HANDOVER, LAND_CHECKS, LIFESTYLE, MILESTONES, RATE, STAGES, TRACKS,
  BANKS, MAX_LTV, emi, agreement, autoClear, bestDeals, canComplete, costOfJourney, counter, docStatus, findTemplates, freshJourney, houseOf, inr, lakh, landPrice, loanPlan, nextStage, progress, rankContractors, templateOf,
} from './journey'
import type { QuoteStatus, Msg, Contractor, Feature, Finish, Journey as J, Land, StageId, Track } from './journey'

const HouseExterior3D = lazy(() => import('../house/HouseExterior3D'))
import { AI_STAGES, gateAi, startAi } from './aiJourney'
import type { HousePlan, Plot } from '../house/house'
const load = (id: string): J => ({ ...freshJourney(), ...(getProject(id)?.journey ?? {}) })
const ICON: Record<StageId, typeof HomeIcon> = { choose: LayoutGrid, finance: Banknote, land: MapPin, needs: ListChecks, design: Ruler, approvals: Landmark, contractor: HardHat, build: Building2, inspect: ClipboardCheck }
type Up = (p: Partial<J>) => void
type Props = { j: J; up: Up; notify: (t: string, tone?: 'good' | 'bad') => void }
const num = (v: string) => Number(v.replace(/[^\d.]/g, '').slice(0, 10)) || 0

export default function Journey({ projectId, track, stage, onStage, home, openPlanner, notify }: { projectId: string; track?: Track; stage?: StageId; onStage?: (s: StageId) => void; home: () => void; openPlanner: () => void; notify: (t: string, tone?: 'good' | 'bad') => void }) {
  // Opened for a track from the home page: go straight into it, keeping progress if it is the same track
  const [j, setJ] = useState<J>(() => { const x = load(projectId); const y = track && x.track !== track ? { ...x, track, stage: TRACKS[track].stages[0], done: [] } : x; return stage && y.track && TRACKS[y.track].stages.includes(stage) ? { ...y, stage } : y })
  useEffect(() => { if (JSON.stringify(getProject(projectId)?.journey) !== JSON.stringify(j)) saveProject(projectId, { journey: j }) }, [j, projectId])
  // the stage lives in the address too: Back/Forward move between stages, a refresh stays on the same one
  useEffect(() => { if (stage && j.track && TRACKS[j.track].stages.includes(stage) && stage !== j.stage) setJ(x => ({ ...x, stage })) }, [stage]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (j.track && j.stage !== stage) onStage?.(j.stage) }, [j.stage, j.track]) // eslint-disable-line react-hooks/exhaustive-deps
  const up: Up = p => setJ(x => ({ ...x, ...p }))
  const go = (stage: StageId) => { up({ stage }); window.scrollTo({ top: 0, behavior: 'smooth' }) }
  const finishStage = () => {
    const n = nextStage(j)
    up({ done: j.done.includes(j.stage) ? j.done : [...j.done, j.stage], ...(n ? { stage: n } : {}) })
    if (n) window.scrollTo({ top: 0, behavior: 'smooth' }); else notify('Your home is complete. Congratulations!', 'good')
  }
  const reset = () => { if (confirm('Start the journey again? Everything entered here will be cleared.')) setJ(freshJourney()) }

  if (!j.track) return <PickTrack pick={t => up({ track: t, stage: TRACKS[t].stages[0], done: [] })} home={home} />
  const stages = TRACKS[j.track].stages
  const cost = costOfJourney(j)
  const body: Record<StageId, React.ReactNode> = {
    choose: <Choose j={j} up={up} notify={notify} />, finance: <Finance j={j} up={up} notify={notify} />, land: <LandStage j={j} up={up} notify={notify} />,
    needs: <Needs j={j} up={up} notify={notify} />, design: <Design j={j} up={up} notify={notify} openPlanner={openPlanner} />,
    approvals: <Approvals j={j} up={up} notify={notify} />, contractor: <ContractorStage j={j} up={up} notify={notify} />,
    build: <Build j={j} up={up} notify={notify} />, inspect: <Inspect j={j} up={up} notify={notify} />,
  }
  const blocker = gate(j)
  const last = !nextStage(j)
  return (
    <main className="mx-auto max-w-[1440px] px-4 pb-24 pt-6 md:px-8">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div><span className="label">{TRACKS[j.track].name}</span><h1 className="font-serif text-2xl md:text-3xl">Your home-building journey</h1></div>
        <div className="flex items-center gap-2 text-sm">
          {cost && <span className="rounded-full bg-white px-3 py-1.5 text-ink-2">Estimated house cost <b className="text-ink">{lakh(cost.total)}</b></span>}
          <button className="btn-ghost px-3 py-1.5" onClick={() => up({ track: null })}>Switch track</button>
          <button className="btn-ghost px-3 py-1.5" onClick={reset} aria-label="Start again"><RotateCcw size={14} /></button>
        </div>
      </div>
      <nav aria-label="Journey stages" className="mb-6 flex gap-1.5 overflow-x-auto pb-1">
        {stages.map((s, i) => {
          const I = ICON[s], on = s === j.stage, ok = j.done.includes(s)
          return (
            <button key={s} onClick={() => go(s)} className={`flex shrink-0 items-center gap-2 rounded-full px-3 py-1.5 text-sm transition ${on ? 'bg-forest text-white' : 'bg-white text-ink-2 hover:text-ink'}`}>
              <span className={`grid h-5 w-5 place-items-center rounded-full text-[11px] ${on ? 'bg-white/20' : ok ? 'bg-good text-white' : 'border border-line'}`}>{ok ? <Check size={12} /> : i + 1}</span>
              <I size={14} className="hidden sm:block" />{STAGES[s].short}
            </button>
          )
        })}
      </nav>
      <section key={j.stage} className="fade-up">
        <div className="mb-4">
          <h2 className="font-serif text-3xl">{STAGES[j.stage].name}</h2>
          <p className="mt-1 text-sm text-ink-3">{STAGES[j.stage].points.join(' · ')}</p>
        </div>
        {body[j.stage]}
        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
          <button className="btn-ghost" disabled={stages.indexOf(j.stage) === 0} onClick={() => go(stages[stages.indexOf(j.stage) - 1])}><ArrowLeft size={16} />Back</button>
          <div className="flex items-center gap-3">
            {blocker && <span className="text-sm text-ink-3">{blocker}</span>}
            <button className="btn-primary" disabled={!!blocker} onClick={finishStage}>{last ? 'Finish journey' : `Done, next: ${STAGES[nextStage(j)!].short}`}<ArrowRight size={16} /></button>
          </div>
        </div>
      </section>
      <p className="mt-6 text-center text-xs text-ink-3">Prototype: rates, bank offers, land listings and contractors are sample data. Check with your bank, engineer and local body before acting. <button onClick={home} className="underline">Back to home</button></p>
    </main>
  )
}

// What must be in place before a stage counts as done
function gate(j: J): string | null {
  const { plan } = houseOf(j)
  switch (j.stage) {
    case 'choose': return j.template ? null : 'Pick a template'
    case 'land': return j.land ? null : 'Choose a plot of land'
    case 'needs': case 'design': return plan ? null : 'The house does not fit this land yet'
    case 'approvals': return j.docs.permit === 'done' ? null : 'Building permit not received yet'
    case 'contractor': return j.contractor && j.contractorDeal.agreed ? null : 'Agree a price with a contractor'
    case 'build': return progress(j.build).done === MILESTONES.length ? null : 'Construction stages left'
    case 'inspect': return HANDOVER.every(h => j.handover.includes(h.id)) ? null : 'Handover steps left'
    default: return null
  }
}

function PickTrack({ pick, home }: { pick: (t: Track) => void; home: () => void }) {
  return (
    <main className="fade-up mx-auto max-w-5xl px-4 pb-24 pt-10 md:px-8">
      <span className="label">Build your home</span>
      <h1 className="mt-2 font-serif text-4xl md:text-5xl">From money to house number, in one place.</h1>
      <p className="mt-3 max-w-2xl text-ink-2">Choose how you want to start. Every step stays on this device, so you can come back any time.</p>
      <div className="mt-8 grid gap-4 md:grid-cols-2">
        {(Object.keys(TRACKS) as Track[]).map(t => (
          <button key={t} onClick={() => pick(t)} className="card group p-6 text-left transition hover:border-forest hover:shadow-md">
            <span className="grid h-12 w-12 place-items-center rounded-xl bg-forest text-sand">{t === 'template' ? <LayoutGrid size={22} /> : <Wand2 size={22} />}</span>
            <h2 className="mt-4 font-serif text-2xl">{TRACKS[t].name}</h2>
            <p className="mt-1 text-ink-2">{TRACKS[t].blurb}</p>
            <ol className="mt-4 flex flex-wrap gap-1.5">{TRACKS[t].stages.map((s, i) => <li key={s} className="rounded-full bg-cream px-2.5 py-1 text-xs text-ink-2">{i + 1}. {STAGES[s].short}</li>)}</ol>
            <span className="mt-5 inline-flex items-center gap-1.5 text-sm font-medium text-forest">Start <ArrowRight size={15} className="transition group-hover:translate-x-1" /></span>
          </button>
        ))}
      </div>
      <p className="mt-6 text-center text-sm text-ink-3"><button onClick={home} className="underline-offset-4 hover:underline">Back to home</button></p>
    </main>
  )
}

/* ---------- Choose a template ---------- */
const ALL_FEATURES: Feature[] = ['car porch', 'pooja room', 'work area', 'balcony', 'upstairs bedrooms', 'small plot', 'garden space']
function Choose({ j, up }: Props) {
  const [maxCost, setMaxCost] = useState(0), [maxPlot, setMaxPlot] = useState(0), [bhk, setBhk] = useState<Bhk | 0>(0), [features, setFeatures] = useState<Feature[]>([])
  const list = findTemplates({ maxCost, maxPlotSqft: maxPlot, bhk: bhk || undefined, features })
  return (
    <div className="grid gap-5 lg:grid-cols-[300px_minmax(0,1fr)]">
      <aside className="card h-fit space-y-5 p-5 text-sm">
        <Field label="Amount up to"><Chips value={maxCost} set={setMaxCost} opts={[[0, 'Any'], [3000000, '30 L'], [4000000, '40 L'], [6000000, '60 L']]} /></Field>
        <Field label="Plot size up to"><Chips value={maxPlot} set={setMaxPlot} opts={[[0, 'Any'], [1200, '3 cents'], [2200, '5 cents'], [3500, '8 cents']]} /></Field>
        <Field label="Bedrooms"><Chips value={bhk} set={setBhk} opts={[[0, 'Any'], [2, '2'], [3, '3'], [4, '4']]} /></Field>
        <Field label="Must have">
          <div className="flex flex-wrap gap-1.5">{ALL_FEATURES.map(f => <button key={f} aria-pressed={features.includes(f)} onClick={() => setFeatures(x => x.includes(f) ? x.filter(y => y !== f) : [...x, f])} className={`chip ${features.includes(f) ? 'border-forest bg-forest text-white' : 'border-line bg-white'}`}>{f}</button>)}</div>
        </Field>
      </aside>
      <div>
        {!list.length && <div className="card p-8 text-center text-ink-2">No template matches. Remove a filter or raise the amount.</div>}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {list.map(t => (
            <button key={t.id} onClick={() => up({ template: t.id, finish: t.finish, needs: { ...j.needs, bhk: t.plan.bhk, floors: t.plan.floors } })} className={`card overflow-hidden text-left transition hover:shadow-md ${j.template === t.id ? 'border-forest ring-2 ring-forest/30' : ''}`}>
              <PlanFloors plan={t.plan} compact className={`h-44 bg-paper p-3 ${t.plan.floors === 2 ? 'grid-cols-2' : ''}`} />
              <div className="p-4">
                <div className="flex items-center justify-between gap-2"><h3 className="font-serif text-xl">{t.name}</h3>{j.template === t.id && <Check size={18} className="text-good" />}</div>
                <p className="text-sm text-ink-2">{t.plan.name} · {t.plan.builtUpSqft.toLocaleString('en-IN')} sq.ft · {FINISH_NAME[t.finish]}</p>
                <p className="text-xs text-ink-3">Needs a plot of {t.plot.widthFt} × {t.plot.depthFt} ft or more</p>
                <p className="mt-2 text-lg font-semibold">{lakh(t.cost)}</p>
                <div className="mt-2 flex flex-wrap gap-1">{t.features.map(f => <span key={f} className="rounded-full bg-cream px-2 py-0.5 text-[11px] text-ink-2">{f}</span>)}</div>
              </div>
            </button>
          ))}
        </div>
        <Requirements j={j} up={up} />
      </div>
    </div>
  )
}

/* ---------- Money & home loan ---------- */
export type Spent = { id: string; name: string; cost: number; about?: string }
// The whole home as a cart: what each part costs and its share, then the loan is worked out on that total
function Cart({ lines }: { lines: Spent[] }) {
  const total = lines.reduce((s, l) => s + l.cost, 0)
  return (
    <div className="card p-5">
      <span className="label">Your home, all in</span>
      <p className="mt-1 font-serif text-4xl">{lakh(total)}</p>
      <ul className="mt-4 divide-y divide-line text-sm">
        {lines.map(l => (
          <li key={l.id} className="flex items-center gap-3 py-2.5">
            <span className="min-w-0 flex-1"><b className="block font-medium">{l.name}</b>{l.about && <span className="block truncate text-xs text-ink-3">{l.about}</span>}</span>
            <span className="hidden w-28 sm:block"><span className="block h-1.5 overflow-hidden rounded-full bg-cream"><span className="block h-full rounded-full bg-forest" style={{ width: `${total ? Math.max(2, (l.cost / total) * 100) : 0}%` }} /></span></span>
            <span className="w-10 text-right text-xs text-ink-3">{total ? Math.round((l.cost / total) * 100) : 0}%</span>
            <b className="w-24 text-right">{inr(l.cost)}</b>
          </li>
        ))}
        <li className="flex items-center justify-between pt-3 font-semibold"><span>Total</span><span>{inr(total)}</span></li>
      </ul>
    </div>
  )
}
// the cart's lines: the plot, the building itself, then what was chosen inside
function cartLines(j: J, spent: Spent[]): Spent[] {
  const est = costOfJourney(j)
  return [...spent.filter(s => s.id === 'plot'), { id: 'build', name: 'Construction', cost: est?.total ?? 0, about: 'Structure, walls, roof, wiring, plumbing · compound wall, permit fees and a 5% buffer' }, ...spent.filter(s => s.id !== 'plot')].filter(l => l.cost > 0)
}
// The same cart as a card in the chat, like the plot, plan and paint cards before it
function Finance({ j, up, spent, cartInChat, compact }: Props & { spent?: Spent[]; cartInChat?: boolean; compact?: boolean }) {
  const f = j.finance, set = (p: Partial<J['finance']>) => up({ finance: { ...f, ...p } })
  const cost = costOfJourney(j)?.total ?? 0
  const land = j.land ? landPrice(j.land) : 0
  // with the chosen plot, paint, tiles, fittings and furniture known, the loan covers all of it, not just the building
  const lines: Spent[] | null = spent ? cartLines(j, spent) : null
  const need = lines ? lines.reduce((s, l) => s + l.cost, 0) : cost + (j.land?.source === 'listing' ? land : 0)
  const plans = loanPlan(f, need)
  const best = plans[0]
  // in the chat it is just the budget plan: the home's value, what you put in, what the bank lends, and the EMI
  if (compact && lines) {
    const loan = Math.max(0, need - f.savings), bank = [...BANKS].sort((a, b) => a.rate - b.rate)[0], e = emi(loan, bank.rate, f.years)
    const own = need ? Math.round((Math.min(f.savings, need) / need) * 100) : 0
    return (
      <div className="space-y-4">
        <Cart lines={lines} />
        <div className="card p-5 text-sm">
          <span className="label">Money &amp; EMI</span>
          <div className="mt-3 flex h-3 overflow-hidden rounded-full bg-cream"><span className="bg-brass" style={{ width: `${own}%` }} /><span className="flex-1 bg-forest" /></div>
          <div className="mt-3 grid grid-cols-2 gap-4">
            <div><span className="flex items-center gap-1.5 text-xs text-ink-3"><span className="size-2 rounded-full bg-brass" />Your savings · {own}%</span><Money label="" v={f.savings} set={v => set({ savings: v })} /></div>
            <div><span className="flex items-center gap-1.5 text-xs text-ink-3"><span className="size-2 rounded-full bg-forest" />Loan · {100 - own}%</span><p className="mt-1 font-serif text-2xl">{lakh(loan)}</p><span className="text-xs text-ink-3">{bank.name} at {bank.rate}%</span></div>
          </div>
          <Field label="Pay it back over"><Chips value={f.years} set={v => set({ years: v })} opts={[[10, '10 yrs'], [15, '15 yrs'], [20, '20 yrs'], [25, '25 yrs'], [30, '30 yrs']]} /></Field>
          <div className="mt-3 flex items-baseline justify-between rounded-xl bg-cream p-3"><span className="text-ink-2">Monthly EMI</span><b className="font-serif text-2xl">{inr(e)}</b></div>
          {loan > need * MAX_LTV && <p className="mt-2 text-xs text-bad">Banks lend up to about {Math.round(MAX_LTV * 100)}% of the cost: put in {lakh(need * (1 - MAX_LTV) - f.savings)} more of your own.</p>}
        </div>
      </div>
    )
  }
  return (
    <div className="space-y-5">
    {lines && !cartInChat && <Cart lines={lines} />}
    <div className={compact ? 'grid gap-4' : 'grid gap-5 lg:grid-cols-[360px_minmax(0,1fr)]'}>
      <div className="card space-y-4 p-5 text-sm">
        <Money label="Savings you can put in" v={f.savings} set={v => set({ savings: v })} />
        <Money label="Monthly take-home pay (household)" v={f.income} set={v => set({ income: v })} />
        <Money label="EMIs you already pay each month" v={f.expenses} set={v => set({ expenses: v })} />
        <Field label="Loan term"><Chips value={f.years} set={v => set({ years: v })} opts={[[10, '10 yrs'], [15, '15 yrs'], [20, '20 yrs'], [25, '25 yrs'], [30, '30 yrs']]} /></Field>
        {lines ? <div className="rounded-xl bg-cream p-3 text-ink-2">Your home, all in: <b className="text-ink">{lakh(need)}</b><br /><span className="text-xs">Plot, construction, paint, tiles, fittings and furniture. The loan below is worked out on this.</span></div>
        : <div className="rounded-xl bg-cream p-3 text-ink-2">House to build: <b className="text-ink">{lakh(cost)}</b>{j.land?.source === 'listing' && <> + land <b className="text-ink">{lakh(land)}</b></>}<br /><span className="text-xs">Set by your requirements and finish. Change them in Requirements.</span></div>}
      </div>
      <div className="space-y-4">
        <div className={`card p-5 ${best.ok ? 'border-good/40' : 'border-bad/40'}`}>
          <span className="label">Your budget</span>
          <p className="mt-1 font-serif text-4xl">{lakh(best.budget)}</p>
          <p className="text-sm text-ink-2">{lakh(f.savings)} savings + {lakh(best.loan)} loan at {best.rate}% · EMI {inr(best.emi)}/month</p>
          <p className={`mt-2 text-sm font-medium ${best.ok ? 'text-good' : 'text-bad'}`}>{best.note}</p>
        </div>
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-line text-left text-ink-3"><th className="p-3 font-medium">Lender (sample)</th><th className="p-3 font-medium">Rate</th><th className="p-3 font-medium">Loan</th><th className="p-3 font-medium">EMI</th><th className="p-3 font-medium">Total interest</th><th className="p-3 font-medium">Fee</th></tr></thead>
            <tbody>{plans.map(p => <tr key={p.bank} className="border-b border-line last:border-0"><td className="p-3">{p.bank}</td><td className="p-3">{p.rate}%</td><td className="p-3">{lakh(p.loan)}</td><td className="p-3">{inr(p.emi)}</td><td className="p-3">{lakh(p.interest)}</td><td className="p-3">{inr(p.fee)}</td></tr>)}</tbody>
          </table>
        </div>
        <ul className="grid gap-2 text-sm text-ink-2 sm:grid-cols-3">
          <li className="card p-3"><b className="text-ink">Keep 6 months</b> of expenses aside before you put savings in.</li>
          <li className="card p-3"><b className="text-ink">Banks pay in stages</b>, so interest starts small (pre-EMI) while you build.</li>
          <li className="card p-3"><b className="text-ink">Tax benefit</b> on home-loan interest and principal may apply. Ask your bank.</li>
        </ul>
      </div>
    </div>
    </div>
  )
}

/* ---------- Land ---------- */
function LandStage({ j, up, notify }: Props) {
  const [tab, setTab] = useState<'mine' | 'deals'>(j.myLand.length ? 'mine' : 'deals')
  const [form, setForm] = useState({ place: '', widthFt: 40, depthFt: 60, pricePerCent: 0 })
  const [checks, setChecks] = useState<string[]>([])
  const cost = costOfJourney(j)?.total ?? 0
  const budget = loanPlan(j.finance, cost)[0].budget
  const left = Math.max(0, budget - cost)
  const [listings, setListings] = useState(() => cachedCatalog('plots'))
  useEffect(() => { loadCatalog('plots').then(setListings) }, [])
  const deals = bestDeals(listings, j.needs.bhk, 0)
  const addMine = () => {
    if (!form.place.trim() || form.widthFt <= 0 || form.depthFt <= 0) return notify('Enter the place, width and depth', 'bad')
    const l: Land = { id: `m${Date.now()}`, place: form.place.trim(), widthFt: form.widthFt, depthFt: form.depthFt, cents: +(form.widthFt * form.depthFt / 435.6).toFixed(1), pricePerCent: form.pricePerCent, road: '', source: 'mine' }
    up({ myLand: [...j.myLand, l], land: l }); notify('Land saved and selected', 'good')
  }
  const tmpl = templateOf(j)
  const fitsTemplate = (l: Land) => !tmpl || (l.widthFt >= tmpl.plot.widthFt && l.depthFt >= tmpl.plot.depthFt)
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div>
        <div className="mb-4 flex gap-1.5">
          <button onClick={() => setTab('mine')} className={`chip ${tab === 'mine' ? 'border-forest bg-forest text-white' : 'border-line bg-white'}`}>Land I own ({j.myLand.length})</button>
          <button onClick={() => setTab('deals')} className={`chip ${tab === 'deals' ? 'border-forest bg-forest text-white' : 'border-line bg-white'}`}>Find land on sale</button>
        </div>
        {tab === 'mine' ? <>
          <div className="card grid gap-3 p-5 text-sm sm:grid-cols-4">
            <label className="sm:col-span-4"><span className="text-ink-2">Place / survey number</span><input value={form.place} onChange={e => setForm({ ...form, place: e.target.value.slice(0, 80) })} className="mt-1 w-full rounded-xl border border-line px-3 py-2 outline-none focus:border-forest" placeholder="e.g. Aluva, Sy. No. 123/4" /></label>
            <Num label="Width (ft)" v={form.widthFt} set={v => setForm({ ...form, widthFt: v })} />
            <Num label="Depth (ft)" v={form.depthFt} set={v => setForm({ ...form, depthFt: v })} />
            <Num label="Value per cent (₹, optional)" v={form.pricePerCent} set={v => setForm({ ...form, pricePerCent: v })} />
            <button className="btn-primary self-end" onClick={addMine}><Plus size={15} />Add</button>
          </div>
          <LandList list={j.myLand} j={j} up={up} fits={fitsTemplate} />
        </> : <>
          {j.track === 'scratch' && <p className="mb-3 text-sm text-ink-2">After building, <b>{lakh(left)}</b> of your budget is left for land. Plots your house fits on come first.</p>}
          <LandList list={deals} j={j} up={up} fits={l => fitsTemplate(l) && (deals.find(d => d.id === l.id)?.fits ?? true)} over={j.track === 'scratch' ? left : -1} />
          <p className="mt-3 text-xs text-ink-3">Plots listed by the showroom. Visit and check the papers before you pay anything.</p>
        </>}
      </div>
      <aside className="card h-fit p-5 text-sm">
        <h3 className="font-medium">Check before you buy or build</h3>
        <ul className="mt-3 space-y-2">{LAND_CHECKS.map(c => <li key={c}><label className="flex items-start gap-2"><input type="checkbox" checked={checks.includes(c)} onChange={() => setChecks(x => x.includes(c) ? x.filter(y => y !== c) : [...x, c])} className="mt-0.5 accent-forest" />{c}</label></li>)}</ul>
        <p className="mt-3 text-xs text-ink-3">{checks.length}/{LAND_CHECKS.length} checked</p>
      </aside>
    </div>
  )
}
function LandList({ list, j, up, fits, over = -1 }: { list: Land[]; j: J; up: Up; fits: (l: Land) => boolean; over?: number }) {
  return (
    <div className="mt-4 grid gap-3 sm:grid-cols-2">
      {list.map(l => {
        const ok = fits(l), on = j.land?.id === l.id
        return (
          <button key={l.id} onClick={() => up({ land: l })} className={`card overflow-hidden text-left transition hover:shadow-md ${on ? 'border-forest ring-2 ring-forest/30' : ''}`}>
            {l.source === 'listing' && <PlotPhotos photos={l.photos} alt={l.place} className="h-36" />}
            <div className="p-4">
            <div className="flex items-center justify-between gap-2"><span className="flex items-center gap-1.5 font-medium"><MapPin size={15} className="text-brass" />{l.place}</span>{on && <Check size={18} className="text-good" />}</div>
            <p className="mt-1 text-sm text-ink-2">{l.cents} cents · {l.widthFt} × {l.depthFt} ft{l.road && ` · ${l.road}`}</p>
            {l.pricePerCent > 0 && <p className="mt-1 font-semibold">{lakh(landPrice(l))} <span className="text-xs font-normal text-ink-3">({lakh(l.pricePerCent)}/cent)</span></p>}
            <p className={`mt-1 text-xs ${ok ? 'text-good' : 'text-bad'}`}>{ok ? 'Your house fits' : 'Too small for your house'}{l.note && ` · ${l.note}`}</p>
            {l.source === 'listing' && <span className="mt-1 flex items-center justify-between">{l.rating !== undefined ? <span className="text-xs text-ink-2">★ {l.rating} · {l.bids?.length ?? 0} bids</span> : <span />}<DetailLink href={`#/plot/${l.id}`} /></span>}
            {over >= 0 && landPrice(l) > over && <p className="text-xs text-bad">Over budget by {lakh(landPrice(l) - over)}: needs a bigger loan or more savings</p>}
            </div>
          </button>
        )
      })}
    </div>
  )
}

/* ---------- Requirements ---------- */
function Requirements({ j, up }: { j: J; up: Up }) {
  const n = j.needs, set = (p: Partial<J['needs']>) => up({ needs: { ...n, ...p } })
  const toggle = (k: 'facilities' | 'lifestyle', v: string) => set({ [k]: n[k].includes(v) ? n[k].filter(x => x !== v) : [...n[k], v] })
  return (
    <div className="card mt-5 space-y-4 p-5 text-sm">
      <h3 className="font-medium">Your needs</h3>
      {j.track === 'scratch' && <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Bedrooms"><Chips value={n.bhk} set={v => set({ bhk: v as Bhk })} opts={[[2, '2'], [3, '3'], [4, '4']]} /></Field>
        <Field label="Floors"><Chips value={n.floors} set={v => set({ floors: v as Floors })} opts={[[1, 'Single'], [2, 'G+1']]} /></Field>
        <Field label="Finish"><Chips value={j.finish} set={v => up({ finish: v as Finish })} opts={(Object.keys(RATE) as Finish[]).map(f => [f, `${FINISH_NAME[f]} · ${inr(RATE[f])}/sq.ft`])} /></Field>
      </div>}
      <Field label="Facilities"><div className="flex flex-wrap gap-1.5">{FACILITIES.map(f => <button key={f} aria-pressed={n.facilities.includes(f)} onClick={() => toggle('facilities', f)} className={`chip ${n.facilities.includes(f) ? 'border-forest bg-forest text-white' : 'border-line bg-white'}`}>{f}</button>)}</div></Field>
      <Field label="Lifestyle"><div className="flex flex-wrap gap-1.5">{LIFESTYLE.map(f => <button key={f} aria-pressed={n.lifestyle.includes(f)} onClick={() => toggle('lifestyle', f)} className={`chip ${n.lifestyle.includes(f) ? 'border-forest bg-forest text-white' : 'border-line bg-white'}`}>{f}</button>)}</div></Field>
      {n.lifestyle.includes('Elders at home (ground-floor bedroom)') && n.floors === 2 && <p className="text-xs text-bad">Two-floor plans put bedrooms upstairs. Choose single floor for a ground-floor bedroom.</p>}
    </div>
  )
}
function Needs({ j, up }: Props) {
  const { plan, reason } = houseOf(j)
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_420px]">
      <Requirements j={j} up={up} />
      <div className="card mt-5 overflow-hidden">
        <div className="border-b border-line px-4 py-3 text-sm">{plan ? <><b>{plan.name}</b> · {plan.builtUpSqft.toLocaleString('en-IN')} sq.ft on {j.land ? j.land.place : 'a 40 × 60 ft plot'}</> : <span className="text-bad">{reason}</span>}</div>
        {plan && <PlanFloors plan={plan} compact className={`p-3 ${plan.floors === 2 ? 'grid-cols-2' : ''}`} />}
      </div>
    </div>
  )
}

/* ---------- Architect & design ---------- */
function Design({ j, up, openPlanner }: Props & { openPlanner: () => void }) {
  const { plan, plot, reason } = houseOf(j)
  const [view, setView] = useState<'plan' | 'elevation'>('plan')
  const [revs, setRevs] = useState<string[]>([])
  const [rev, setRev] = useState('')
  if (!plan) return <div className="card p-8 text-center text-bad">{reason}</div>
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="card overflow-hidden">
        <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
          <div className="flex gap-1.5">{(['plan', 'elevation'] as const).map(v => <button key={v} disabled={v === 'elevation' && !WEBGL} onClick={() => setView(v)} className={`chip ${view === v ? 'border-forest bg-forest text-white' : 'border-line bg-white'}`}>{v === 'plan' ? 'Floor plan' : 'Elevation (3D)'}</button>)}</div>
          <span className="text-sm text-ink-2">{plan.name} · {plan.builtUpSqft.toLocaleString('en-IN')} sq.ft</span>
        </div>
        {view === 'plan' ? <PlanFloors plan={plan} className={`p-4 ${plan.floors === 2 ? 'sm:grid-cols-2' : ''}`} /> : (
          <div className="h-[460px]"><RenderBoundary><Suspense fallback={<div className="skeleton h-full" />}><HouseExterior3D plan={plan} plot={plot} design={{}} /></Suspense></RenderBoundary></div>
        )}
      </div>
      <aside className="space-y-4">
        <div className="card p-5 text-sm">
          <h3 className="font-medium">Revisions</h3>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <button className="chip border-line bg-white" disabled={j.needs.bhk === 4} onClick={() => { up({ needs: { ...j.needs, bhk: (j.needs.bhk + 1) as Bhk } }); setRevs(r => [...r, `Added a bedroom (${j.needs.bhk + 1} BHK)`]) }}>+ Bedroom</button>
            <button className="chip border-line bg-white" disabled={j.needs.bhk === 2} onClick={() => { up({ needs: { ...j.needs, bhk: (j.needs.bhk - 1) as Bhk } }); setRevs(r => [...r, `Removed a bedroom (${j.needs.bhk - 1} BHK)`]) }}>− Bedroom</button>
            <button className="chip border-line bg-white" onClick={() => { const f = (j.needs.floors === 1 ? 2 : 1) as Floors; up({ needs: { ...j.needs, floors: f } }); setRevs(r => [...r, f === 2 ? 'Changed to two floors' : 'Changed to single floor']) }}>{j.needs.floors === 1 ? 'Make it G+1' : 'Make it single floor'}</button>
          </div>
          <div className="mt-3 flex gap-2"><input value={rev} onChange={e => setRev(e.target.value.slice(0, 160))} placeholder="Note for the architect" className="min-w-0 flex-1 rounded-xl border border-line px-3 py-2 outline-none focus:border-forest" /><button className="btn-ghost px-3" disabled={!rev.trim()} onClick={() => { setRevs(r => [...r, rev.trim()]); setRev('') }}>Add</button></div>
          {revs.length > 0 && <ol className="mt-3 list-decimal space-y-1 pl-5 text-ink-2">{revs.map((r, i) => <li key={i}>{r}</li>)}</ol>}
        </div>
        <button onClick={openPlanner} className="card flex w-full items-center gap-3 p-4 text-left transition hover:border-forest">
          <span className="aria-orb h-10 w-10" aria-hidden />
          <span className="flex-1 text-sm"><b className="block">Design every room with Aria</b><span className="text-ink-2">Tiles and fittings, 3D walkthrough, quote</span></span><ArrowRight size={16} className="text-forest" />
        </button>
        <p className="text-xs text-ink-3">Concept plan. A licensed architect or engineer signs the drawings submitted for the permit.</p>
      </aside>
    </div>
  )
}

// "Details" inside a clickable card: opens the detail page without picking the card
function DetailLink({ href }: { href: string }) {
  const open = (e: React.SyntheticEvent) => { e.stopPropagation(); e.preventDefault(); location.hash = href }
  return <span role="link" tabIndex={0} onClick={open} onKeyDown={e => e.key === 'Enter' && open(e)} className="mt-1 block text-xs font-medium text-forest hover:underline">Details →</span>
}

/* ---------- Negotiation (shared by approvals and contractor) ---------- */
type Deal = J['approvalDeal']
function Negotiate({ title, deal, set, base, owner, party, work, months, place, notify }: { title: string; deal: Deal; set: (d: Deal) => void; base: number; owner: string; party: string; work: string; months: number; place: string; notify: Props['notify'] }) {
  const quote = deal.quote || base, target = deal.target || Math.round(base * 0.9)
  const offer = counter(quote, target, deal.round)
  const [doc, setDoc] = useState(false)
  const text = agreement({ owner, party, kind: 'contractor', work, amount: deal.agreed ?? offer, months, place })
  return (
    <div className="card p-5 text-sm">
      <h3 className="flex items-center gap-2 font-medium"><Gavel size={16} />{title}</h3>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Money label="Their quote" v={quote} set={v => set({ ...deal, quote: v, agreed: null })} />
        <Money label="Your target" v={target} set={v => set({ ...deal, target: v, agreed: null })} />
      </div>
      {deal.agreed ? (
        <div className="mt-4 rounded-xl bg-good/10 p-3"><b className="text-good">Agreed at {inr(deal.agreed)}</b> · you save {inr(quote - deal.agreed)}</div>
      ) : (
        <div className="mt-4 rounded-xl bg-cream p-3">
          <p>Round {deal.round + 1}: offer <b>{inr(offer)}</b> {quote > target && <span className="text-ink-3">({Math.round((1 - offer / quote) * 100)}% below their quote)</span>}</p>
          <p className="mt-1 text-xs text-ink-3">Ask them to match the best other quote, or for better materials at the same price.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button className="btn-primary px-4 py-2" onClick={() => { set({ ...deal, quote, target, agreed: offer }); notify('Price agreed', 'good') }}>They accepted</button>
            <button className="btn-ghost px-4 py-2" disabled={deal.round >= 2} onClick={() => set({ ...deal, quote, target, round: deal.round + 1 })}>They said no, raise a little</button>
            <button className="btn-ghost px-4 py-2" onClick={() => { set({ ...deal, quote, target, agreed: quote }); notify('Agreed at their quote') }}>Accept their quote</button>
          </div>
        </div>
      )}
      <button className="btn-ghost mt-3 px-4 py-2" onClick={() => setDoc(d => !d)}><FileText size={15} />{doc ? 'Hide' : 'Draft'} agreement</button>
      {doc && <div className="mt-3"><pre className="max-h-80 overflow-auto whitespace-pre-wrap rounded-xl border border-line bg-paper p-4 font-mono text-xs leading-relaxed">{text}</pre>
        <button className="btn-ghost mt-2 px-4 py-2" onClick={() => navigator.clipboard?.writeText(text).then(() => notify('Agreement copied', 'good'), () => notify('Could not copy', 'bad'))}>Copy text</button></div>}
    </div>
  )
}

/* ---------- Estimate & approvals ---------- */
function Approvals({ j, up, notify, compact }: Props & { compact?: boolean }) {
  const est = costOfJourney(j)
  const { plan } = houseOf(j)
  if (!est || !plan) return <div className="card p-8 text-center text-bad">Choose a house that fits your land first.</div>
  const setDoc = (id: string, s: 'todo' | 'done') => up({ docs: { ...j.docs, [id]: s } })
  // in the chat this step is only the estimate: the permit papers and fee bargaining are left out for now
  const costCard = (
        <div className="card p-5 text-sm">
          <div className="flex items-baseline justify-between"><h3 className="font-medium">Construction cost</h3><span className="font-serif text-3xl">{lakh(est.total)}</span></div>
          <p className="text-xs text-ink-3">{plan.builtUpSqft.toLocaleString('en-IN')} sq.ft × {inr(est.build / plan.builtUpSqft)}/sq.ft ({FINISH_NAME[templateOf(j)?.finish ?? j.finish]})</p>
          <ul className="mt-3 divide-y divide-line">
            {est.parts.map(p => <li key={p.name} className="flex justify-between py-1.5"><span className="text-ink-2">{p.name}</span><span>{inr(p.cost)}</span></li>)}
            <li className="flex justify-between py-1.5"><span className="text-ink-2">Compound wall</span><span>{inr(est.compound)}</span></li>
            <li className="flex justify-between py-1.5"><span className="text-ink-2">Permit & fees</span><span>{inr(est.fees)}</span></li>
            <li className="flex justify-between py-1.5"><span className="text-ink-2">Buffer for surprises (5%)</span><span>{inr(est.contingency)}</span></li>
          </ul>
        </div>
  )
  if (compact) return costCard
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <div className="space-y-5">
        {costCard}
        <Negotiate title="Negotiate the architect / permit fee" deal={j.approvalDeal} set={d => up({ approvalDeal: d })} base={Math.round(plan.builtUpSqft * 40)} owner={j.owner} party="Architect / licensed engineer" work={`Drawings, structural design and building permit for a ${plan.name} house of ${plan.builtUpSqft} sq.ft`} months={2} place={j.land?.place ?? ''} notify={notify} />
      </div>
      <div className="card h-fit p-5 text-sm">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-medium">Government documents</h3>
          <button className="btn-primary px-4 py-2" onClick={() => { const n = autoClear(j.docs); const c = Object.keys(n).filter(k => n[k] !== j.docs[k]).length; up({ docs: n }); notify(c ? `Filled ${c} document${c > 1 ? 's' : ''} for you` : 'Nothing more can be filled yet: add the papers marked "You do"', c ? 'good' : undefined) }}><Sparkles size={15} />Auto-clear</button>
        </div>
        <p className="mt-1 text-xs text-ink-3">Auto-clear fills every form it can from your plan and land. Papers only an office can give are marked for you.</p>
        <ol className="mt-4 space-y-2">
          {DOCS.map(d => {
            const s = docStatus(j.docs, d)
            return (
              <li key={d.id} className={`flex items-center gap-3 rounded-xl border p-3 ${s === 'done' ? 'border-good/30 bg-good/5' : s === 'ready' ? 'border-brass/40 bg-sand/40' : 'border-line'}`}>
                <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full ${s === 'done' ? 'bg-good text-white' : s === 'blocked' ? 'bg-cream text-ink-3' : 'border border-line'}`}>{s === 'done' ? <Check size={14} /> : s === 'blocked' ? <Lock size={12} /> : d.auto ? <Sparkles size={12} /> : <FileText size={12} />}</span>
                <span className="min-w-0 flex-1"><b className="block font-medium">{d.name}</b><span className="text-xs text-ink-3">{d.from}{s === 'ready' && ' · ready to submit'}{s === 'blocked' && ` · needs ${d.needs.map(n => DOCS.find(x => x.id === n)!.name.split(' (')[0]).join(', ')}`}</span></span>
                {s !== 'blocked' && (s === 'done' ? <button className="text-xs text-ink-3 underline" onClick={() => setDoc(d.id, 'todo')}>Undo</button> : <button className="btn-ghost px-3 py-1.5 text-xs" onClick={() => setDoc(d.id, 'done')}>{s === 'ready' ? 'Submitted & received' : 'I have it'}</button>)}
              </li>
            )
          })}
        </ol>
      </div>
    </div>
  )
}

/* ---------- Contractor ---------- */
function ContractorStage({ j, up, notify, compact }: Props & { compact?: boolean }) {
  const { plan } = houseOf(j)
  const sqft = plan?.builtUpSqft ?? 1000
  const [form, setForm] = useState({ name: '', place: '', rate: 2200, months: 10 })
  const [nearby, setNearby] = useState(() => cachedCatalog('contractors'))
  useEffect(() => { loadCatalog('contractors').then(setNearby) }, [])
  const list = rankContractors([...j.myContractors, ...nearby], sqft)
  // sample contractors answer by themselves (unless the contractor portal answers): check every second
  const jq = useRef(j); jq.current = j
  useEffect(() => { const t = setInterval(() => { const n = tickQuotes(jq.current, list); if (n !== jq.current) up({ quotes: n.quotes, contractor: n.contractor, contractorDeal: n.contractorDeal }) }, 1000); return () => clearInterval(t) }) // eslint-disable-line react-hooks/exhaustive-deps
  const [show, setShow] = useState<'all' | 'individual' | 'team'>('all')
  const [open, setOpen] = useState<string | null>(null)
  const [chat, setChat] = useState<string | null>(null)
  const chatWith = list.find(c => c.id === chat)
  // their (sample) reply arrives a moment later
  const jr = useRef(j); jr.current = j
  const setJ2 = (c: Contractor, t: string) => { const m = jr.current.messages ?? {}; up({ messages: { ...m, [c.id]: [...(m[c.id] ?? []), { from: 'them', text: contractorReply(c, t, sqft), at: Date.now() }] } }) }
  const add = () => {
    if (!form.name.trim()) return notify('Enter the contractor name', 'bad')
    const c: Contractor = { id: `mc${Date.now()}`, name: form.name.trim().slice(0, 60), place: form.place.trim().slice(0, 60), rating: 4.5, jobs: 0, rate: form.rate, months: form.months, source: 'mine', licensed: true }
    up({ myContractors: [...j.myContractors, c] }); setForm({ ...form, name: '', place: '' })
  }
  // in the chat: a short list that fits this plan and estimate; picking one agrees their quote and moves on
  if (compact) {
    const est = costOfJourney(j)?.total ?? 0
    const top = list.slice(0, 4), low = Math.min(...top.map(c => c.quote)), fast = Math.min(...top.map(c => c.months))
    const pick = (c: typeof top[number]) => up({ contractor: c.id, contractorDeal: { quote: c.quote, target: c.quote, round: 0, agreed: c.quote } })
    return (
      <div className="card divide-y divide-line text-sm">
        <div className="p-4">
          <div className="flex items-baseline justify-between"><span className="label">Contractors to build it</span><span className="text-xs text-ink-3">{sqft.toLocaleString('en-IN')} sq.ft</span></div>
          <p className="mt-1.5 text-xs text-ink-2">Their price is only for <b>building the house</b> (materials + labour), the same part as the estimate{est ? <> of <b>{lakh(est)}</b></> : null}. Plot, paint, tiles, fittings and furniture are separate.</p>
        </div>
        {top.map(c => {
          const on = j.contractor === c.id
          return (
            <div key={c.id} className={`flex items-center gap-3 p-4 ${on ? 'bg-cream' : ''}`}>
              <div className="min-w-0 flex-1">
                <p className="font-medium">{c.name} <span className="text-xs font-normal text-ink-3">· {c.place}</span></p>
                <p className="text-xs text-ink-3">★ {c.rating.toFixed(1)} · {c.jobs} homes built{c.since ? ` · since ${c.since}` : ''}{c.licensed ? ' · licensed' : ''}</p>
                <div className="mt-1 flex flex-wrap gap-1.5 text-xs">
                  {c.quote === low && <span className="rounded-full bg-forest/10 px-2 py-0.5 text-forest">Lowest quote</span>}
                  {c.months === fast && <span className="rounded-full bg-brass/15 px-2 py-0.5 text-ink-2">Fastest</span>}
                </div>
              </div>
              <div className="text-right"><p className="font-serif text-lg">{lakh(c.quote)}</p><p className="text-xs text-ink-3">{est ? (c.quote <= est ? `${lakh(est - c.quote)} under estimate` : `${lakh(c.quote - est)} over estimate`) : ''}</p><p className="text-xs text-ink-3">done in {c.months} months</p></div>
              <button onClick={() => pick(c)} aria-pressed={on} className={`chip ${on ? 'border-forest bg-forest text-white' : 'border-line bg-white'}`}>{on ? 'Chosen' : 'Choose'}</button>
            </div>
          )
        })}
      </div>
    )
  }
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_420px]">
      <div>
        <div className="card mb-4 grid gap-3 p-4 text-sm sm:grid-cols-5">
          <label className="sm:col-span-2"><span className="text-ink-2">Your contractor</span><input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} className="mt-1 w-full rounded-xl border border-line px-3 py-2 outline-none focus:border-forest" placeholder="Name" /></label>
          <Num label="Rate ₹/sq.ft" v={form.rate} set={v => setForm({ ...form, rate: v })} />
          <Num label="Months" v={form.months} set={v => setForm({ ...form, months: v })} />
          <button className="btn-primary self-end" onClick={add}><Plus size={15} />Add</button>
        </div>
        <div className="mb-3 flex flex-wrap items-center gap-1.5 text-sm" role="radiogroup" aria-label="Show">
          {([['all', 'All'], ['individual', 'Individuals'], ['team', 'Teams & companies']] as const).map(([k, l]) => <button key={k} role="radio" aria-checked={show === k} onClick={() => setShow(k)} className={`chip ${show === k ? 'border-forest bg-forest text-white' : ''}`}>{l}</button>)}
        </div>
        <div className="space-y-3">
          {list.filter(c => show === 'all' || (show === 'team') === isTeam(c)).map((c, i) => {
            const on = j.contractor === c.id, more = open === c.id, unread = (j.messages?.[c.id]?.length ?? 0)
            return (
              <div key={c.id} className={`card overflow-hidden transition ${on ? 'border-forest ring-2 ring-forest' : ''}`}>
                <div className="flex flex-wrap items-center gap-4 p-4">
                  {c.photos?.length ? <img src={photoUrl(c.photos[0], 200)} alt="" referrerPolicy="no-referrer" className="h-14 w-20 rounded-xl object-cover" /> : <span className="grid h-10 w-10 place-items-center rounded-xl bg-cream text-forest"><HardHat size={18} /></span>}
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2 font-medium">{c.name}
                      <span className={`rounded-full px-2 py-0.5 text-[11px] ${isTeam(c) ? 'bg-forest/10 text-forest' : 'bg-brass/15 text-ink'}`}>{isTeam(c) ? `Team of ${c.team ?? '10+'}` : 'Individual'}</span>
                      {i === 0 && show === 'all' && <span className="rounded-full bg-good/10 px-2 py-0.5 text-[11px] text-good">Best value</span>}
                      {!c.licensed && <span className="rounded-full bg-bad/10 px-2 py-0.5 text-[11px] text-bad">Not licensed</span>}</span>
                    <span className="flex flex-wrap items-center gap-x-2 text-sm text-ink-2"><Stars v={c.rating} /><b className="text-ink">{c.rating}</b><span className="text-ink-3">({c.reviews?.length ?? 0} reviews)</span>{c.place && <span>· {c.place}</span>}{c.jobs ? <span>· {c.jobs} homes</span> : null}<span>· {inr(c.rate)}/sq.ft · {c.months} months</span></span>
                  </span>
                  <span className="text-right"><b className="block">{lakh(c.quote)}</b><span className="text-xs text-ink-3">for {sqft.toLocaleString('en-IN')} sq.ft</span></span>
                </div>
                <div className="flex flex-wrap gap-2 border-t border-line px-4 py-2.5">
                  {(() => { const q = j.quotes?.[c.id]; return q ? <span className={`rounded-full px-2.5 py-1 text-xs ${q.status === 'agreed' ? 'bg-good text-white' : q.status === 'declined' ? 'bg-cream text-ink-3' : 'bg-sand text-ink'}`}>{QLABEL[q.status]}{q.amount ? ` · ${lakh(q.amount)}` : ''}</span> : <button className="btn-ghost px-3 py-1.5 text-xs" disabled={!!j.contractorDeal.agreed} onClick={() => up({ quotes: askQuotes(j, [c.id]).quotes })}>Ask for quote</button> })()}
                  <button className="btn-ghost px-3 py-1.5 text-xs" onClick={() => setChat(c.id)}><MessageCircle size={13} />Message{unread ? ` (${unread})` : ''}</button>
                  <button className="btn-ghost px-3 py-1.5 text-xs" onClick={() => setOpen(more ? null : c.id)}>{more ? 'Hide details' : 'Details & reviews'}</button>
                </div>
                {more && <div className="border-t border-line bg-paper p-4 text-sm">
                  {c.about && <p className="text-ink-2">{c.about}</p>}
                  <p className="mt-2 text-xs text-ink-3">{[c.since && `Working since ${c.since}`, c.licensed ? 'Licensed' : 'Not licensed', isTeam(c) ? `Crew of ${c.team ?? '10+'}` : 'Works alone, hires local labour per stage'].filter(Boolean).join(' · ')}</p>
                  {!!c.skills?.length && <div className="mt-2 flex flex-wrap gap-1.5">{c.skills.map(k => <span key={k} className="rounded-full bg-cream px-2 py-0.5 text-xs">{k}</span>)}</div>}
                  {!!c.photos?.length && <div className="mt-3 flex gap-2 overflow-x-auto">{c.photos.slice(0, 4).map(ph => <img key={ph} src={photoUrl(ph, 300)} alt="" referrerPolicy="no-referrer" className="h-20 w-28 shrink-0 rounded-lg object-cover" />)}</div>}
                  <h4 className="mt-3 font-medium">Reviews</h4>
                  {c.reviews?.length ? <ul className="mt-1 space-y-2">{c.reviews.map(r => <li key={r.name + r.at} className="rounded-xl border border-line bg-white p-2.5"><span className="flex items-center gap-2 text-xs"><Stars v={r.stars} /><b>{r.name}</b></span><p className="mt-1 text-ink-2">{r.text}</p></li>)}</ul> : <p className="text-ink-3">No reviews yet.</p>}
                </div>}
              </div>
            )
          })}
        </div>
        <p className="mt-3 text-xs text-ink-3">Contractors listed by the showroom. Get at least three written quotes for the same drawings.</p>
      </div>
      {chatWith ? <Thread c={chatWith} msgs={j.messages?.[chatWith.id] ?? []} close={() => setChat(null)} send={t => { const now = Date.now(); up({ messages: { ...j.messages, [chatWith.id]: [...(j.messages?.[chatWith.id] ?? []), { from: 'you', text: t, at: now }] } }); setTimeout(() => setJ2(chatWith, t), 1100) }} />
        : <Quotes j={j} list={list} up={up} notify={notify} />}
    </div>
  )
}

const QLABEL: Record<QuoteStatus, string> = { asked: 'Quote asked', quoted: 'Quoted', offer: 'Your offer sent', counter: 'Counter-offer', agreed: 'Hired', declined: 'Closed' }
// Quotes from contractors: ask -> their price -> offer lower -> they accept or counter -> accept -> next step
function Quotes({ j, list, up, notify }: Props & { list: (Contractor & { quote: number })[] }) {
  const qs = Object.entries(j.quotes ?? {}), [offer, setOffer] = useState<Record<string, string>>({})
  const hired = list.find(c => c.id === j.contractor && j.contractorDeal.agreed)
  const apply = (r: J | string) => { if (typeof r === 'string') return notify(r, 'bad'); up({ quotes: r.quotes, contractor: r.contractor, contractorDeal: r.contractorDeal }) }
  return (
    <div className="card h-fit p-4 text-sm lg:sticky lg:top-4">
      <div className="flex items-center justify-between"><h3 className="font-medium">Quotes for your house</h3>{!hired && <button className="btn-ghost px-3 py-1.5 text-xs" onClick={() => up({ quotes: askQuotes(j, list.map(c => c.id)).quotes })}>Ask all for quotes</button>}</div>
      {hired && <div className="mt-3 rounded-xl bg-good/10 p-3"><p className="font-medium text-good">Hired: {hired.name}</p><p className="text-ink-2">Agreed price <b className="text-ink">{lakh(j.contractorDeal.agreed!)}</b>{j.contractorDeal.quote > j.contractorDeal.agreed! ? ` (you saved ${lakh(j.contractorDeal.quote - j.contractorDeal.agreed!)})` : ''}</p><p className="mt-1 text-xs text-ink-3">Press “Done, next: Construction” below, or tell Aria.</p></div>}
      {!qs.length && <p className="mt-3 text-ink-2">Ask contractors for their price for this house. They reply here, then you can offer a lower price and accept the one you like.</p>}
      <ul className="mt-3 space-y-3">{qs.map(([id, q]) => { const c = list.find(x => x.id === id); if (!c) return null; const live = q.status === 'quoted' || q.status === 'counter'; return (
        <li key={id} className={`rounded-xl border p-3 ${q.status === 'agreed' ? 'border-good' : 'border-line'} ${q.status === 'declined' ? 'opacity-50' : ''}`}>
          <div className="flex items-center justify-between gap-2"><b className="font-medium">{c.name}</b><span className="text-xs text-ink-3">{QLABEL[q.status]}</span></div>
          <ol className="mt-1.5 space-y-1">{q.log.filter(x => x.amount || x.by === 'them').map((x, i) => <li key={i} className={`flex gap-2 text-xs ${x.by === 'you' ? 'text-ink-3' : ''}`}><span className="w-16 shrink-0">{x.by === 'you' ? 'You' : 'Contractor'}</span><span>{x.amount ? <b>{lakh(x.amount)}</b> : null}{x.text ? ` ${x.text}` : ''}</span></li>)}</ol>
          {(q.status === 'asked' || q.status === 'offer') && <p className="mt-1.5 flex items-center gap-1.5 text-xs text-ink-3"><span className="size-1.5 animate-pulse rounded-full bg-brass" />Waiting for their reply…</p>}
          {live && !hired && <div className="mt-2 flex flex-wrap items-center gap-2">
            <button className="btn-primary px-3 py-1.5 text-xs" onClick={() => { apply(acceptQuote(j, id)); notify(`${c.name} hired at ${lakh(q.amount)}`, 'good') }}>Accept {lakh(q.amount)}</button>
            <span className="flex items-center gap-1 rounded-xl border border-line pl-2 text-xs">₹<input value={offer[id] ?? ''} onChange={e => setOffer({ ...offer, [id]: e.target.value.replace(/[^\d]/g, '').slice(0, 9) })} placeholder={String(Math.round(q.amount * 0.92))} inputMode="numeric" className="w-24 bg-transparent py-1.5 outline-none" aria-label={`Your offer to ${c.name}`} /><button className="px-2 py-1.5 font-medium text-forest" onClick={() => { apply(makeOffer(j, id, Number(offer[id] || Math.round(q.amount * 0.92)))); setOffer({ ...offer, [id]: '' }) }}>Offer</button></span>
          </div>}
        </li>) })}</ul>
      <p className="mt-3 text-xs text-ink-3">Contractors answer from their portal. Sample contractors reply by themselves for the demo.</p>
    </div>
  )
}

/* ---------- Construction ---------- */
// What the homeowner sees: the contractor's dated updates with site photos, newest first. When the contractor
// says a stage is finished, the homeowner checks it (quality checks + photos) and releases that payment.
// "Contractor's app" stands in for the contractor posting from site in this prototype.
const shrink = (f: File) => new Promise<string>((ok, bad) => {
  const img = new Image(), url = URL.createObjectURL(f)
  img.onload = () => { const k = Math.min(1, 760 / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); ok(c.toDataURL('image/jpeg', 0.66)) }
  img.onerror = () => { URL.revokeObjectURL(url); bad(new Error('Not an image')) }
  img.src = url
})
const day = (t: number) => new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
// Owner's check of a finished stage: 1) tick the checks, rate and write feedback, approve  2) release the payment
function Review({ m, e, who, amount, log, set, notify }: { m: (typeof MILESTONES)[number]; e: J['build'][string]; who: string; amount: number; log: J['build']; set: (x: Partial<J['build'][string]>) => void; notify: Props['notify'] }) {
  const [fb, setFb] = useState(e.feedback ?? ''), [rate, setRate] = useState(e.rating ?? 0)
  const why = canComplete(log, m.id)
  if (e.approved) return (
    <div className="card border-good/40 bg-good/5 p-4 text-sm">
      <p className="font-medium">You approved <b>{m.name}</b>{e.rating ? ` · ${'★'.repeat(e.rating)}` : ''}</p>
      {e.feedback && <p className="mt-1 text-ink-2">“{e.feedback}”</p>}
      <div className="mt-3 flex flex-wrap items-center gap-3"><button className="btn-primary px-4 py-2" onClick={() => { set({ done: true, paidAt: Date.now() }); notify(`${inr(amount)} released to ${who}`, 'good') }}>Release payment {inr(amount)}</button><span className="text-xs text-ink-3">Step 2 of 2: pay {who} for this stage</span></div>
    </div>)
  return (
    <div className="card border-brass/50 bg-sand/30 p-4 text-sm">
      <p className="font-medium">{who} says <b>{m.name}</b> is finished. Check it before you pay.</p>
      <ul className="mt-2 space-y-1.5">{m.checks.map(c => <li key={c}><label className="flex items-center gap-2"><input type="checkbox" className="accent-forest" checked={e.checked.includes(c)} onChange={() => set({ checked: e.checked.includes(c) ? e.checked.filter(x => x !== c) : [...e.checked, c] })} />{c}</label></li>)}</ul>
      <div className="mt-3 flex items-center gap-1"><span className="mr-1 text-ink-2">Your rating</span>{[1, 2, 3, 4, 5].map(n => <button key={n} onClick={() => setRate(n)} aria-label={`${n} stars`} className={`text-xl leading-none ${n <= rate ? 'text-brass' : 'text-line'}`}>★</button>)}</div>
      <textarea value={fb} onChange={x => setFb(x.target.value.slice(0, 300))} rows={2} placeholder="Feedback for the contractor (what was good, anything to fix)" className="mt-2 w-full rounded-xl border border-line bg-white px-3 py-2 outline-none focus:border-forest" />
      <div className="mt-2 flex flex-wrap gap-2">
        <button className="btn-primary px-4 py-2 disabled:cursor-not-allowed disabled:opacity-40" disabled={!!why || !rate} title={why ?? (!rate ? 'Give a rating' : '')} onClick={() => { set({ approved: true, feedback: fb.trim(), rating: rate, notes: [...e.notes, { at: Date.now(), by: 'you', text: `Approved ${m.name} (${rate}★)${fb.trim() ? `: ${fb.trim()}` : ''}` }] }); notify(`${m.name} approved. Now release the payment.`, 'good') }}>Approve stage</button>
        <button className="btn-ghost px-4 py-2" onClick={() => { set({ ready: false, notes: [...e.notes, { at: Date.now(), by: 'you', text: fb.trim() || 'Not yet: please fix the open points before I pay.' }] }); notify('Sent back to the contractor') }}>Ask them to fix</button>
      </div>
      <p className="mt-1 text-xs text-ink-3">{why ?? (!rate ? 'Give a rating to approve.' : 'Step 1 of 2: approve, then release the payment.')}</p>
    </div>)
}

function Build({ j, up, notify, compact }: Props & { compact?: boolean }) {
  const p = progress(j.build)
  const total = j.contractorDeal.agreed ?? costOfJourney(j)?.total ?? 0
  const who = rankContractors(cachedCatalog('contractors').concat(j.myContractors), 1).find(c => c.id === j.contractor)
  const entry = (id: string) => j.build[id] ?? { done: false, checked: [], notes: [] }
  const set = (id: string, e: Partial<J['build'][string]>) => up({ build: { ...j.build, [id]: { ...entry(id), ...e } } })
  const pay = (id: string) => stagePay(total, id)
  const paid = MILESTONES.filter(m => j.build[m.id]?.done).reduce((s, m) => s + pay(m.id), 0)
  const [poster, setPoster] = useState(false)
  const [big, setBig] = useState<string | null>(null)
  // every update on one timeline, newest first
  const feed = MILESTONES.flatMap(m => entry(m.id).notes.map((n, i) => ({ m, n, i }))).sort((a, b) => b.n.at - a.n.at)
  const waiting = MILESTONES.filter(m => entry(m.id).ready && !entry(m.id).done)
  // in the chat: the eight stages as a list; ticking one means it is checked and its payment released
  if (compact) {
    const next = p.next?.id
    return (
      <div className="card divide-y divide-line text-sm">
        <div className="p-4">
          <div className="flex items-baseline justify-between"><span className="label">Construction · {p.done}/{p.total} done</span><span className="text-xs text-ink-3">{who ? who.name + ' · ' : ''}{lakh(total)}</span></div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-cream"><div className="h-full bg-forest" style={{ width: `${p.pct}%` }} /></div>
          <p className="mt-2 text-xs text-ink-2">Paid so far <b>{lakh(paid)}</b> of {lakh(total)}. Tick a stage when it is checked: its payment is released.</p>
        </div>
        {MILESTONES.map((m, n) => {
          const done = !!j.build[m.id]?.done, now = m.id === next
          return (
            <div key={m.id} className={`flex items-center gap-3 px-4 py-3 ${now ? 'bg-cream' : ''}`}>
              <button aria-pressed={done} aria-label={`${m.name} done`} onClick={() => set(m.id, { done: !done, ready: true })} className={`grid size-6 shrink-0 place-items-center rounded-full border ${done ? 'border-forest bg-forest text-white' : 'border-line bg-white'}`}>{done ? '✓' : ''}</button>
              <div className="min-w-0 flex-1"><p className={done ? 'text-ink-3 line-through' : 'font-medium'}>{n + 1}. {m.name}</p><p className="text-xs text-ink-3">By week {m.week}{now ? ' · next up' : ''}</p></div>
              <span className={done ? 'text-forest' : 'text-ink-2'}>{lakh(pay(m.id))}</span>
            </div>
          )
        })}
      </div>
    )
  }
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="min-w-0 space-y-4">
        {waiting.map(m => <Review key={m.id} m={m} e={entry(m.id)} who={who?.name ?? 'Your contractor'} amount={pay(m.id)} log={j.build} set={x => set(m.id, x)} notify={notify} />)}
        <div className="flex items-center justify-between gap-2"><h3 className="font-medium">Site updates</h3><a href="#/contractor" target="_blank" rel="noopener" className="btn-ghost px-3 py-1.5 text-xs"><HardHat size={13} />Contractor portal</a></div>
        {poster && <PostUpdate j={j} entry={entry} set={set} notify={notify} close={() => setPoster(false)} />}
        {!feed.length && <div className="card p-8 text-center text-sm text-ink-2">No updates yet. {who?.name ?? 'Your contractor'} posts photos and progress here from the site, stage by stage.</div>}
        <ol className="relative space-y-4 border-l border-line pl-5">
          {feed.map(({ m, n, i }) => (
            <li key={m.id + i + n.at} className="relative">
              <span className={`absolute -left-[27px] top-1 grid size-3.5 place-items-center rounded-full ring-4 ring-paper ${n.by === 'you' ? 'bg-brass' : entry(m.id).done ? 'bg-good' : 'bg-forest'}`} />
              <div className={`card p-4 text-sm ${n.by === 'you' ? 'bg-cream/60' : ''}`}>
                <div className="flex flex-wrap items-center gap-2 text-xs text-ink-3"><b className="text-ink">{n.by === 'you' ? 'You' : who?.name ?? 'Contractor'}</b><span>· {day(n.at)}</span><span className="rounded-full bg-cream px-2 py-0.5 text-ink-2">{m.name}</span></div>
                <p className="mt-1.5 text-ink">{n.text}</p>
                {!!n.photos?.length && <div className="mt-2 grid grid-cols-3 gap-2">{n.photos.map((ph, k) => <button key={k} onClick={() => setBig(ph)} className="overflow-hidden rounded-lg"><img src={ph} alt={`${m.name} photo ${k + 1}`} className="aspect-[4/3] w-full object-cover transition hover:scale-105" /></button>)}</div>}
              </div>
            </li>
          ))}
        </ol>
      </div>
      <aside className="card h-fit p-5 text-sm lg:sticky lg:top-4">
        <span className="label">{who ? who.name : 'Construction'}</span>
        <p className="mt-1 font-serif text-4xl">{p.pct}%</p>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-cream"><div className="h-full bg-good transition-all" style={{ width: `${p.pct}%` }} /></div>
        <ol className="mt-4 space-y-1.5">{MILESTONES.map(m => { const e = entry(m.id); return <li key={m.id} className="flex items-center gap-2"><span className={`grid size-5 place-items-center rounded-full text-[10px] ${e.done ? 'bg-good text-white' : e.ready ? 'bg-brass text-white' : 'border border-line'}`}>{e.done ? <Check size={11} /> : ''}</span><span className={e.done ? 'text-ink' : 'text-ink-2'}>{m.name}</span><span className="ml-auto text-xs text-ink-3">{e.done ? 'paid' : e.ready ? 'check' : e.notes.length ? 'working' : `wk ${m.week}`}</span></li> })}</ol>
        <p className="mt-4 text-ink-2">Paid so far <b className="text-ink">{lakh(paid)}</b> of {lakh(total)}</p>
        <p className="mt-1 text-xs text-ink-3">Pay each stage only after you check it.</p>
      </aside>
      {big && <button onClick={() => setBig(null)} className="fixed inset-0 z-[70] grid place-items-center bg-black/80 p-6" aria-label="Close photo"><img src={big} alt="" className="max-h-full max-w-full rounded-xl" /></button>}
    </div>
  )
}
// Stand-in for the contractor's phone: pick the stage, write what was done, add site photos, say if it is finished
function PostUpdate({ j, entry, set, notify, close }: { j: J; entry: (id: string) => J['build'][string]; set: (id: string, e: Partial<J['build'][string]>) => void; notify: Props['notify']; close: () => void }) {
  const next = progress(j.build).next
  const [stage, setStage] = useState(next?.id ?? MILESTONES[0].id)
  const [text, setText] = useState(''), [photos, setPhotos] = useState<string[]>([]), [finished, setFinished] = useState(false), [busy, setBusy] = useState(false)
  const add = async (fs: FileList | null) => { if (!fs) return; setBusy(true); try { const out = await Promise.all([...fs].slice(0, 6 - photos.length).map(shrink)); setPhotos(x => [...x, ...out].slice(0, 6)) } catch { notify('Could not read that photo', 'bad') } setBusy(false) }
  const post = () => {
    if (!text.trim() && !photos.length) return notify('Write what was done or add a photo', 'bad')
    const e = entry(stage), m = MILESTONES.find(x => x.id === stage)!
    try { set(stage, { notes: [...e.notes, { at: Date.now(), by: 'contractor', text: text.trim() || `${m.name}: site photos`, photos }], ...(finished ? { ready: true } : {}) }) } catch { return notify('Storage full: use fewer photos', 'bad') }
    notify(finished ? `${m.name} sent for your check` : 'Update posted', 'good'); close()
  }
  return (
    <div className="card border-forest/40 p-4 text-sm">
      <p className="label">Contractor's app (prototype)</p>
      <div className="mt-2 grid gap-2 sm:grid-cols-[180px_minmax(0,1fr)]">
        <select value={stage} onChange={e => setStage(e.target.value)} className="rounded-xl border border-line bg-white px-3 py-2">{MILESTONES.map(m => <option key={m.id} value={m.id} disabled={entry(m.id).done}>{m.name}{entry(m.id).done ? ' (paid)' : ''}</option>)}</select>
        <input value={text} onChange={e => setText(e.target.value.slice(0, 300))} placeholder="e.g. Footing concrete poured, curing started" className="rounded-xl border border-line px-3 py-2 outline-none focus:border-forest" />
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {photos.map((ph, i) => <span key={i} className="relative"><img src={ph} alt="" className="size-16 rounded-lg object-cover" /><button onClick={() => setPhotos(x => x.filter((_, k) => k !== i))} className="absolute -right-1.5 -top-1.5 rounded-full bg-ink p-0.5 text-white" aria-label="Remove photo"><X size={11} /></button></span>)}
        {photos.length < 6 && <label className="grid size-16 cursor-pointer place-items-center rounded-lg border border-dashed border-line text-ink-3 hover:bg-cream">{busy ? <span className="text-xs">…</span> : <Plus size={18} />}<input type="file" accept="image/*" multiple className="hidden" onChange={e => add(e.target.files)} /></label>}
        <label className="ml-auto flex items-center gap-2"><input type="checkbox" className="accent-forest" checked={finished} onChange={e => setFinished(e.target.checked)} />This stage is finished</label>
        <button className="btn-primary px-4 py-2" onClick={post}>Post update</button>
      </div>
    </div>
  )
}

/* ---------- Inspection & house number ---------- */
function Inspect({ j, up, notify, compact }: Props & { compact?: boolean }) {
  const built = progress(j.build).done === MILESTONES.length
  const allChecks = MILESTONES.flatMap(m => m.checks).length, ticked = MILESTONES.reduce((s, m) => s + (j.build[m.id]?.checked.length ?? 0), 0)
  // in the chat: the handover steps in order, ticked one by one
  if (compact) {
    const done = HANDOVER.filter(h => j.handover.includes(h.id)).length
    const next = HANDOVER.find(h => !j.handover.includes(h.id))?.id
    return (
      <div className="card divide-y divide-line text-sm">
        <div className="p-4">
          <div className="flex items-baseline justify-between"><span className="label">Handover · {done}/{HANDOVER.length} done</span>{done === HANDOVER.length && <span className="text-xs text-forest">Ready to move in</span>}</div>
          <p className="mt-1.5 text-xs text-ink-2">The last papers after the build: tick each one as you get it.{built ? '' : ' Finish the construction stages first.'}</p>
        </div>
        {HANDOVER.map((h, n) => {
          const on = j.handover.includes(h.id), now = h.id === next
          return (
            <div key={h.id} className={`flex items-center gap-3 px-4 py-3 ${now ? 'bg-cream' : ''}`}>
              <button aria-pressed={on} aria-label={`${h.name} done`} onClick={() => up({ handover: on ? j.handover.filter(x => x !== h.id) : [...j.handover, h.id] })} className={`grid size-6 shrink-0 place-items-center rounded-full border ${on ? 'border-forest bg-forest text-white' : 'border-line bg-white'}`}>{on ? '✓' : ''}</button>
              <div className="min-w-0 flex-1"><p className={on ? 'text-ink-3 line-through' : 'font-medium'}>{n + 1}. {h.name}</p><p className="text-xs text-ink-3">Needs: {h.needs}{now ? ' · next up' : ''}</p></div>
            </div>
          )
        })}
      </div>
    )
  }
  return (
    <div className="grid gap-5 lg:grid-cols-[320px_minmax(0,1fr)]">
      <div className="card h-fit p-5 text-sm">
        <h3 className="font-medium">Quality checks</h3>
        <p className="mt-1 font-serif text-4xl">{ticked}/{allChecks}</p>
        <p className="text-ink-2">checks passed across {MILESTONES.length} stages</p>
        {!built && <p className="mt-2 text-bad">Finish construction first.</p>}
        <ul className="mt-3 space-y-1 text-xs text-ink-2">{['Water test every bathroom floor for 24 hours', 'Check for wall cracks and damp patches', 'Test every switch, socket and earthing', 'Doors and windows lock properly', 'Rainwater drains away from the house'].map(c => <li key={c}>• {c}</li>)}</ul>
      </div>
      <ol className="space-y-2">
        {HANDOVER.map((h, i) => {
          const done = j.handover.includes(h.id), prev = i === 0 ? built : j.handover.includes(HANDOVER[i - 1].id)
          return (
            <li key={h.id} className={`card flex items-center gap-3 p-4 text-sm ${done ? 'border-good/40' : ''}`}>
              <span className={`grid h-8 w-8 place-items-center rounded-full ${done ? 'bg-good text-white' : prev ? 'border border-line' : 'bg-cream text-ink-3'}`}>{done ? <Check size={15} /> : prev ? i + 1 : <Lock size={12} />}</span>
              <span className="flex-1"><b className="font-medium">{h.name}</b><span className="block text-xs text-ink-3">Needs: {h.needs}</span></span>
              {done ? <button className="text-xs text-ink-3 underline" onClick={() => up({ handover: j.handover.filter(x => x !== h.id) })}>Undo</button>
                : <button className="btn-ghost px-3 py-1.5 text-xs" disabled={!prev} onClick={() => { up({ handover: [...j.handover, h.id] }); if (h.id === 'number') notify('House number received. Welcome home!', 'good') }}>Done</button>}
            </li>
          )
        })}
      </ol>
    </div>
  )
}

/* ---------- Small inputs ---------- */
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><span className="text-ink-2">{label}</span><div className="mt-1.5">{children}</div></div>
}
function Chips<T extends string | number>({ value, set, opts }: { value: T; set: (v: T) => void; opts: [T, string][] }) {
  return <div className="flex flex-wrap gap-1.5">{opts.map(([v, l]) => <button key={String(v)} aria-pressed={value === v} onClick={() => set(v)} className={`chip ${value === v ? 'border-forest bg-forest text-white' : 'border-line bg-white'}`}>{l}</button>)}</div>
}
function Money({ label, v, set }: { label: string; v: number; set: (v: number) => void }) {
  return <label className="block"><span className="text-ink-2">{label}</span><div className="mt-1 flex rounded-xl border border-line focus-within:border-forest"><span className="grid place-items-center pl-3 text-ink-3">₹</span><input inputMode="numeric" value={v ? v.toLocaleString('en-IN') : ''} onChange={e => set(num(e.target.value.replace(/,/g, '')))} className="w-full rounded-r-xl px-2 py-2 outline-none" /></div></label>
}
function Num({ label, v, set }: { label: string; v: number; set: (v: number) => void }) {
  return <label><span className="text-ink-2">{label}</span><input inputMode="decimal" value={v || ''} onChange={e => set(num(e.target.value))} className="mt-1 w-full rounded-xl border border-line px-3 py-2 outline-none focus:border-forest" /></label>
}

/* ---------- Steps after the design, inside Aria's screen (AI projects) ---------- */
// Same stage panels, beside the chat. Aria changes the same journey by voice (journey tool), so this
// reloads when she does (the 'ird:journey' event) and saves what the customer clicks.
export function AiJourneyPane({ projectId, stage, plan, plot, onStage, notify, spent, cartInChat, inChat }: { projectId: string; stage: StageId; plan: HousePlan; plot: Plot; onStage: (s: StageId) => void; notify: Props['notify']; spent?: Spent[]; cartInChat?: boolean; inChat?: boolean }) {
  const [j, setJ] = useState<J>(() => startAi(load(projectId)))
  // Aria (same tab) or the contractor portal (another tab) changed the journey: show it at once
  // only a real change from elsewhere replaces what is shown: every save fires 'storage', and taking a fresh copy each time
  // made a save-reload loop that threw away the customer's clicks
  useEffect(() => { const f = () => { const n = startAi(load(projectId)); setJ(x => JSON.stringify(x) === JSON.stringify(n) ? x : n) }; addEventListener('ird:journey', f); addEventListener('storage', f); return () => { removeEventListener('ird:journey', f); removeEventListener('storage', f) } }, [projectId])
  useEffect(() => { if (stage !== j.stage && AI_STAGES.includes(stage)) setJ(x => ({ ...x, stage })) }, [stage]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { saveProject(projectId, { journey: j }) }, [j, projectId])
  useEffect(() => { if (j.stage !== stage) onStage(j.stage) }, [j.stage]) // eslint-disable-line react-hooks/exhaustive-deps
  const up: Up = p => setJ(x => ({ ...x, ...p }))
  const jx: J = { ...j, aiPlan: plan, aiPlot: plot } // the stage panels read the house from Aria's plan
  const blocker = inChat && jx.stage === 'approvals' ? null : gateAi(jx), nx = nextStage(jx) // no permit wait while approvals are left out
  const finish = () => { up({ done: j.done.includes(j.stage) ? j.done : [...j.done, j.stage], ...(nx ? { stage: nx } : {}) }); if (!nx) notify('Your home is complete. Congratulations!', 'good') }
  const body: Partial<Record<StageId, React.ReactNode>> = {
    finance: <Finance j={jx} up={up} notify={notify} spent={spent} cartInChat={cartInChat} compact={inChat} />, approvals: <Approvals j={jx} up={up} notify={notify} compact={inChat} />,
    contractor: <ContractorStage j={jx} up={up} notify={notify} compact={inChat} />, build: <Build j={jx} up={up} notify={notify} compact={inChat} />, inspect: <Inspect j={jx} up={up} notify={notify} compact={inChat} />,
  }
  return (
    <section className={inChat ? 'w-full' : 'h-full w-full overflow-y-auto bg-paper p-5'}>{/* in the chat it is a card like the earlier steps: no page title */}
      <div key={j.stage} className="fade-up">
        {!inChat && <><h2 className="font-serif text-3xl">{STAGES[j.stage].name}</h2>
        <p className="mb-4 mt-1 text-sm text-ink-3">{STAGES[j.stage].points.join(' · ')} · or just tell Aria</p></>}
        {body[j.stage]}
        {!nx && j.done.includes(j.stage) ? (
          <div className="card mt-4 bg-forest p-5 text-sm text-white">
            <p className="font-serif text-2xl">🎉 Your home is complete!</p>
            <p className="mt-1 text-white/80">Plot, design, build and handover are all done. Welcome home.</p>
          </div>
        ) : (
        <div className={`flex flex-wrap items-center justify-end gap-3 ${inChat ? 'mt-4' : 'mt-8 border-t border-line pt-5'}`}>
          {blocker && <span className="text-sm text-ink-3">{blocker}</span>}
          <button className="btn-primary" disabled={!!blocker} onClick={finish}>{nx ? `Done, next: ${STAGES[nx].short}` : 'Finish'}<ArrowRight size={16} /></button>
        </div>
        )}
        {!inChat && <p className="mt-6 text-xs text-ink-3">Prototype: rates, bank offers and contractors are sample data. Check with your bank, engineer and local body before acting.</p>}
      </div>
    </section>
  )
}

function Stars({ v }: { v: number }) {
  return <span className="inline-flex text-brass" aria-label={`${v} out of 5`}>{[1, 2, 3, 4, 5].map(n => <Star key={n} size={12} className={n <= Math.round(v) ? 'fill-current' : 'text-line'} />)}</span>
}
// A chat with one contractor. Replies in this prototype are samples worked out from the question.
function Thread({ c, msgs, send, close }: { c: Contractor; msgs: Msg[]; send: (t: string) => void; close: () => void }) {
  const [t, setT] = useState('')
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [msgs.length])
  const go = () => { const x = t.trim(); if (!x) return; send(x.slice(0, 500)); setT('') }
  return (
    <div className="card flex h-[520px] flex-col overflow-hidden">
      <div className="flex items-center justify-between border-b border-line px-4 py-3"><span><b className="font-medium">{c.name}</b><span className="block text-xs text-ink-3">{isTeam(c) ? `Team of ${c.team ?? '10+'}` : 'Individual'} · ★ {c.rating}</span></span><button onClick={close} aria-label="Close chat" className="rounded-full p-1.5 hover:bg-cream"><X size={16} /></button></div>
      <div className="flex-1 space-y-2 overflow-y-auto p-4 text-sm">
        {!msgs.length && <p className="text-ink-3">Ask about price, a site visit, time to finish, licence or their team.</p>}
        {msgs.map((m, i) => <div key={i} className={`max-w-[85%] rounded-2xl px-3 py-2 ${m.from === 'you' ? 'ml-auto bg-forest text-white' : 'bg-cream'}`}>{m.text}</div>)}
        <div ref={end} />
      </div>
      <div className="flex gap-2 border-t border-line p-3"><input value={t} onChange={e => setT(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') go() }} placeholder={`Message ${c.name}`} className="min-w-0 flex-1 rounded-xl border border-line px-3 py-2 outline-none focus:border-forest" /><button className="btn-primary px-3" onClick={go} aria-label="Send"><Send size={15} /></button></div>
      <p className="px-3 pb-2 text-[11px] text-ink-3">Prototype: replies are samples.</p>
    </div>
  )
}
