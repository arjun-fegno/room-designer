import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Box, Building2, Check, Footprints, Home as HomeIcon, LayoutGrid, Loader2, MessageCircle, Minus, Plus, Repeat, Sparkles, Wand2 } from 'lucide-react'
import { PRICE_NOTE, STYLES, inCategory, inr } from '../lib/catalogue'
import type { Category, Product, Style } from '../lib/catalogue'
import { PLAN_META } from '../lib/engine'
import { WEBGL } from '../three/snapshot'
import { ProductImg, RenderBoundary, Tag } from '../ui/common'
import LeadForm from '../ui/LeadForm'
import Aria from '../ui/Aria'
import type { Brain } from '../ui/Aria'
import { createHouseExecutor, houseOffline, houseState } from './houseAgent'
import type { HouseState, HouseView } from './houseAgent'
import { GROUPS, catName, checkPlot, costOf, groupOf, houseLines, houseTotals, makeHousePlans, needs, plansFor, qtyOf } from './house'
import type { Bhk, Facing, Floors, Group, HouseDesign, HousePlan, HousePlanResult, Plot } from './house'
import { PlanFloors } from './PlanSvg'

const HouseView3D = lazy(() => import('./HouseView3D'))
const HouseExterior3D = lazy(() => import('./HouseExterior3D'))
const HouseWalk3D = lazy(() => import('./HouseWalk3D'))
const BUDGETS = [400000, 600000, 1000000]
const unitPrice = (p: Product) => (p.category === 'floorTile' || p.category === 'wallTile' ? `${inr(p.price)}/sq.ft` : inr(p.price))

export type { HouseState }
export const freshHouse = (): HouseState => ({ plot: { widthFt: 40, depthFt: 60, facing: 'East', bedrooms: 3, floors: 1 }, budget: 600000, style: 'modern', plan: null, design: {} })

type Step = 'aria' | 'plot' | 'plans' | 'design' | 'quote'
const ARIA_SUGGEST = ['40 by 60 feet plot, 3 BHK, single floor, 6 lakh', '5 cents, two floors, 4 bedrooms, 10 lakh, warm style', '25 x 40 plot, G+1, 3 BHK', 'Show me the outside', 'Walk me through the house', 'Make it more premium']

export default function HousePlanner({ home, notify }: { home: () => void; notify: (t: string, tone?: 'good' | 'bad') => void }) {
  const [h, setH] = useState<HouseState>(freshHouse)
  const [step, setStep] = useState<Step>('aria') // Aria is the first screen; the form is one click away
  const [view, setView] = useState<HouseView>(WEBGL ? 'outside' : 'plan')
  const [lead, setLead] = useState<{ summary: string; visit: boolean } | null>(null)
  const [ariaOpen, setAriaOpen] = useState(true)
  const go = (s: Step) => { setStep(s); window.scrollTo({ top: 0, behavior: 'smooth' }) }
  const update = (p: Partial<HouseState>) => setH(x => ({ ...x, ...p }))

  // Aria works on the live state (refs, so tool calls in one reply see each other's changes)
  const hRef = useRef(h); hRef.current = h
  const stepRef = useRef(step); stepRef.current = step
  const viewRef = useRef(view); viewRef.current = view
  const brain = useMemo<Brain>(() => {
    const execute = createHouseExecutor(() => hRef.current, next => { hRef.current = next; setH(next) }, {
      go: s => { stepRef.current = s; go(s) }, view: v => { viewRef.current = WEBGL ? v : 'plan'; setView(viewRef.current) }, contact: (summary, visit) => setLead({ summary, visit }),
    })
    return {
      mode: 'house', execute, role: 'AI home designer', look: 'Show Aria my plot',
      state: () => houseState(hRef.current, stepRef.current, viewRef.current),
      offline: q => houseOffline(q, hRef.current, execute),
      greeting: "Hi, I'm Aria, your home designer. Tell me about your plot (size in feet or cents), how many bedrooms, single or two floors, and your budget for tiles and fittings. I'll draw the plan, show you the house and fill every room. Talk to me or type.",
      suggest: ARIA_SUGGEST,
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <main className="mx-auto max-w-[1440px] px-4 pb-24 pt-6 md:px-8">
      <Steps step={step} go={go} hasPlan={!!h.plan} />
      <div className={step === 'aria' ? 'grid gap-5 lg:grid-cols-[420px_minmax(0,1fr)]' : ''}>
        <Aria brain={brain} inline={step === 'aria'} open={ariaOpen} setOpen={setAriaOpen} />
        {step === 'aria' && <AriaPreview h={h} form={() => go('plot')} design={() => go('design')} />}
        {step === 'plot' && <PlotStep h={h} update={update} back={() => go('aria')} next={() => go('plans')} />}
        {step === 'plans' && <PlansStep h={h} update={update} back={() => go('plot')} next={() => go('design')} />}
        {step === 'design' && h.plan && <DesignStep h={h} plan={h.plan} update={update} notify={notify} quote={() => go('quote')} view={view} setView={setView} />}
        {step === 'quote' && h.plan && <QuoteStep h={h} plan={h.plan} back={() => go('design')} restart={() => { setH(freshHouse()); go('aria') }} lead={lead} setLead={setLead} />}
      </div>
      {step === 'aria' && <p className="mt-4 text-center text-sm text-ink-3"><button onClick={home} className="underline-offset-4 hover:underline">Back to home</button></p>}
    </main>
  )
}

// Beside Aria on the first screen: the plan appears here as soon as she draws it.
function AriaPreview({ h, form, design }: { h: HouseState; form: () => void; design: () => void }) {
  return (
    <section className="card flex min-h-[420px] flex-col overflow-hidden">
      {h.plan ? <>
        <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3"><h2 className="font-serif text-xl">{h.plan.name} · {h.plan.builtUpSqft.toLocaleString('en-IN')} sq.ft</h2><button className="btn-primary px-4 py-2 text-sm" onClick={design}>Open my home <ArrowRight size={15} /></button></div>
        <PlanFloors plan={h.plan} className={`flex-1 p-4 ${h.plan.floors === 2 ? 'sm:grid-cols-2' : ''}`} />
      </> : (
        <div className="grid flex-1 place-items-center p-8 text-center">
          <div className="max-w-md">
            <span className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-forest text-sand"><HomeIcon size={30} /></span>
            <h1 className="mt-4 font-serif text-3xl">Plan your whole home with Aria</h1>
            <p className="mt-2 text-ink-2">Say your plot size, bedrooms, floors and budget. Aria draws the floor plan, builds the house in 3D, fills every room with tiles and fittings within your budget, and walks you through it. Change anything by asking, in English, Hindi or Malayalam.</p>
            <button className="btn-ghost mt-5" onClick={form}>Or fill in the details yourself</button>
          </div>
        </div>
      )}
    </section>
  )
}

const STEP_LIST = [['aria', 'Talk to Aria'], ['plans', 'Floor plan'], ['design', 'Design every room'], ['quote', 'Quote']] as const
function Steps({ step, go, hasPlan }: { step: string; go: (s: Step) => void; hasPlan: boolean }) {
  const idx = STEP_LIST.findIndex(s => s[0] === (step === 'plot' ? 'aria' : step))
  return (
    <nav aria-label="Whole-home steps" className="mb-6 flex flex-wrap items-center gap-1.5 text-sm">
      <span className="mr-2 flex items-center gap-1.5 font-medium text-forest"><HomeIcon size={16} />Whole home</span>
      {STEP_LIST.map(([id, label], i) => (
        <button key={id} disabled={i > 1 && !hasPlan} onClick={() => go(id)}
          className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 transition disabled:opacity-40 ${i === idx ? 'bg-forest text-white' : 'text-ink-2 hover:bg-white'}`}>
          <span className={`grid h-5 w-5 place-items-center rounded-full text-[11px] ${i === idx ? 'bg-white/20' : i < idx ? 'bg-good text-white' : 'border border-line'}`}>{i < idx ? <Check size={12} /> : i + 1}</span>
          <span className={i === idx ? '' : 'hidden sm:inline'}>{label}</span>
        </button>
      ))}
    </nav>
  )
}

/* ---------- 1. Plot ---------- */
function PlotStep({ h, update, back, next }: { h: HouseState; update: (p: Partial<HouseState>) => void; back: () => void; next: () => void }) {
  const err = checkPlot(h.plot)
  const set = (p: Partial<Plot>) => update({ plot: { ...h.plot, ...p }, plan: null })
  const cents = (h.plot.widthFt * h.plot.depthFt) / 435.6
  const num = (v: string) => Number(v.replace(/[^\d.]/g, '').slice(0, 6))
  return (
    <section className="fade-up mx-auto max-w-3xl">
      <span className="label">Step 1 of 4</span>
      <h1 className="mt-2 font-serif text-3xl md:text-4xl">Tell us about your plot</h1>
      <p className="mt-2 text-ink-2">We draw concept floor plans that fit it, then you design every room with our products, within one budget.</p>

      <div className="card mt-6 grid gap-5 p-5 sm:grid-cols-2">
        {([['widthFt', 'Plot width (front, along the road)'], ['depthFt', 'Plot depth']] as const).map(([k, l]) => (
          <label key={k} className="block text-sm"><span className="text-ink-2">{l}</span>
            <div className="mt-1 flex rounded-xl border border-line focus-within:border-forest">
              <input inputMode="decimal" value={h.plot[k] || ''} onChange={e => set({ [k]: num(e.target.value) })} className="w-full rounded-l-xl px-3 py-2.5 outline-none" aria-label={l} />
              <span className="grid place-items-center px-3 text-ink-3">ft</span>
            </div>
          </label>
        ))}
        <div className="text-sm sm:col-span-2">
          {err ? <p role="alert" className="text-bad">{err}</p> : <p className="text-ink-3">{Math.round(h.plot.widthFt * h.plot.depthFt).toLocaleString('en-IN')} sq.ft · about {cents.toFixed(1)} cents</p>}
        </div>
        <fieldset className="text-sm"><legend className="text-ink-2">House facing</legend>
          <div className="mt-1 flex flex-wrap gap-1.5">{(['North', 'East', 'South', 'West'] as Facing[]).map(f => <button key={f} onClick={() => set({ facing: f })} aria-pressed={h.plot.facing === f} className={`chip ${h.plot.facing === f ? 'border-forest bg-forest text-white' : 'border-line bg-white'}`}>{f}</button>)}</div>
        </fieldset>
        <fieldset className="text-sm sm:col-span-2"><legend className="text-ink-2">Floors</legend>
          <div className="mt-1 flex flex-wrap gap-1.5">{([[1, 'Single floor'], [2, 'Two floors (G+1) with stairs']] as [Floors, string][]).map(([f, l]) => <button key={f} onClick={() => set({ floors: f })} aria-pressed={(h.plot.floors ?? 1) === f} className={`chip ${(h.plot.floors ?? 1) === f ? 'border-forest bg-forest text-white' : 'border-line bg-white'}`}>{l}</button>)}</div>
          <p className="mt-1 text-xs text-ink-3">{(h.plot.floors ?? 1) === 2 ? 'Car parking, pooja, kitchen and a common bathroom downstairs; bedrooms, family living and balcony upstairs.' : 'Everything on one level, with a pooja room in 3 and 4 BHK plans.'}</p>
        </fieldset>
        <fieldset className="text-sm"><legend className="text-ink-2">Bedrooms</legend>
          <div className="mt-1 flex gap-1.5">{([2, 3, 4] as Bhk[]).map(b => <button key={b} onClick={() => set({ bedrooms: b })} aria-pressed={h.plot.bedrooms === b} className={`chip ${h.plot.bedrooms === b ? 'border-forest bg-forest text-white' : 'border-line bg-white'}`}>{b} BHK</button>)}</div>
        </fieldset>
        <fieldset className="text-sm sm:col-span-2"><legend className="text-ink-2">Budget for tiles, sanitaryware and taps (products only)</legend>
          <div className="mt-1 flex flex-wrap gap-1.5">{BUDGETS.map(b => <button key={b} onClick={() => update({ budget: b })} aria-pressed={h.budget === b} className={`chip px-4 py-2 ${h.budget === b ? 'border-forest bg-forest text-white' : 'border-line bg-white'}`}>{inr(b)}</button>)}
            <label className="chip flex items-center gap-1 border-line bg-white"><span className="text-ink-3">Custom ₹</span><input inputMode="numeric" value={BUDGETS.includes(h.budget) ? '' : h.budget || ''} placeholder="e.g. 750000" onChange={e => update({ budget: num(e.target.value) * 1 || 0 })} className="w-24 bg-transparent outline-none" aria-label="Custom budget in rupees" /></label>
          </div>
          {h.budget > 0 && h.budget < 50000 && <p className="mt-1 text-bad">Enter a budget of at least ₹50,000</p>}
        </fieldset>
        <fieldset className="text-sm sm:col-span-2"><legend className="text-ink-2">Style</legend>
          <div className="mt-1 flex flex-wrap gap-1.5">{STYLES.map(s => <button key={s.id} onClick={() => update({ style: s.id })} aria-pressed={h.style === s.id} className={`chip ${h.style === s.id ? 'border-forest bg-forest text-white' : 'border-line bg-white'}`}>{s.name}</button>)}</div>
        </fieldset>
      </div>

      <div className="sticky bottom-0 -mx-4 mt-6 flex items-center justify-between gap-3 border-t border-line bg-cream/95 px-4 py-3 backdrop-blur md:static md:mx-0 md:border-0 md:bg-transparent md:p-0">
        <button className="btn-ghost" onClick={back}><ArrowLeft size={16} />Back</button>
        <button className="btn-primary px-6 py-3" disabled={!!err || h.budget < 50000} onClick={next}><Wand2 size={16} />Draw my floor plans</button>
      </div>
    </section>
  )
}

/* ---------- 2. Plans ---------- */
function PlansStep({ h, update, back, next }: { h: HouseState; update: (p: Partial<HouseState>) => void; back: () => void; next: () => void }) {
  const [ready, setReady] = useState(false)
  const results = useMemo(() => plansFor(h.plot), [h.plot])
  useEffect(() => { setReady(false); const t = setTimeout(() => setReady(true), 1400); return () => clearTimeout(t) }, [h.plot]) // short "drawing" moment so the step reads as work being done
  const pick = (p: HousePlan) => {
    const best = makeHousePlans(h.budget, h.style, p)[1]
    update({ plan: p, design: best.fits ? best.design : {} })
    next()
  }
  return (
    <section className="fade-up">
      <span className="label">Step 2 of 4</span>
      <h1 className="mt-2 font-serif text-3xl md:text-4xl">Choose a floor plan</h1>
      {h.plot.floors === 2 && <p className="mt-1 text-sm font-medium text-forest">Two floors (G+1): ground floor on the left, first floor on the right.</p>}
      <p className="mt-2 text-ink-2">Concept plans for your {h.plot.widthFt}×{h.plot.depthFt} ft plot, {h.plot.facing.toLowerCase()} facing, after building setbacks. An architect prepares the final approved plan.</p>
      {!ready ? (
        <div className="mt-10 grid place-items-center gap-3 py-16 text-ink-2"><Loader2 className="animate-spin text-brass" size={32} /><p>Fitting rooms to your plot…</p></div>
      ) : (
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {results.map(r => (
            <div key={r.bhk} className={`card fade-up flex flex-col p-4 ${r.bhk === h.plot.bedrooms && r.plan ? 'border-forest ring-1 ring-forest' : ''} ${r.plan ? '' : 'opacity-60'}`}>
              <div className="flex items-center justify-between"><h2 className="font-serif text-2xl">{r.bhk} BHK</h2>{r.bhk === h.plot.bedrooms && r.plan && <Tag tone="brass">Your choice</Tag>}</div>
              {r.plan ? <>
                <p className="text-sm text-ink-3">{r.plan.builtUpSqft.toLocaleString('en-IN')} sq.ft{r.plan.floors === 2 ? ' over 2 floors' : ''} · {((n: number) => `${n} bathroom${n === 1 ? '' : 's'}`)(r.plan.rooms.filter(x => x.type === 'bath').length)}</p>
                <PlanFloors plan={r.plan} compact={r.plan.floors === 2} className={`mt-3 w-full rounded-xl bg-paper ${r.plan.floors === 2 ? 'grid-cols-2' : 'aspect-square'}`} />
                <button className="btn-primary mt-4 w-full" onClick={() => pick(r.plan!)}>Use this plan <ArrowRight size={16} /></button>
              </> : <p className="mt-3 rounded-xl bg-cream p-3 text-sm text-ink-2">{r.reason}</p>}
            </div>
          ))}
        </div>
      )}
      <div className="mt-6"><button className="btn-ghost" onClick={back}><ArrowLeft size={16} />Change plot</button></div>
    </section>
  )
}

/* ---------- 3. Design ---------- */
function DesignStep({ h, plan, update, notify, quote, view, setView }: { h: HouseState; plan: HousePlan; update: (p: Partial<HouseState>) => void; notify: (t: string, tone?: 'good' | 'bad') => void; quote: () => void; view: HouseView; setView: (v: HouseView) => void }) {
  const [sel, setSelRaw] = useState<string | null>(null)
  const [floor, setFloor] = useState<0 | 1>(0)
  const [cat, setCat] = useState<Category | null>(null) // the product clicked in 3D opens straight on its list
  const setSel = (id: string | null) => { setSelRaw(id); const r = plan.rooms.find(x => x.id === id); if (r) setFloor(r.floor) }
  const [opened] = useState(() => Date.now())
  // the click that chose the plan can land on the 3D view as it appears; ignore picks in its first moment
  const pick = (id: string | null) => { if (Date.now() - opened > 600) setSel(id) }
  const [plans, setPlans] = useState<HousePlanResult[] | null>(null)
  const t = houseTotals(plan, h.design, h.budget)
  const room = plan.rooms.find(r => r.id === sel)
  const setProduct = (g: Group, c: Category, id: string | null) => {
    const d = { ...h.design, [g]: { ...h.design[g] } }
    if (id) d[g]![c] = id; else delete d[g]![c]
    update({ design: d })
    const nt = houseTotals(plan, d, h.budget)
    if (nt.over) notify(`Over budget by ${inr(nt.total - h.budget)}`, 'bad'); else notify(`Home total ${inr(nt.total)}`, 'good')
  }
  return (
    <section className="fade-up">
      <div className="no-print sticky top-[61px] z-30 -mx-4 mb-5 border-b border-line bg-cream/95 px-4 py-2 backdrop-blur md:-mx-8 md:px-8 md:py-3">
        <div className="grid grid-cols-3 items-center gap-x-3 gap-y-2 md:flex md:flex-wrap md:gap-x-8">
          <Stat label="Budget">{inr(h.budget)}</Stat>
          <Stat label={`${plan.name} · ${plan.builtUpSqft} sq.ft`}>{inr(t.total)}</Stat>
          <Stat label={t.over ? 'Over budget' : 'Remaining'}><span className={t.over ? 'text-bad' : 'text-good'}>{inr(Math.abs(t.remaining))}</span></Stat>
          <div className="col-span-3 min-w-[160px] md:flex-1"><div className="h-1.5 overflow-hidden rounded-full bg-line md:h-2.5"><div className={`h-full rounded-full transition-all ${t.over ? 'bg-bad' : t.pct > 90 ? 'bg-brass' : 'bg-good'}`} style={{ width: `${Math.min(t.pct, 100)}%` }} /></div></div>
          <button className="btn-primary col-span-3 px-5 py-2.5 md:col-span-1" onClick={quote}>See full-home quote <ArrowRight size={16} /></button>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_420px]">
        <div className="card overflow-hidden">
          <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-2.5">
            <div className="flex flex-wrap gap-1" role="tablist">
              {WEBGL && <button role="tab" aria-selected={view === 'walk'} onClick={() => setView('walk')} className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm ${view === 'walk' ? 'bg-forest text-white' : 'text-ink-2 hover:bg-cream'}`}><Footprints size={15} />Walkthrough</button>}
              {WEBGL && <button role="tab" aria-selected={view === 'outside'} onClick={() => setView('outside')} className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm ${view === 'outside' ? 'bg-forest text-white' : 'text-ink-2 hover:bg-cream'}`}><Building2 size={15} />Outside</button>}
              {WEBGL && <button role="tab" aria-selected={view === '3d'} onClick={() => setView('3d')} className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm ${view === '3d' ? 'bg-forest text-white' : 'text-ink-2 hover:bg-cream'}`}><Box size={15} />Inside</button>}
              <button role="tab" aria-selected={view === 'plan'} onClick={() => setView('plan')} className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm ${view === 'plan' ? 'bg-forest text-white' : 'text-ink-2 hover:bg-cream'}`}><LayoutGrid size={15} />Floor plan</button>
            </div>
            {plan.floors === 2 && view === '3d' && (
              <div className="flex rounded-full bg-cream p-0.5 text-xs" role="radiogroup" aria-label="Floor">
                {(['Ground', 'First'] as const).map((l, f) => <button key={l} role="radio" aria-checked={floor === f} onClick={() => { setFloor(f as 0 | 1); setSelRaw(null) }} className={`rounded-full px-3 py-1 ${floor === f ? 'bg-forest text-white' : 'text-ink-2'}`}>{l} floor</button>)}
              </div>
            )}
            <span className="hidden text-xs text-ink-3 sm:inline">{view === 'walk' ? 'Walk through every room' : view === 'outside' ? 'Drag to walk around your home' : sel ? 'Click outside the house to see it all' : 'Click a room to design it'}</span>
          </div>
          <div className="relative aspect-[4/3] w-full bg-sand lg:aspect-auto lg:h-[calc(100vh-260px)] lg:min-h-[460px]">
            {view === 'walk'
              ? <RenderBoundary><Suspense fallback={<div className="skeleton h-full w-full" />}><HouseWalk3D plan={plan} design={h.design} budget={h.budget} onChange={setProduct} /></Suspense></RenderBoundary>
              : view === 'outside'
              ? <RenderBoundary><Suspense fallback={<div className="skeleton h-full w-full" />}><HouseExterior3D plan={plan} plot={h.plot} design={h.design} /></Suspense></RenderBoundary>
              : view === '3d'
              ? <RenderBoundary><Suspense fallback={<div className="skeleton h-full w-full" />}><HouseView3D plan={plan} floor={floor} design={h.design} selected={sel} onPick={id => { setCat(null); pick(id) }}
                onProduct={(g, c, room) => { const r = room ?? plan.rooms.find(x => groupOf(x.type) === g && x.floor === floor)?.id; if (r) { setCat(c); setSel(r) } }} /></Suspense></RenderBoundary>
              : <PlanFloors plan={plan} selected={sel} onPick={setSel} className={`h-full w-full p-4 ${plan.floors === 2 ? 'sm:grid-cols-2' : ''}`} />}
          </div>
        </div>

        <aside className="lg:sticky lg:top-[132px] lg:self-start">
          <div className="card flex flex-col overflow-hidden lg:max-h-[calc(100vh-150px)]">
            {room ? <RoomPanel key={`${room.id}-${cat ?? ''}`} h={h} plan={plan} roomId={room.id} first={cat} close={() => setSel(null)} setProduct={setProduct} />
              : <Overview h={h} plan={plan} plans={plans} make={() => setPlans(makeHousePlans(h.budget, h.style, plan))}
                apply={p => { update({ design: p.design }); notify(`${PLAN_META[p.kind].name} applied to every room · ${inr(p.total)}`, p.fits ? 'good' : 'bad') }} open={setSel} />}
          </div>
        </aside>
      </div>
    </section>
  )
}

const Stat = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="min-w-0"><div className="label truncate">{label}</div><div className="font-serif text-base tabular-nums sm:text-lg md:text-2xl">{children}</div></div>
)

function Overview({ h, plan, plans, make, apply, open }: { h: HouseState; plan: HousePlan; plans: HousePlanResult[] | null; make: () => void; apply: (p: HousePlanResult) => void; open: (id: string) => void }) {
  return (
    <div className="overflow-y-auto">
      <div className="bg-forest p-5 text-white">
        <div className="flex items-center gap-2 font-serif text-xl"><Sparkles size={18} className="text-brass" />Design my whole home</div>
        <p className="mt-1 text-sm text-white/75">Three product plans for every room of your {plan.name}, within {inr(h.budget)}.</p>
        <button onClick={make} className="btn mt-3 w-full bg-brass py-3 text-white hover:bg-[#c29e66]"><Wand2 size={16} />{plans ? 'Make plans again' : 'Make three plans'}</button>
      </div>
      {plans && (
        <div className="grid gap-2 border-b border-line p-3">
          {plans.map(p => (
            <div key={p.kind} className="flex items-center gap-3 rounded-xl border border-line p-3">
              <div className="min-w-0 flex-1"><div className="font-medium">{PLAN_META[p.kind].name}</div><div className="text-sm tabular-nums text-ink-2">{inr(p.total)} {p.fits ? <Tag tone="good">Within budget</Tag> : <Tag tone="bad">Over budget</Tag>}</div>{p.note && <div className="text-xs text-bad">{p.note}</div>}</div>
              <button className="btn-primary px-3 py-1.5 text-xs" disabled={!p.fits} onClick={() => apply(p)}>Apply</button>
            </div>
          ))}
        </div>
      )}
      <ul className="divide-y divide-line">
        {GROUPS.map(g => {
          const rooms = plan.rooms.filter(r => groupOf(r.type) === g.id)
          if (!rooms.length) return null
          const cost = houseLines(plan, h.design).filter(l => l.group === g.id).reduce((s, l) => s + l.cost, 0)
          return (
            <li key={g.id} className="p-4">
              <div className="flex items-baseline justify-between"><div className="label">{g.name}</div><b className="tabular-nums">{inr(cost)}</b></div>
              <div className="mt-2 flex flex-wrap gap-1.5">{rooms.map(r => <button key={r.id} onClick={() => open(r.id)} className="chip border-line bg-white text-xs hover:border-forest">{r.name}</button>)}</div>
            </li>
          )
        })}
      </ul>
      <p className="p-4 text-xs text-ink-3">{PRICE_NOTE}. Rooms of one kind share their products (one floor tile for living areas and bedrooms, one set for all bathrooms).</p>
    </div>
  )
}

function RoomPanel({ h, plan, roomId, first, close, setProduct }: { h: HouseState; plan: HousePlan; roomId: string; first?: Category | null; close: () => void; setProduct: (g: Group, c: Category, id: string | null) => void }) {
  const room = plan.rooms.find(r => r.id === roomId)!
  const g = groupOf(room.type)
  const group = GROUPS.find(x => x.id === g)!
  const [cat, setCat] = useState<Category>(first && group.cats.includes(first) ? first : group.cats[0])
  const n = needs(plan, g)
  const cur = h.design[g]?.[cat]
  const shared = plan.rooms.filter(r => groupOf(r.type) === g)
  const items = useMemo(() => [...inCategory(cat)].sort((a, b) => a.price - b.price), [cat])
  const t = houseTotals(plan, h.design, h.budget)
  const curCost = cur ? costOf(items.find(p => p.id === cur) ?? items[0], n) : 0
  return (
    <>
      <div className="border-b border-line p-4">
        <button onClick={close} className="flex items-center gap-1 text-xs text-ink-3 hover:text-forest"><ArrowLeft size={13} />All rooms</button>
        <h2 className="mt-1 font-serif text-2xl">{room.name}</h2>
        <p className="text-xs text-ink-3">{Math.round(room.w * 3.281)}′ × {Math.round(room.d * 3.281)}′{shared.length > 1 ? ` · products apply to all ${group.name.toLowerCase()}: ${shared.map(r => r.name).join(', ')}` : ''}</p>
        <div className="mt-3 flex flex-wrap gap-1.5" role="tablist">
          {group.cats.map(c => <button key={c} role="tab" aria-selected={cat === c} onClick={() => setCat(c)} className={`chip px-3 py-1 text-xs ${cat === c ? 'border-forest bg-forest text-white' : 'border-line hover:border-ink-3'}`}>{catName(c)}{h.design[g]?.[c] && ' •'}</button>)}
        </div>
      </div>
      <div className="overflow-y-auto p-3">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-2">
          {items.map(p => {
            const selected = cur === p.id
            const cost = costOf(p, n)
            const fits = t.total - curCost + cost <= h.budget
            return (
              <div key={p.id} className={`flex flex-col overflow-hidden rounded-xl border bg-white ${selected ? 'border-forest ring-1 ring-forest' : 'border-line'}`}>
                <div className="relative aspect-[3/2] overflow-hidden"><ProductImg p={p} />{p.styles.includes(h.style) && <span className="absolute left-1.5 top-1.5"><Tag tone="brass">Your style</Tag></span>}</div>
                <div className="flex flex-1 flex-col p-2.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-brass">{p.brand}</div>
                  <div className="line-clamp-2 text-[13px] font-medium leading-snug" title={p.name}>{p.name}</div>
                  <div className="mt-auto pt-2">
                    <div className="font-semibold tabular-nums">{unitPrice(p)}</div>
                    <div className="text-[11px] text-ink-3">{qtyOf(p, n)}{p.category.endsWith('Tile') ? ' sq.ft' : ' pcs'} = {inr(cost)}</div>
                    <div className={`text-[11px] ${fits ? 'text-good' : 'text-bad'}`}>{selected ? 'In your home' : fits ? 'Fits your budget' : 'Over budget'}</div>
                    {selected
                      ? <button onClick={() => setProduct(g, cat, null)} className="btn-ghost mt-2 w-full px-2 py-1.5 text-xs"><Minus size={13} />Remove</button>
                      : <button onClick={() => setProduct(g, cat, p.id)} className="btn-primary mt-2 w-full px-2 py-1.5 text-xs">{cur ? <><Repeat size={13} />Replace</> : <><Plus size={13} />Add</>}</button>}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </>
  )
}

/* ---------- 4. Quote ---------- */
function QuoteStep({ h, plan, back, restart, lead, setLead }: { h: HouseState; plan: HousePlan; back: () => void; restart: () => void; lead: { summary: string; visit: boolean } | null; setLead: (l: { summary: string; visit: boolean } | null) => void }) {
  const ls = houseLines(plan, h.design)
  const t = houseTotals(plan, h.design, h.budget)
  return (
    <section className="fade-up mx-auto max-w-[1100px]">
      <div className="no-print flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <button className="btn-ghost self-start" onClick={back}><ArrowLeft size={16} />Back to design</button>
        <div className="grid grid-cols-2 gap-2 sm:flex">
          <button className="btn-ghost" onClick={restart}>New home</button>
          <button className="btn-primary" onClick={() => setLead({ summary: '', visit: false })} disabled={!ls.length}><MessageCircle size={16} />Get my quote on WhatsApp</button>
        </div>
      </div>
      <header className="mt-8 flex flex-wrap items-end justify-between gap-4 border-b border-line pb-6">
        <div>
          <span className="label">Interio AI · Whole-home quote</span>
          <h1 className="mt-2 font-serif text-3xl md:text-4xl">{plan.name} home · {plan.builtUpSqft.toLocaleString('en-IN')} sq.ft</h1>
          <p className="mt-1 text-ink-2">{plan.floors === 2 ? 'Two floors (G+1) · ' : ''}{h.plot.widthFt}×{h.plot.depthFt} ft plot · {h.plot.facing} facing · {STYLES.find(s => s.id === h.style)!.name}</p>
        </div>
        <div className="sm:text-right"><div className="label">Products total</div><div className="font-serif text-4xl tabular-nums">{inr(t.total)}</div><div className={t.over ? 'text-bad' : 'text-good'}>{t.over ? `${inr(-t.remaining)} over` : `${inr(t.remaining)} under`} your {inr(h.budget)} budget</div></div>
      </header>
      <div className="mt-6 grid gap-6 md:grid-cols-[1fr_320px]">
        <div className="space-y-5">
          {GROUPS.map(g => {
            const gl = ls.filter(l => l.group === g.id)
            if (!gl.length) return null
            return (
              <div key={g.id} className="card overflow-hidden">
                <div className="flex items-baseline justify-between bg-cream px-4 py-2.5"><h2 className="font-medium">{g.name}</h2><span className="text-sm text-ink-3">{plan.rooms.filter(r => groupOf(r.type) === g.id).map(r => r.name).join(', ')}</span></div>
                <ul className="divide-y divide-line">
                  {gl.map(l => (
                    <li key={l.category} className="flex items-center gap-3 p-3 text-sm">
                      <div className="h-10 w-12 shrink-0 overflow-hidden rounded-md"><ProductImg p={l.product} /></div>
                      <div className="min-w-0 flex-1 [overflow-wrap:anywhere]"><div className="text-[10px] font-semibold uppercase tracking-wider text-brass">{l.product.brand} · {catName(l.category)}</div><div className="font-medium">{l.product.name}</div><div className="text-xs text-ink-3">{l.qty}{l.category.endsWith('Tile') ? ' sq.ft' : ' pcs'} × {unitPrice(l.product)}</div></div>
                      <b className="whitespace-nowrap tabular-nums">{inr(l.cost)}</b>
                    </li>
                  ))}
                </ul>
              </div>
            )
          })}
          {!ls.length && <p className="card p-6 text-center text-ink-3">No products chosen yet. Go back and design your rooms.</p>}
        </div>
        <div className="space-y-4">
          <div className="card p-3"><PlanFloors plan={plan} className="w-full" /></div>
          <p className="text-xs text-ink-3">Concept floor plan, not for construction; an architect prepares the approved plan. {PRICE_NOTE}. Excludes labour, plumbing, electrical work and delivery. Tile quantities include 10% wastage.</p>
        </div>
      </div>
      {lead && <LeadForm house={{ plot: h.plot, budget: h.budget, style: h.style, design: h.design, label: `${plan.name} home`, count: ls.length, total: t.total }} req={{ source: lead.summary ? 'aria' : 'quote', notes: lead.summary, visit: lead.visit }} close={() => setLead(null)} />}
    </section>
  )
}
