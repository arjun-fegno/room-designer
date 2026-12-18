import type React from 'react'
import { createPortal } from 'react-dom'
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ArrowLeft, ArrowRight, Box, Building2, Check, Footprints, Home as HomeIcon, LayoutGrid, Loader2, MessageCircle, Minus, Plus, Repeat, Sparkles, Wand2, Sofa, Paintbrush, ShowerHead, Lock, ChevronDown, X, Grid3x3, Maximize2, Minimize2 } from 'lucide-react'
import { PRICE_NOTE, STYLES, inCategory, inr } from '../lib/catalogue'
import type { Category, Product } from '../lib/catalogue'
import { PLAN_META } from '../lib/engine'
import { WEBGL } from '../three/snapshot'
import { ProductImg, RenderBoundary, Tag } from '../ui/common'
import LeadForm from '../ui/LeadForm'
import Aria, { VOICE_ONLY } from '../ui/Aria'
import type { Brain } from '../ui/Aria'
import { setCam, useCam } from './view3d'
import { AiJourneyPane } from '../journey/JourneyPage'
import { journeyAct, journeyBrief, startAi } from '../journey/aiJourney'
import type { StageId } from '../journey/journey'
import { BANKS, HANDOVER, costOfJourney, emi, lakh, progress, rankContractors } from '../journey/journey'
import { EDGES, FINISHES, brandOf, wallPaint, type WallEdge, finishOf, isCustom, mainPaint, paintById, paintFor, paintTotal, paints, setPaints, type Finish } from './paint'
import { autoOptions, createHouseExecutor, houseOffline, houseState } from './houseAgent'
import type { HouseState, HouseView } from './houseAgent'
import { GROUPS, TILE_OPTS, needOf, catName, checkPlot, costOf, groupOf, houseLines, houseTotals, makeHousePlans, needs, plansFor, qtyOf } from './house'
import type { Bhk, Facing, Floors, Group, HousePlan, HousePlanResult, Plot } from './house'
import { PlanFloors } from './PlanSvg'
import { getProject, projectSteps, saveProject, type Project } from '../projects'
import { cachedCatalog, loadCatalog } from '../lib/catalogApi'
const planTemplates = () => cachedCatalog('plans')
import { landPrice, lakh as lakhOf } from '../journey/journey'
import { STEP_ICON, StepRail } from '../ui/Projects'
import { usePanes } from '../ui/panes'
import type { PaneId } from '../ui/panes'
import PlotPhotos from '../ui/PlotPhotos'
import FurniturePicker from '../furniture/FurniturePicker'
import { furnitureTotal } from '../furniture/furniture'
import { DemandBadge, PlotDetail } from '../ui/Details'

const HouseView3D = lazy(() => import('./HouseView3D'))
const HouseExterior3D = lazy(() => import('./HouseExterior3D'))
const HouseTop3D = lazy(() => import('./HouseTop3D'))
const HouseWalk3D = lazy(() => import('./HouseWalk3D'))
const BUDGETS = [400000, 600000, 1000000]
const unitPrice = (p: Product) => (p.category === 'floorTile' || p.category === 'wallTile' ? `${inr(p.price)}/sq.ft` : inr(p.price))

export type { HouseState }
export const freshHouse = (): HouseState => ({ plot: { widthFt: 40, depthFt: 60, facing: 'East', bedrooms: 3, floors: 1 }, budget: 600000, style: 'modern', plan: null, design: {}, told: [] })

type Step = 'aria' | 'plot' | 'plans' | 'design' | 'quote'
const ARIA_SUGGEST = ['Yes, I have a plot', 'No, help me find a plot', 'I have land but don\'t know the size']

export default function HousePlanner({ projectId, stage: jStage, home, journey, openProject, newHome, notify }: { projectId: string; stage?: StageId; home: () => void; journey?: (stage?: string) => void; openProject: (id: string) => void; newHome: () => void; notify: (t: string, tone?: 'good' | 'bad') => void }) {
  const saved = useMemo(() => getProject(projectId), [projectId])
  const [drawingSince, setDrawingSince] = useState(0) // when the customer asked for plans; cleared when new ones arrive
  useEffect(() => { if (!drawingSince) return; const t = setTimeout(() => setDrawingSince(0), 30000); return () => clearTimeout(t) }, [drawingSince]) // never spin forever
  const [h, setH] = useState<HouseState>(() => saved?.house ?? freshHouse())
  // voice mode after the plan: the chat stays, choices come as a card in it, and the live 3D sits on the right
  const finishing = VOICE_ONLY && !!h.plan && (h.stage === 'finish' || h.stage === '3d')
  useEffect(() => { saveProject(projectId, { house: h }) }, [h, projectId])
  const [step, setStep] = useState<Step>('aria') // Aria is the first screen; the form is one click away
  const [view, setView] = useState<HouseView>(WEBGL ? 'outside' : 'plan')
  const [lead, setLead] = useState<{ summary: string; visit: boolean } | null>(null)
  const [ariaOpen, setAriaOpen] = useState(true)
  const panes = usePanes()
  // a chosen listed plot already gives its size and facing: fill them in so Aria never asks (older projects saved only the size)
  useEffect(() => { if (drawingSince && (h.optionsAt ?? 0) >= drawingSince) setDrawingSince(0) }, [h.optionsAt, drawingSince]) // new plans arrived
  useEffect(() => { loadCatalog('plots').then(() => setH(x => {
    const l = x.land && cachedCatalog('plots').find(p => p.id === x.land!.id)
    if (!l || !l.facing || (x.told ?? []).includes('facing')) return x
    return { ...x, plot: { ...x.plot, widthFt: l.widthFt, depthFt: l.depthFt, facing: l.facing as HouseState['plot']['facing'] }, told: [...new Set([...(x.told ?? []), 'width', 'depth', 'facing'])] as HouseState['told'] }
  })) }, [])
  useEffect(() => { loadCatalog('plots'); loadCatalog('furniture'); loadCatalog('categories'); loadCatalog('plans'); loadCatalog('paints').then(setPaints) }, []) // the showroom's plots for sale, for Aria's find_plots
  const go = (s: Step) => { setStep(s); window.scrollTo({ top: 0, behavior: 'smooth' }) }
  const update = (p: Partial<HouseState>) => setH(x => ({ ...x, ...p }))

  // Aria works on the live state (refs, so tool calls in one reply see each other's changes)
  const hRef = useRef(h); hRef.current = h
  const stepRef = useRef(step); stepRef.current = step
  const aria = useRef<((t: string) => void) | null>(null)
  const journeyRef = useRef(journey); journeyRef.current = journey
  const viewRef = useRef(view); viewRef.current = view
  const brain = useMemo<Brain>(() => {
    const execute = createHouseExecutor(() => hRef.current, next => { hRef.current = next; setH(next) }, {
      go: s => { if (stepRef.current === 'aria') return; // AI only: everything stays on Aria's screen
        stepRef.current = s; go(s) }, view: v => { viewRef.current = WEBGL || v === 'furniture' || v === 'paint' ? v : 'plan'; setView(viewRef.current) }, contact: (summary, visit) => setLead({ summary, visit }),
      // steps after the design: change the saved journey, show it, and open that step's panel
      journey: (action, value) => {
        const h = hRef.current
        const j = { ...startAi(getProject(projectId)?.journey), aiPlan: h.plan, aiPlot: h.plot }
        const r = journeyAct(j, action, value, cachedCatalog('contractors'))
        if (!r.error) { const { aiPlan: _a, aiPlot: _b, ...save } = r.j; saveProject(projectId, { journey: save }); dispatchEvent(new Event('ird:journey')); journeyRef.current?.(r.j.stage) }
        return { result: r.result, error: r.error }
      },
    }, () => cachedCatalog('plots'), () => ({ items: cachedCatalog('furniture'), cats: cachedCatalog('categories') }), planTemplates)
    return {
      mode: 'house', execute, role: 'AI home designer', look: 'Show Aria my plot',
      state: () => houseState(hRef.current, stepRef.current, viewRef.current, planTemplates()) + (hRef.current.stage === '3d' && getProject(projectId)?.journey?.track === 'ai' ? `\nAfter-design steps (journey tool): ${JSON.stringify(journeyBrief({ ...startAi(getProject(projectId)?.journey), aiPlan: hRef.current.plan, aiPlot: hRef.current.plot }, cachedCatalog('contractors')))}` : ''),
      offline: q => houseOffline(q, hRef.current, execute),
      greeting: saved?.house?.plan ? `Hi, I'm Aria. You picked ${saved.name}, a ${saved.house.plan.name} home of ${saved.house.plan.builtUpSqft.toLocaleString('en-IN')} sq.ft. What would you like to change? We can adjust the plot, bedrooms or floors, look at it from outside, or start choosing tiles and fittings room by room.` : "Hi, I'm Aria, your home designer. We'll plan your home together, one step at a time, and you choose everything. First, do you already have a plot of land?",
      suggest: ARIA_SUGGEST,
      ml: {
        greeting: saved?.house?.plan ? `നമസ്കാരം, ഞാൻ ആര്യ. നിങ്ങൾ തിരഞ്ഞെടുത്തത് ${saved.name} ആണ്, ${saved.house.plan.builtUpSqft.toLocaleString('en-IN')} ചതുരശ്ര അടിയുള്ള ${saved.house.plan.name} വീട്. എന്താണ് മാറ്റേണ്ടത്? പ്ലോട്ട്, ബെഡ്റൂമുകൾ, നിലകൾ എന്നിവ മാറ്റാം, പുറത്തുനിന്ന് കാണാം, അല്ലെങ്കിൽ ഓരോ മുറിക്കും ടൈലുകളും ഫിറ്റിങ്ങുകളും തിരഞ്ഞെടുക്കാം.` : 'നമസ്കാരം, ഞാൻ ആര്യ, നിങ്ങളുടെ ഹോം ഡിസൈനർ. നമുക്ക് ഒരുമിച്ച് ഓരോ ഘട്ടമായി വീട് പ്ലാൻ ചെയ്യാം, എല്ലാം നിങ്ങൾ തന്നെ തിരഞ്ഞെടുക്കും. ആദ്യം, നിങ്ങൾക്ക് ഇപ്പോൾ ഒരു പ്ലോട്ട് ഉണ്ടോ?',
        suggest: ['അതെ, എനിക്ക് പ്ലോട്ട് ഉണ്ട്', 'ഇല്ല, പ്ലോട്ട് കണ്ടെത്താൻ സഹായിക്കൂ', 'സ്ഥലം ഉണ്ട്, പക്ഷേ വലുപ്പം അറിയില്ല'],
      },
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <main className={step === 'aria' ? '' : 'mx-auto max-w-[1440px] px-4 pb-24 pt-6 md:px-8'}>
      {import.meta.env.DEV && <DebugJump set={n => { hRef.current = n; setH(n); go('aria') }} />}
      {import.meta.env.DEV && (() => { (window as unknown as { __house: unknown }).__house = { run: (n: string, i: Record<string, unknown>) => brain.execute(n, i), get: () => hRef.current, set: (p: Partial<HouseState>) => setH(x => ({ ...x, ...p })), view: setView }; return null })()}
      {step !== 'aria' && <Steps step={step} go={go} hasPlan={!!h.plan} />}
      {/* voice mode at the plan stage keeps the chat screen: the chosen plan is a card in the chat and in the rail, not a second pane */}
      {step === 'aria' && h.plan && !VOICE_ONLY ? (
        <Panes shown={panes} projects={<StepRail id={projectId} current={jStage && h.stage === '3d' ? jStage : h.stage === '3d' ? 'view3d' : h.stage === 'finish' ? (SECTIONS.find(x => !(h.done ?? []).includes(x.id))?.id ?? 'furniture') : h.plan ? 'plan' : 'needs'} pick={id => { if (!['needs', 'plan', 'rooms', 'paint', 'tiles', 'furniture', 'view3d'].includes(id)) journey?.(id); else if (jStage) journey?.(undefined) }} />}
          chat={<div className="flex h-full min-h-0 flex-col"><Aria brain={brain} say={aria} inline open={ariaOpen} setOpen={setAriaOpen} chat={getProject(projectId)?.chat} onChat={c => { saveProject(projectId, { chat: c.slice(-200) }); const l = c[c.length - 1]; if (l?.who === 'you' && !h.plan && h.family?.members.length && /plan|floor|layout|design|option|duplex|bhk|പ്ലാൻ|നില|ഡിസൈൻ|ഓപ്ഷൻ/i.test(l.text)) setDrawingSince(d => d || Date.now()) }} pending={drawingSince && (h.optionsAt ?? 0) < drawingSince ? <SketchLoader /> : undefined} /></div>}
          view={jStage && h.stage === '3d' ? <AiJourneyPane projectId={projectId} stage={jStage} plan={h.plan} plot={h.plot} onStage={s => journey?.(s)} notify={notify} spent={spentOn(h)} />
            : <ViewPane h={h} update={update} view={view} setView={setView} design={() => go('design')} quote={() => go('quote')} journey={journey ? () => journey('approvals') : undefined} />}
          picks={jStage && h.stage === '3d' ? null : h.stage ? <SelectPane h={h} update={update} view={view} setView={setView} /> : null} />
      ) : <div className={step === 'aria' ? `grid h-dvh ${h.options?.length && !VOICE_ONLY ? 'lg:grid-cols-[56px_minmax(0,1fr)_minmax(0,1.2fr)]' : h.plots?.length && !VOICE_ONLY ? 'lg:grid-cols-[56px_minmax(0,1fr)_420px]' : VOICE_ONLY && finishing ? 'lg:grid-cols-[64px_minmax(0,1fr)_minmax(0,1.15fr)]' : VOICE_ONLY ? 'lg:grid-cols-[64px_minmax(0,1fr)]' : 'lg:grid-cols-[56px_minmax(0,1fr)]'}` : ''}>
        {step === 'aria' && VOICE_ONLY && <DecisionsPanel h={h} projectId={projectId} />}
        {step === 'aria' && !VOICE_ONLY && <StepRail id={projectId} current={jStage && h.stage === '3d' ? jStage : h.stage === '3d' ? 'view3d' : h.stage === 'finish' ? (SECTIONS.find(x => !(h.done ?? []).includes(x.id))?.id ?? 'furniture') : h.plan ? 'plan' : 'needs'} pick={id => { if (!['needs', 'plan', 'rooms', 'paint', 'tiles', 'furniture', 'view3d'].includes(id)) journey?.(id); else if (jStage) journey?.(undefined) }} />}
        {step === 'aria' ? <div className="flex min-h-0 flex-col"><Aria brain={brain} say={aria} attachKey={finishing && jStage && h.stage === '3d' ? `j:${jStage}` : finishing && h.stage === '3d' ? 'see3d' : finishing ? `finish:${SECTIONS.find(y => !(h.done ?? []).includes(y.id))?.id ?? 'done'}` : VOICE_ONLY && h.plan ? `p:${h.plan.name}:${h.plan.builtUpSqft}` : VOICE_ONLY && !h.plan ? (h.options?.length ? `o:${h.optionsAt ?? h.options.map(o => o.name).join()}` : h.plots?.length ? h.plots.join() : undefined) : undefined} attach={finishing && jStage && h.stage === '3d' ? <div className="max-w-2xl"><AiJourneyPane inChat projectId={projectId} stage={jStage} plan={h.plan!} plot={h.plot} onStage={s => journey?.(s)} notify={notify} spent={spentOn(h)} /></div> : finishing && h.stage === '3d' ? <SeeIt3D view={view} setView={setView} next={journey ? () => journey('approvals') : undefined} /> : finishing ? <div className="max-w-xl"><SelectPane inChat h={h} update={update} view={view} setView={setView} /></div> : VOICE_ONLY && h.plan ? <ChosenPlan plan={h.plan} next={!h.stage || h.stage === 'plan' ? () => { update({ stage: 'finish' }); aria.current?.('My plan looks good. Let us choose paint, tiles and furniture now.') } : undefined} /> : VOICE_ONLY && !h.plan && h.options?.length ? <OptionsPanel inChat h={h} pick={i => aria.current?.(`I like option ${i + 1}, ${h.options![i].name}.`)} /> : VOICE_ONLY && !h.plan && !h.options?.length && !!h.plots?.length ? <PlotsPanel inChat h={h} pick={id => { brain.execute('choose_plot', { plot_id: id }); notify('Plot chosen. Tell Aria about your family next.', 'good') }} /> : undefined} inline open={ariaOpen} setOpen={setAriaOpen} chat={getProject(projectId)?.chat} onChat={c => saveProject(projectId, { chat: c.slice(-200) })} /></div>
          : <Aria brain={brain} inline={false} open={ariaOpen} setOpen={setAriaOpen} chat={getProject(projectId)?.chat} onChat={c => saveProject(projectId, { chat: c.slice(-200) })} />}
                {step === 'aria' && finishing && <div className="hidden min-h-0 border-l border-line lg:flex"><ViewPane h={h} update={update} view={view} setView={setView} design={() => go('design')} quote={() => go('quote')} journey={journey ? () => journey('approvals') : undefined} /></div>}
        {step === 'aria' && !VOICE_ONLY && !h.plan && !!h.options?.length && <OptionsPanel h={h} pick={i => aria.current?.(`I like option ${i + 1}, ${h.options![i].name}.`)} />}
        {step === 'aria' && !VOICE_ONLY && !h.plan && !h.options?.length && !!h.plots?.length && <PlotsPanel h={h} pick={id => { brain.execute('choose_plot', { plot_id: id }); notify('Plot chosen. Tell Aria about your family next.', 'good') }} />}
        {step === 'plot' && <PlotStep h={h} update={update} back={() => go('aria')} next={() => go('plans')} />}
        {step === 'plans' && <PlansStep h={h} update={update} back={() => go('plot')} next={() => go('design')} />}
        {step === 'design' && h.plan && <DesignStep h={h} plan={h.plan} update={update} notify={notify} quote={() => go('quote')} view={view} setView={setView} />}
        {step === 'quote' && h.plan && <QuoteStep h={h} plan={h.plan} back={() => go('design')} restart={() => { setH(freshHouse()); go('aria') }} lead={lead} setLead={setLead} />}
      </div>}
      <PlotDialog notify={notify} />
      {h.plan && <PlanViewDialog plan={h.plan} facing={h.plot.facing} />}
    </main>
  )
}

// Beside the chat, like an AI app's side panel: progress, then the home itself (plan, outside, walkthrough) as Aria builds it.

// The (up to) three plans Aria designed for this family. Picking one tells Aria; she confirms before drawing it.
// shown while Aria works on the plans: a plan sketching itself, room by room
function SketchLoader() {
  return (
    <div className="card flex max-w-md items-center gap-4 p-4" role="status">
      <svg viewBox="0 0 120 90" className="plan-draw sketch-loop h-20 w-28 shrink-0 text-ink" fill="none" stroke="currentColor" strokeLinejoin="miter">
        <rect className="pd-outer" pathLength={1} x="4" y="4" width="112" height="82" strokeWidth="4" />
        {[[4, 4, 50, 36], [54, 4, 62, 30], [4, 40, 50, 46], [54, 34, 34, 52], [88, 34, 28, 52]].map(([x, y, w, d], i) => <rect key={i} className="pd-wall" pathLength={1} style={{ '--i': i + 3 } as React.CSSProperties} x={x} y={y} width={w} height={d} strokeWidth="2" />)}
      </svg>
      <div><b className="block font-medium">Drawing your plans…</b><span className="text-sm text-ink-2">Aria is laying out the rooms for your family</span></div>
    </div>
  )
}

// the plan the customer chose: one card, ticked, in the chat and in the rail; "View large" opens it over the page
const openPlanView = () => window.dispatchEvent(new CustomEvent('ird:planview'))
function ChosenPlan({ plan, small, next }: { plan: HousePlan; small?: boolean; next?: () => void }) {
  return (
    <div className={`card overflow-hidden border-forest/30 text-ink ${small ? '' : 'max-w-xl'}`}>
      {!small && <span className="label block px-4 pt-3">Your plan</span>}
      <button onClick={openPlanView} aria-label="View your plan large" className="block w-full bg-white">
        <PlanFloors plan={plan} compact className={`pointer-events-none ${small ? 'h-28' : 'h-64'} w-full p-2 ${plan.floors === 2 ? 'grid-cols-2' : ''}`} />
      </button>
      <div className="p-3">
        <div className="flex items-start justify-between gap-2"><b className="font-medium">{plan.name}</b><Check size={16} className="shrink-0 text-good" /></div>
        <div className="mt-0.5 flex items-center justify-between gap-2">
          <p className="text-xs text-ink-2">{plan.bhk} BHK · {plan.floors === 2 ? 'two floors' : 'single floor'} · {plan.builtUpSqft.toLocaleString('en-IN')} sq.ft</p>
          <button onClick={openPlanView} className="shrink-0 text-xs font-medium text-forest hover:underline">View large →</button>
        </div>
        {next && <button onClick={next} className="btn-primary mt-3 w-full py-2">Plan looks good: choose paint, tiles & furniture <ArrowRight size={15} /></button>}
      </div>
    </div>
  )
}
function PlanViewDialog({ plan, facing }: { plan: HousePlan; facing?: string }) {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const o = () => setOpen(true), k = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    addEventListener('ird:planview', o); addEventListener('keydown', k)
    return () => { removeEventListener('ird:planview', o); removeEventListener('keydown', k) }
  }, [])
  if (!open) return null
  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-ink/40 p-4 backdrop-blur-sm" onMouseDown={e => { if (e.target === e.currentTarget) setOpen(false) }}>
      <div role="dialog" aria-modal="true" aria-label="Your plan" className="fade-up flex max-h-[92dvh] w-full max-w-6xl flex-col overflow-hidden rounded-3xl bg-paper shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-line p-5">
          <div><span className="label">Your plan · {plan.bhk} BHK · {plan.floors === 2 ? 'two floors' : 'single floor'} · {plan.builtUpSqft.toLocaleString('en-IN')} sq.ft</span><h3 className="mt-1 font-serif text-2xl">{plan.name}</h3></div>
          <button onClick={() => setOpen(false)} aria-label="Close" className="grid size-9 shrink-0 place-items-center rounded-full bg-white text-ink-2 shadow hover:text-ink"><X size={18} /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-auto bg-white p-4"><PlanFloors plan={plan} facing={facing} className={`h-[72dvh] w-full ${plan.floors === 2 ? 'grid-cols-2' : ''}`} /></div>
      </div>
    </div>, document.body
  )
}

function OptionsPanel({ h, pick, inChat }: { h: HouseState; pick: (i: number) => void; inChat?: boolean }) {
  const [big, setBig] = useState(0)
  const o = h.options!
  // in the chat: every option side by side as a card; a click on the plan opens it large
  const [zoom, setZoom] = useState<number | null>(null)
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setZoom(null) }; addEventListener('keydown', k); return () => removeEventListener('keydown', k) }, [])
  const z = zoom !== null ? o[zoom] : null
  if (inChat) return (
    <div>
      {z && createPortal(
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-ink/40 p-4 backdrop-blur-sm" onMouseDown={e => { if (e.target === e.currentTarget) setZoom(null) }}>
          <div role="dialog" aria-modal="true" aria-label={`Plan option ${zoom! + 1}`} className="fade-up flex max-h-[92dvh] w-full max-w-6xl flex-col overflow-hidden rounded-3xl bg-paper shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-line p-5">
              <div><span className="label">Option {zoom! + 1} · {z.plan.bhk} BHK · {z.plan.floors === 2 ? 'two floors' : 'single floor'} · {z.plan.builtUpSqft.toLocaleString('en-IN')} sq.ft</span><h3 className="mt-1 font-serif text-2xl">{z.name}</h3><p className="mt-1 text-sm text-ink-2">{z.why}</p></div>
              <button onClick={() => setZoom(null)} aria-label="Close" className="grid size-9 shrink-0 place-items-center rounded-full bg-white text-ink-2 shadow hover:text-ink"><X size={18} /></button>
            </div>
            <div className="min-h-0 flex-1 overflow-auto bg-white p-4"><PlanFloors plan={z.plan} facing={h.plot.facing} className={`h-[68dvh] w-full ${z.plan.floors === 2 ? 'grid-cols-2' : ''}`} /></div>
            <div className="flex items-center justify-between gap-2 border-t border-line p-4">
              <div className="flex gap-2">{o.map((_, i) => <button key={i} onClick={() => setZoom(i)} className={`rounded-full px-3 py-1.5 text-sm ${i === zoom ? 'bg-ink text-white' : 'bg-cream text-ink-2 hover:bg-sand'}`}>Option {i + 1}</button>)}</div>
              <button className="btn-primary px-5 py-2" onClick={() => { pick(zoom!); setZoom(null) }}>I like this one</button>
            </div>
          </div>
        </div>, document.body
      )}
      <span className="label">{o.length} plan option{o.length > 1 ? 's' : ''}</span>
      <ul className={`mt-3 grid gap-4 ${o.length > 1 ? 'md:grid-cols-2' : 'max-w-xl'}`}>
        {o.map((x, i) => (
          <li key={i} className="card flex flex-col overflow-hidden">
            <button onClick={() => setZoom(i)} aria-label={`See option ${i + 1} large`} className="group/plan relative block bg-white">
              <PlanFloors plan={x.plan} compact className={`pointer-events-none h-72 w-full p-3 ${x.plan.floors === 2 ? 'grid-cols-2' : ''}`} />
              <span className="absolute right-2 top-2 flex items-center gap-1 rounded-full bg-ink/80 px-2.5 py-1 text-[11px] text-white opacity-0 transition group-hover/plan:opacity-100"><Maximize2 size={12} />View large</span>
            </button>
            <div className="flex flex-1 flex-col p-3">
              <span className="text-[11px] text-ink-3">Option {i + 1} · {x.plan.bhk} BHK · {x.plan.floors === 2 ? 'two floors' : 'single floor'} · {x.plan.builtUpSqft.toLocaleString('en-IN')} sq.ft</span>
              <b className="mt-0.5 font-medium">{x.name}</b>
              <p className="mt-1 flex-1 text-xs text-ink-2">{x.why}</p>
              <button className="btn-ghost mt-3 w-full py-2" onClick={() => pick(i)}>I like this one</button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
  const cur = o[Math.min(big, o.length - 1)]
  return (
    <aside className="hidden min-h-0 flex-col border-l border-line bg-paper lg:flex">
      <div className="flex gap-2 border-b border-line p-3">
        {o.map((x, i) => (
          <button key={i} onClick={() => setBig(i)} className={`min-w-0 flex-1 rounded-xl border bg-white p-2 text-left transition ${i === big ? 'border-forest ring-2 ring-forest/25' : 'border-line hover:border-ink-3'}`}>
            <PlanFloors plan={x.plan} compact className={`pointer-events-none h-24 w-full ${x.plan.floors === 2 ? 'grid-cols-2' : ''}`} />
            <span className="mt-1 block text-[11px] text-ink-3">Option {i + 1}</span>
            <b className="block truncate text-xs font-medium">{x.name}</b>
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-4">
        <span className="label">Option {big + 1} · {cur.plan.bhk} BHK · {cur.plan.floors === 2 ? 'two floors' : 'single floor'} · {cur.plan.builtUpSqft.toLocaleString('en-IN')} sq.ft</span>
        <h3 className="mt-1 font-serif text-2xl">{cur.name}</h3>
        <p className="mt-1 text-sm text-ink-2">{cur.why}</p>
        <PlanFloors plan={cur.plan} className={`mt-3 h-[52vh] w-full ${cur.plan.floors === 2 ? 'grid-cols-2' : ''}`} />
      </div>
      <div className="flex items-center justify-between gap-2 border-t border-line p-4">
        <span className="text-xs text-ink-3">Pick one, or tell Aria what to change.</span>
        <button className="btn-primary px-4 py-2" onClick={() => pick(big)}>I like option {big + 1}</button>
      </div>
    </aside>
  )
}

// Plots for sale that Aria found, beside the chat. The customer can pick one here or tell Aria.
// Plot details open in a large dialog over the chat, not a new page
const openPlot = (id: string) => dispatchEvent(new CustomEvent('ird:plot', { detail: id }))
function PlotDialog({ notify }: { notify: (t: string, tone?: 'good' | 'bad') => void }) {
  const [id, setId] = useState<string | null>(null)
  useEffect(() => {
    const f = (e: Event) => setId((e as CustomEvent<string>).detail)
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setId(null) }
    addEventListener('ird:plot', f); addEventListener('keydown', k)
    return () => { removeEventListener('ird:plot', f); removeEventListener('keydown', k) }
  }, [])
  if (!id) return null
  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-ink/40 p-4 backdrop-blur-sm" onMouseDown={e => { if (e.target === e.currentTarget) setId(null) }}>
      <div role="dialog" aria-modal="true" aria-label="Plot details" className="fade-up relative max-h-[90dvh] w-full max-w-5xl overflow-y-auto rounded-3xl bg-paper shadow-2xl">
        <button onClick={() => setId(null)} aria-label="Close" className="sticky top-3 z-10 float-right mr-3 mt-3 grid size-9 place-items-center rounded-full bg-white text-ink-2 shadow hover:text-ink"><X size={18} /></button>
        <PlotDetail inDialog id={id} back={() => setId(null)} notify={notify} />
      </div>
    </div>, document.body
  )
}

// Left rail: an icon per step; on hover it opens over the chat into tiles. Finished steps are ticked and show what was decided.
function journeyDetail(j: Project['journey'], h: HouseState): Record<string, React.ReactNode> {
  if (!j) return {}
  const est = costOfJourney(j)?.total ?? 0
  const all = est + spentOn(h).reduce((s, l) => s + l.cost, 0) // same total as the money card
  const loan = Math.max(0, all - j.finance.savings), bank = [...BANKS].sort((a, b) => a.rate - b.rate)[0]
  const who = j.contractor ? rankContractors([...cachedCatalog('contractors'), ...j.myContractors], h.plan?.builtUpSqft ?? 1000).find(c => c.id === j.contractor) : undefined
  const b = progress(j.build), ho = HANDOVER.filter(x => j.handover.includes(x.id)).length
  const at = (s: string) => j.done.includes(s as never) || j.stage === s
  return {
    approvals: est && at('approvals') ? <p className="text-xs">Building cost <b className="text-ink">{lakh(est)}</b></p> : null,
    finance: at('finance') ? <p className="text-xs">Savings {lakh(j.finance.savings)} · loan <b className="text-ink">{lakh(loan)}</b><br />EMI <b className="text-ink">{lakh(emi(loan, bank.rate, j.finance.years))}</b>/month · {j.finance.years} yrs</p> : null,
    contractor: who ? <p className="text-xs"><b className="text-ink">{who.name}</b><br />{lakh(j.contractorDeal.agreed ?? who.quote)} · {who.months} months</p> : null,
    build: at('build') ? <p className="text-xs">{b.done}/{b.total} stages done{b.next ? ` · next: ${b.next.name}` : ''}<br /><span className="block h-1.5 mt-1 w-40 overflow-hidden rounded-full bg-cream"><span className="block h-full bg-forest" style={{ width: `${b.pct}%` }} /></span></p> : null,
    inspect: at('inspect') ? <p className="text-xs">{ho}/{HANDOVER.length} papers{ho === HANDOVER.length ? ' · house number got' : ''}</p> : null,
  }
}

function DecisionsPanel({ h, projectId }: { h: HouseState; projectId: string }) {
  const p = getProject(projectId)
  if (!p) return null
  const told = new Set(h.told ?? [])
  const ps = projectSteps(p)
  // the plot gets its own tile, ticked as soon as it is locked; then the family, then the rest
  const plotDone = !!h.land || (h.hasPlot === true && told.has('width') && told.has('depth'))
  // family and rooms are the questions asked to draw the floor plan, so they live inside the floor plan tile
  const steps = [{ id: 'plot', name: plotDone ? 'Plot locked' : 'Plot', done: plotDone }, ...ps.steps.filter(x => x.id !== 'needs').map(x => SECTIONS.some(y => y.id === x.id) ? { ...x, done: h.stage === '3d' || !!h.done?.includes(x.id) } : x)] // the three choice steps tick from the live state, not the saved copy
  const at = steps.findIndex(x => !x.done)
  const detail: Record<string, ReactNode> = {
    plot: (() => {
      // the same card as in the chat, made small
      const l = h.land ? cachedCatalog('plots').find(x => x.id === h.land!.id) : undefined
      const size = told.has('width') && told.has('depth') ? `${h.plot.widthFt} × ${h.plot.depthFt} ft${told.has('facing') ? `, ${h.plot.facing} facing` : ''}` : ''
      if (!h.land) return <>{h.hasPlot && <p>Own plot</p>}{size && <p>{size}</p>}</>
      return (
        <div className="card overflow-hidden border-forest/30 text-ink">
          {l && <PlotPhotos photos={l.photos} alt={l.place} className="h-28" />}
          <div className="p-3">
            <div className="flex items-start justify-between gap-2"><b className="font-medium">{h.land.place}</b><Check size={16} className="shrink-0 text-good" /></div>
            <p className="mt-0.5 text-xs text-ink-2">{h.land.cents} cents{l ? ` · ${l.widthFt} × ${l.depthFt} ft${l.road ? ` · ${l.road}` : ''}` : size ? ` · ${size}` : ''}</p>
            <div className="mt-1 flex items-center justify-between"><p className="font-semibold">{lakhOf(h.land.price)}</p><button onClick={() => openPlot(h.land!.id)} className="text-xs font-medium text-forest hover:underline">Details →</button></div>
          </div>
        </div>
      )
    })(),
    needs: <>
      {told.has('bedrooms') && <p>{h.plot.bedrooms} BHK{told.has('floors') && h.plot.floors ? ` · ${h.plot.floors} floor${h.plot.floors > 1 ? 's' : ''}` : ''}</p>}
      {!!h.family?.members.length && <p>Family: {h.family.members.map(m => m.who).join(', ')}</p>}
    </>,
    plan: h.plan || h.family?.members.length ? <>
      {!!h.family?.members.length && <p className="mb-2">Family: {h.family.members.map(m => m.who).join(', ')}</p>}
      {h.plan && <ChosenPlan plan={h.plan} small />}
    </> : null,
    // what was chosen in each of the three steps after the plan
    paint: h.plan && h.paint && Object.keys(h.paint).some(k => !k.includes(':')) ? <div className="text-ink">
      <div className="flex flex-wrap gap-1.5">{[...new Set(Object.entries(h.paint).filter(([k]) => !k.startsWith('finish:')).map(([, v]) => v))].map(id => { const c = paintById(id); return c && <span key={id} title={c.name} className="size-6 rounded-full border border-black/10" style={{ background: c.hex }} /> })}</div>
      <p className="mt-1.5 text-xs text-ink-2">{h.paint.outside ? `Outside ${paintById(h.paint.outside)?.name} · ` : ''}{h.paint.all ? `Inside ${paintById(h.paint.all)?.name}` : 'Room by room'}</p>
      <p className="text-xs font-semibold">{inr(paintTotal(h.plan, h.paint).total)}</p>
    </div> : null,
    tiles: h.plan && Object.keys(h.design).length ? <p className="text-xs text-ink-2">{sumOf(h.plan, h.design, true)}</p> : null,
    fittings: h.plan && Object.keys(h.design).length ? <p className="text-xs text-ink-2">{sumOf(h.plan, h.design, false)}</p> : null,
    // the steps after the 3D, from the journey saved with the project
    ...journeyDetail(p.journey, h),
    furniture: h.furniture?.length ? <p className="text-xs text-ink-2">{h.furniture.reduce((n, f) => n + f.qty, 0)} pieces · <b className="text-ink">{inr(furnitureTotal(h.furniture, cachedCatalog('furniture')))}</b></p> : null,
  }
  return (
    <nav aria-label="Your home so far" className="group relative z-30 hidden w-16 shrink-0 lg:block">
      <div className="absolute inset-y-0 left-0 flex w-16 flex-col overflow-hidden border-r border-line bg-paper transition-[width,box-shadow] duration-200 group-hover:w-80 group-hover:shadow-xl">
        <a href="#/" aria-label="Interio AI, back to your projects" className="flex h-16 shrink-0 items-center gap-3 whitespace-nowrap border-b border-line px-3.5">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-forest font-serif text-sm font-bold tracking-wide text-sand">iA</span>
          <span className="font-serif text-[17px] font-semibold opacity-0 transition-opacity duration-150 group-hover:opacity-100">Interio AI</span>
        </a>
        <ol className="flex flex-col gap-1.5 overflow-y-auto px-2 py-6">
          {steps.map((s, i) => {
            const I = STEP_ICON[s.id] ?? Check
            const d = detail[s.id]
            const has = s.id === 'plot' ? plotDone : s.id === 'needs' ? told.has('bedrooms') || !!h.family?.members.length : !!d
            return (
              <li key={s.id} title={s.name} className={`group/tile rounded-xl border border-transparent transition-colors ${i === at ? 'group-hover:border-forest/40 group-hover:bg-white' : s.done ? 'group-hover:border-line group-hover:bg-white' : ''}`}>
                <div className={`flex w-full items-center gap-3 whitespace-nowrap px-1.5 py-1.5 text-left text-sm ${has ? '' : 'cursor-default'}`}>
                  <span className={`relative grid size-9 shrink-0 place-items-center rounded-full ${i === at ? 'bg-forest text-white' : s.done ? 'bg-good/15 text-good' : 'border border-line bg-white text-ink-3'}`}>
                    <I size={15} />
                    {s.done && <span className="absolute -bottom-0.5 -right-0.5 grid size-3.5 place-items-center rounded-full bg-good text-white ring-2 ring-paper"><Check size={9} strokeWidth={3} /></span>}
                  </span>
                  <span className={`opacity-0 transition-opacity duration-150 group-hover:opacity-100 ${s.done || i === at ? 'font-medium text-ink' : 'text-ink-3'}`}>{s.name}</span>
                  {has && <ChevronDown size={15} className="ml-auto mr-1 text-ink-3 opacity-0 transition group-hover:opacity-100 group-hover/tile:rotate-180" />}
                </div>
                {has && <div className={`hidden space-y-0.5 px-3 pb-2.5 text-[13px] text-ink-2 group-hover/tile:block ${s.id === 'plot' && h.land ? 'pt-1' : 'pl-[3.6rem]'}`}>{d}</div>}
              </li>
            )
          })}
        </ol>
      </div>
    </nav>
  )
}

function PlotsPanel({ h, pick, inChat }: { h: HouseState; pick: (id: string) => void; inChat?: boolean }) {
  const all = cachedCatalog('plots')
  const shown = (h.land ? [h.land.id] : h.plots ?? []).map(id => all.find(l => l.id === id)).filter((l): l is NonNullable<typeof l> => !!l) // once a plot is chosen, only that one
  return (
    <aside className={inChat ? '' : 'hidden min-h-0 flex-col overflow-y-auto border-l border-line bg-paper p-4 lg:flex'}>
      <span className="label">{h.land ? 'Your plot' : 'Plots for sale'}</span>
      <ul className={inChat ? 'mt-3 grid gap-3 sm:grid-cols-2' : 'mt-3 space-y-3'}>
        {shown.map(l => {
          const on = h.land?.id === l.id
          return (
            <li key={l.id} className={`card overflow-hidden ${on ? 'border-forest ring-2 ring-forest/30' : ''}`}>
              <PlotPhotos photos={l.photos} alt={l.place} className="h-40" />
              <div className="p-4"><div className="flex items-start justify-between gap-2"><b className="font-medium">{l.place}</b>{on && <Check size={18} className="text-good" />}</div>
              <p className="mt-1 text-sm text-ink-2">{l.cents} cents · {l.widthFt} × {l.depthFt} ft{l.road ? ` · ${l.road}` : ''}</p>
              <p className="mt-1 text-lg font-semibold">{lakhOf(landPrice(l))} <span className="text-xs font-normal text-ink-3">({lakhOf(l.pricePerCent)}/cent)</span></p>
              {l.note && <p className="mt-1 text-xs text-ink-3">{l.note}</p>}
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-ink-2">{l.rating !== undefined && <span>★ {l.rating}</span>}<DemandBadge l={l} /><span>{l.bids?.length ?? 0} bids</span><button onClick={() => openPlot(l.id)} className="ml-auto font-medium text-forest hover:underline">Details →</button></div>
              {!on && <button onClick={() => pick(l.id)} className="btn-ghost mt-3 w-full py-2">Choose this plot</button>}
              </div>
            </li>
          )
        })}
      </ul>
      <p className="mt-3 text-xs text-ink-3">Listed by the showroom. Visit the plot and check the papers before paying anything.</p>
    </aside>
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
  const set = (p: Partial<Plot>) => update({ plot: { ...h.plot, ...p }, plan: null, told: [...new Set([...(h.told ?? []), 'width', 'depth', 'floors', 'bedrooms', 'facing'] as const)] })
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

// Dev only: skip the chat and jump to a step with sample answers filled in
const DEBUG_FAMILY: HouseState['family'] = { members: [{ who: 'Me and my wife', room: 'own', floor: 'any' }, { who: 'Father', room: 'own', floor: 'ground', needs: 'bathroom close by' }, { who: 'Two kids', room: 'shared', floor: 'first' }], floors: null, extra_rooms: ['pooja'] }
function DebugJump({ set }: { set: (h: HouseState) => void }) {
  const [open, setOpen] = useState(false)
  const base = (): HouseState => ({ plot: { widthFt: 45, depthFt: 70, facing: 'East', bedrooms: 3 }, budget: 600000, style: 'modern', plan: null, design: {}, told: ['width', 'depth', 'facing'], hasPlot: true, family: DEBUG_FAMILY })
  const jumps: [string, () => HouseState][] = [
    ['1 · Start (no plot)', () => ({ ...base(), told: [], hasPlot: undefined, family: undefined })],
    ['2 · Plot done, ask family', () => ({ ...base(), family: undefined })],
    ['3 · Three plan options', () => { const h = base(); return { ...h, options: autoOptions(h) } }],
    ['4 · Plan drawn', () => { const h = base(); return { ...h, plan: autoOptions(h)[0]?.plan ?? null } }],
    ['5 · Paint & furniture', () => { const h = base(); return { ...h, plan: autoOptions(h)[0]?.plan ?? null, stage: 'finish' } }],
    ['6 · 3D view', () => { const h = base(); const items = cachedCatalog('furniture'), cats = cachedCatalog('categories'); const one = (room: string) => items.find(f => f.model && cats.find(c => c.id === f.category)?.room === room)
      return { ...h, plan: autoOptions(h)[0]?.plan ?? null, stage: '3d', paint: { all: 'sand' }, furniture: ['living', 'living', 'bedroom', 'dining'].map(one).filter(Boolean).map(f => ({ id: f!.id, qty: 1 })) } }],
  ]
  return (
    <div className="fixed bottom-3 left-3 z-50">
      {open && <div className="mb-2 w-56 rounded-xl border border-line bg-white p-1 text-sm shadow-lg">
        {jumps.map(([label, make]) => <button key={label} onClick={() => { set(make()); setOpen(false) }} className="block w-full rounded-lg px-3 py-2 text-left hover:bg-cream">{label}</button>)}
      </div>}
      <button onClick={() => setOpen(!open)} title="Debug: jump to a step" className="grid size-10 place-items-center rounded-full bg-ink text-lg text-white shadow-lg">🐞</button>
    </div>
  )
}

// Wall colours: one for the whole house, then change any room
function PaintPicker({ h, set }: { h: HouseState; set: (p: Record<string, string>) => void }) {
  const [room, setRoom] = useState('all')
  const [brand, setBrand] = useState('All')
  const [wall, setWall] = useState<WallEdge | ''>('') // one wall of the room, or '' for all its walls
  const rooms = (h.plan?.rooms ?? []).filter(r => !['passage', 'stairs', 'parking', 'sitout', 'terrace', 'balcony'].includes(r.type))
  const one = room !== 'all' && room !== 'outside', key = wall && one ? `wall:${room}:${wall}` : room
  const cur = wall && one ? wallPaint(h.paint, room, wall)?.id : h.paint?.[key] ?? (!one ? undefined : h.paint?.all)
  const fin = finishOf(h.paint, room)
  const brands = ['All', ...new Set(paints().map(brandOf))]
  const shown = paints().filter(p => brand === 'All' || brandOf(p) === brand)
  const pick = (id: string) => set({ ...h.paint, [key]: id })
  const pickRoom = (id: string) => { setRoom(id); setWall(''); setCam({ focus: id === 'all' || id === 'outside' ? null : id, zoom: 1 }) }
  const focus = useCam().focus
  useEffect(() => { if (focus && rooms.some(r => r.id === focus)) setRoom(focus) }, [focus]) // a room clicked in the 3D view
  // a wall clicked in the 3D view
  useEffect(() => { const f = (e: Event) => { const d = (e as CustomEvent<{ room: string; wall: WallEdge }>).detail; setRoom(d.room); setWall(d.wall) }; addEventListener('ird:wallpick', f); return () => removeEventListener('ird:wallpick', f) }, [])
  const seg = (on: boolean) => `rounded-full px-3 py-1 text-xs font-medium transition ${on ? 'bg-forest text-white shadow-sm' : 'text-ink-2 hover:bg-white'}`
  return (
    <div className="h-full overflow-auto p-4">
      {h.plan && h.paint && Object.keys(h.paint).length > 0 && <p className="mb-3 rounded-xl bg-cream px-3 py-2 text-sm">Paint for your home: <b>{inr(paintTotal(h.plan, h.paint).total)}</b> <span className="text-ink-3">(walls, 2 coats with primer and labour)</span></p>}
      <p className="label">Paint for</p><p className="mt-1 text-xs text-ink-3">Pick the outside colour, one colour for all rooms inside, then change any room you like.</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {[{ id: 'outside', name: 'Outside walls' }, { id: 'all', name: 'Inside: all rooms' }, ...rooms].map(r => {
          const c = paintById(h.paint?.[r.id] ?? (r.id === 'outside' ? undefined : h.paint?.all)), own = EDGES.map(e => wallPaint(h.paint, r.id, e)).filter(Boolean), a = own[0]
          return <button key={r.id} onClick={() => pickRoom(r.id)} className={`chip flex items-center gap-1.5 ${room === r.id ? 'border-forest bg-forest text-white' : ''}`}>{c && <span className="size-3 rounded-full border border-black/10" style={{ background: a ? `linear-gradient(90deg, ${c.hex} 50%, ${a.hex} 50%)` : c.hex }} />}{r.name}</button>
        })}
      </div>
      {/* how this paint looks: walls (or one feature wall) and the finish */}
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        {one && <div className="flex rounded-full border border-line bg-cream p-0.5">
          <button onClick={() => setWall('')} className={seg(!wall)}>All walls</button>
          {EDGES.map(e => { const c = wallPaint(h.paint, room, e); return <button key={e} onClick={() => setWall(e)} className={`${seg(wall === e)} flex items-center gap-1`}>{c && <span className="size-2.5 rounded-full border border-black/10" style={{ background: c.hex }} />}{e[0].toUpperCase() + e.slice(1)}</button> })}
        </div>}
        <div className="flex items-center gap-1.5"><span className="text-xs text-ink-3">Finish</span>
          <div className="flex rounded-full border border-line bg-cream p-0.5">
            {(Object.keys(FINISHES) as Finish[]).map(f => <button key={f} title={FINISHES[f].note} onClick={() => set({ ...h.paint, [`finish:${room}`]: f })} className={seg(fin === f)}>{FINISHES[f].name}{f !== 'matte' && <span className="opacity-70"> +{Math.round((FINISHES[f].x - 1) * 100)}%</span>}</button>)}
          </div>
        </div>
        {wall && one && wallPaint(h.paint, room, wall) && <button onClick={() => { const p = { ...h.paint }; delete p[`wall:${room}:${wall}`]; if (wall === 'back') delete p[`accent:${room}`]; set(p) }} className="text-xs text-ink-3 underline">Same as the room</button>}
      </div>
      {wall && one && <p className="mt-2 text-xs text-ink-3">Front is the road side of the house. Each wall shows in its own colour in the 3D view.</p>}
      <div className="mt-4 flex flex-wrap gap-1.5">
        {brands.map(b => <button key={b} onClick={() => setBrand(b)} className={`chip text-xs ${brand === b ? 'border-forest bg-forest text-white' : ''}`}>{b}</button>)}
      </div>
      <div className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(120px,1fr))] gap-3">
        {shown.map(p => (
          <button key={p.id} onClick={() => pick(p.id)} className={`flex flex-col justify-start overflow-hidden rounded-xl border text-left transition hover:shadow-md ${cur === p.id ? 'border-forest ring-2 ring-forest' : 'border-line'}`}>
            <span className="block h-16 w-full shrink-0" style={{ background: p.hex }} />
            <span className="block p-2 text-sm"><b className="block font-medium">{p.name}</b><span className="block text-xs text-ink-3">{p.brand}</span><span className="text-xs"><b>₹{p.rate}</b>/sq.ft{h.plan && room === 'outside' ? ` · ${inr(paintTotal(h.plan, { outside: p.id }).outside)} outside` : h.plan && one && !wall ? ` · ${inr(Math.round(p.rate * (paintTotal(h.plan, { [room]: p.id }).rooms.find(x => x.room.id === room)?.sqft ?? 0)))} here` : h.plan && !one ? ` · ${inr(paintTotal(h.plan, { all: p.id }).total)} all rooms` : ''}</span></span>
          </button>
        ))}
        {/* any shade: a colour picker; the dealer mixes it to match */}
        <label className={`relative flex cursor-pointer flex-col justify-start overflow-hidden rounded-xl border text-left transition hover:shadow-md ${isCustom(cur) ? 'border-forest ring-2 ring-forest' : 'border-dashed border-line'}`}>
          <span className="block h-16 w-full shrink-0" style={{ background: isCustom(cur) ? cur : 'conic-gradient(from 0deg, #e57373, #ffd54f, #81c784, #64b5f6, #ba68c8, #e57373)' }} />
          <span className="block p-2 text-sm"><b className="block font-medium">{isCustom(cur) ? cur!.toUpperCase() : 'Any colour'}</b><span className="block text-xs text-ink-3">Pick your own shade, mixed to match</span><span className="text-xs"><b>₹22</b>/sq.ft</span></span>
          <input type="color" value={isCustom(cur) ? cur : '#c9a27e'} onChange={e => pick(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" aria-label="Pick any colour" />
        </label>
      </div>
    </div>
  )
}

/* ---------- Four panes after the plan: projects drawer | chat | the home | selections ---------- */
// Remembered pane width with a drag handle between panes
function useWidth(key: string, initial: number): [number, (w: number) => void] {
  const [w, setW] = useState(() => Number(localStorage.getItem(`ird:w:${key}`)) || initial)
  return [w, (n: number) => { setW(n); localStorage.setItem(`ird:w:${key}`, String(Math.round(n))) }]
}
// Drag bar between panes. Reports the total distance since the drag began, so the pane follows the mouse exactly.
// A full-screen shield stops the 3D canvas (and Safari text selection) from stealing the mouse mid-drag.
function Handle({ onDrag }: { onDrag: (dx: number, start: boolean) => void }) {
  return <div role="separator" aria-orientation="vertical" title="Drag to resize" className="group relative z-10 w-1.5 shrink-0 cursor-col-resize touch-none select-none bg-line/60 transition hover:bg-forest/40"
    onPointerDown={e => {
      e.preventDefault(); const x0 = e.clientX; onDrag(0, true)
      const shield = document.createElement('div'); shield.style.cssText = 'position:fixed;inset:0;z-index:9999;cursor:col-resize;-webkit-user-select:none;user-select:none'
      document.body.appendChild(shield)
      const move = (m: PointerEvent) => { m.preventDefault(); onDrag(m.clientX - x0, false) }
      const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); shield.remove() }
      addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up)
    }}><span className="absolute inset-y-0 -left-2 -right-2" /></div>
}
function Panes({ shown: on, projects, chat, view, picks }: { shown: Record<PaneId, boolean>; projects: ReactNode; chat: ReactNode; view: ReactNode; picks: ReactNode }) {
  // full screen: the 3D view fills the screen with the options beside it (chat keeps running, hidden)
  const max = useCam().max
  const shown = max ? { ...on, view: true, picks: true } : on
  const [mini, setMini] = useState(false)
  // is a live voice call running? (the Talk live button turns into an end-call control)
  const [live, setLive] = useState(false)
  useEffect(() => { if (!max) return; const t = setInterval(() => setLive(!!document.querySelector('[aria-label="End live call"]')), 800); return () => clearInterval(t) }, [max])
  const [chatW, setChatW] = useWidth('chat', 420)
  const [pickW, setPickW] = useWidth('picks', 400)
  const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))
  const start = useRef({ chat: chatW, pick: pickW })
  return (
    <div className={`flex min-h-0 flex-col lg:flex-row ${max ? 'fixed inset-0 z-50 h-dvh bg-paper' : 'h-dvh'}`}>
      {!max && projects}
      {shown.chat && <div className={max ? `fixed bottom-20 left-6 z-[60] flex h-[min(520px,70dvh)] w-[380px] flex-col overflow-hidden rounded-2xl border border-line bg-paper shadow-2xl ${mini ? 'hidden' : ''}` : `flex min-h-0 flex-1 flex-col ${shown.view || (picks && shown.picks) ? 'lg:flex-none' : ''}`}>
        {max && <button onClick={() => setMini(true)} title="Hide chat" aria-label="Hide chat" className="absolute right-2 top-2 z-10 rounded-full bg-white/90 p-1 text-ink-2 shadow-sm hover:bg-cream"><Minimize2 size={14} /></button>}
        <div className="h-full min-h-0 lg:w-[var(--w)]" style={{ ['--w' as string]: max ? '100%' : shown.view || (picks && shown.picks) ? `${chatW}px` : '100%' }}>{chat}</div></div>}
      {max && shown.chat && mini && <button onClick={() => setMini(false)} className="fixed bottom-20 left-6 z-[60] flex items-center gap-2 rounded-full bg-forest py-2 pl-2 pr-4 text-sm text-white shadow-2xl">
        <span className="relative grid size-8 place-items-center rounded-full bg-[conic-gradient(from_200deg,#7fb8a4,#e8d2a6,#2f5d50,#7fb8a4)]">{live && <span className="absolute inset-0 animate-ping rounded-full bg-white/40" />}</span>
        {live ? 'Aria · live call on' : 'Chat with Aria'}</button>}
      {shown.chat && shown.view && !max && <div className="hidden lg:contents"><Handle onDrag={(dx, s0) => { if (s0) start.current.chat = chatW; else setChatW(clamp(start.current.chat + dx, 300, 760)) }} /></div>}
      {shown.view && <div className="hidden min-h-0 min-w-[320px] flex-1 overflow-hidden lg:flex">{view}</div>}
      {picks && shown.picks && <>{(shown.view || shown.chat) && <div className="hidden lg:contents"><Handle onDrag={(dx, s0) => { if (s0) start.current.pick = pickW; else setPickW(clamp(start.current.pick - dx, 300, 720)) }} /></div>}
        <div className={`hidden lg:block ${shown.view ? 'shrink-0' : 'flex-1'}`} style={shown.view ? { width: pickW } : undefined}>{picks}</div></>}
    </div>
  )
}

// The home itself: floor plan, a live 3D top view while choosing, and the outside once finished
function ViewPane({ h, update, view, setView, design, quote, journey }: { h: HouseState; update: (p: Partial<HouseState>) => void; view: HouseView; setView: (v: HouseView) => void; design: () => void; quote: () => void; journey?: () => void }) {
  const plan = h.plan!
  const tabs = ([['plan', 'Floor plan', LayoutGrid], ...(WEBGL && h.stage ? [['top', '3D top view', Box]] : []), ...(WEBGL && h.stage === '3d' ? [['outside', 'Outside', Building2], ['walk', 'Walk inside', Footprints]] : [])] as [HouseView, string, typeof Box][])
  const v = tabs.some(t => t[0] === view) ? view : h.stage && WEBGL ? 'top' : 'plan'
  const designed = Object.keys(h.design).length > 0, totals = houseTotals(plan, h.design, h.budget)
  const furn = furnitureTotal(h.furniture ?? [], cachedCatalog('furniture')), paintCost = h.paint && Object.keys(h.paint).length ? paintTotal(plan, h.paint).total : 0
  const box = useRef<HTMLElement>(null)
  // maximise in the page (works in Safari, and Aria can do it by voice); Esc closes it
  const full = useCam().max
  useEffect(() => { if (!full) return; const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setCam({ max: false }) }; addEventListener('keydown', k); return () => removeEventListener('keydown', k) }, [full])
  const toggleFull = () => setCam({ max: !full })
  return (
    <section ref={box} className="flex min-h-0 w-full flex-col bg-paper">
      <div className="flex h-16 min-w-0 shrink-0 items-center justify-between gap-2 border-b border-line px-4">{/* same height as the chat header */}
        <div className="flex min-w-0 gap-1 overflow-x-auto rounded-full border border-line bg-cream p-1" role="tablist" aria-label="View">{/* a segmented switch: the track shows the choices that are not picked */}
          {tabs.map(([id, label, I]) => <button key={id} role="tab" aria-selected={v === id} onClick={() => setView(id)} className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-medium transition ${v === id ? 'bg-forest text-white shadow-sm' : 'text-ink-2 hover:bg-white hover:text-ink'}`}><I size={14} />{label}</button>)}
        </div>
        <span className="flex shrink-0 items-center gap-2">
          <button onClick={toggleFull} title={full ? 'Exit full screen (Esc)' : 'Full screen'} aria-label={full ? 'Exit full screen' : 'Full screen'} className="shrink-0 rounded-lg p-1.5 text-ink-2 hover:bg-white">{full ? <Minimize2 size={16} /> : <Maximize2 size={16} />}</button></span>
      </div>
      <div className="m-3 min-h-0 flex-1 overflow-hidden rounded-2xl border border-line bg-white">
        {v === 'top' ? <RenderBoundary><Suspense fallback={<div className="skeleton h-full w-full" />}><HouseTop3D plan={plan} design={h.design} paint={h.paint} picks={h.furniture} items={cachedCatalog('furniture')} cats={cachedCatalog('categories')} /></Suspense></RenderBoundary>
          : v === 'walk' ? <RenderBoundary><Suspense fallback={<div className="skeleton h-full w-full" />}><HouseWalk3D plan={plan} design={h.design} budget={h.budget} paint={h.paint} picks={h.furniture} items={cachedCatalog('furniture')} cats={cachedCatalog('categories')} onChange={(g, c, id) => { const d = { ...h.design, [g]: { ...h.design[g] } }; if (id) d[g]![c] = id; else delete d[g]![c]; update({ design: d }) }} /></Suspense></RenderBoundary>
          : v === 'outside' ? <RenderBoundary><Suspense fallback={<div className="skeleton h-full w-full" />}><HouseExterior3D plan={plan} plot={h.plot} design={h.design} paint={mainPaint(plan, h.paint)?.hex} rooms={id => paintFor(h.paint, id)?.hex} /></Suspense></RenderBoundary>
          : <PlanFloors plan={plan} className={`h-full w-full overflow-auto p-4 ${plan.floors === 2 ? 'grid-cols-2' : ''}`} />}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 pb-3 text-sm text-ink-2">
        {paintCost > 0 && <span>Paint <b className="text-ink">{inr(paintCost)}</b></span>}
        {designed && <span>Tiles & fittings <b className={totals.over ? 'text-bad' : 'text-ink'}>{inr(totals.total)}</b></span>}
        {furn > 0 && <span>Furniture <b className="text-ink">{inr(furn)}</b></span>}
        <span className="ml-auto flex flex-wrap justify-end gap-2 [&_button]:whitespace-nowrap">
          {!h.stage && <button className="btn-primary px-4 py-2" onClick={() => { update({ stage: 'finish' }); setView('top') }}>Plan looks good: choose paint, tiles & furniture <ArrowRight size={15} /></button>}
          {h.stage === '3d' && <>
            {journey && !VOICE_ONLY && <button className="btn-primary px-4 py-2" onClick={journey}>Next: loan & approvals <ArrowRight size={15} /></button>}</>}{/* with the chat, its card has this button */}
        </span>
      </div>
    </section>
  )
}

// The last design step, like the others: the finished home on the right, and here the ways to look at it and the way on
function SeeIt3D({ view, setView, next }: { view: HouseView; setView: (v: HouseView) => void; next?: () => void }) {
  const ways: [HouseView, string, string, typeof Box][] = [['outside', 'Outside', 'From the street, with the outside paint', Building2], ['walk', 'Walk inside', 'Room by room at eye level', Footprints], ['top', 'Top view', 'Every room from above, with everything in place', Box]]
  return (
    <div className="max-w-xl space-y-2">
      {ways.map(([id, name, about, I]) => (
        <button key={id} onClick={() => setView(id)} className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition ${view === id ? 'border-forest bg-forest/5 ring-1 ring-forest' : 'border-line bg-white hover:bg-cream'}`}>
          <span className={`grid size-9 shrink-0 place-items-center rounded-full ${view === id ? 'bg-forest text-white' : 'bg-cream text-ink-2'}`}><I size={16} /></span>
          <span className="min-w-0"><b className="block text-sm font-medium">{name}</b><span className="block text-xs text-ink-3">{about}</span></span>
        </button>
      ))}
      {next && <div className="flex justify-end pt-1"><button className="btn-primary px-4 py-2" onClick={next}>Looks good, next: estimate <ArrowRight size={15} /></button></div>}
    </div>
  )
}

// Selections, one step at a time: paint, then tiles, then fittings, then furniture. Finished steps stay, folded, with what was chosen.
const SECTIONS = [
  { id: 'paint', name: 'Wall paint', icon: Paintbrush },
  { id: 'tiles', name: 'Tiles', icon: Grid3x3 },
  { id: 'fittings', name: 'Fittings', icon: ShowerHead },
  { id: 'furniture', name: 'Furniture', icon: Sofa },
] as const
function SelectPane({ h, update, view, setView, inChat }: { h: HouseState; update: (p: Partial<HouseState>) => void; view: HouseView; setView: (v: HouseView) => void; inChat?: boolean }) {
  const plan = h.plan!, done = h.done ?? []
  const firstOpen = SECTIONS.find(x => !done.includes(x.id))?.id ?? 'furniture'
  const [open, setOpen] = useState<string>(firstOpen)
  useEffect(() => { if (view === 'paint' || view === 'furniture') setOpen(view) }, [view]) // Aria opened one
  // Aria (or the 3D view) touched a tile or a fitting: show that step's card, even if the other one is the current step
  const [fit, setFit] = useState<{ g: Group; c: Category; room?: string; at: number } | null>(null)
  useEffect(() => { const f = (e: Event) => { const d = (e as CustomEvent<{ g: Group; c: Category; room?: string }>).detail; setFit({ ...d, at: Date.now() }); setOpen(isTile(d.c) ? 'tiles' : 'fittings') }; addEventListener('ird:fitpick', f); return () => removeEventListener('ird:fitpick', f) }, [])
  useEffect(() => setFit(null), [done.join()])
  const current = fit ? (isTile(fit.c) ? 'tiles' : 'fittings') : (SECTIONS.find(y => !done.includes(y.id))?.id ?? 'furniture')
  const unlocked = (i: number) => i === 0 || done.includes(SECTIONS[i - 1].id)
  const summary: Record<string, string> = {
    paint: h.paint && Object.keys(h.paint).length ? `${h.paint.outside ? `Outside ${paintById(h.paint!.outside)?.name} · ` : ''}Inside ${paintById(h.paint!.all)?.name ?? 'room by room'} · ${inr(paintTotal(plan, h.paint).total)}` : 'Not chosen yet',
    tiles: sumOf(plan, h.design, true), fittings: sumOf(plan, h.design, false),
    furniture: h.furniture?.length ? `${h.furniture.reduce((n, f) => n + f.qty, 0)} pieces · ${inr(furnitureTotal(h.furniture, cachedCatalog('furniture')))}` : 'Not chosen yet',
  }
  const finish = (id: string, i: number) => {
    const nd = [...new Set([...done, id])]
    const next = SECTIONS[i + 1]
    update({ done: nd, ...(next ? {} : { stage: '3d' as const }) })
    if (next) setOpen(next.id); else setView('outside')
  }
  return (
    <aside className={inChat ? 'flex flex-col bg-paper' : "flex h-full min-h-0 flex-col overflow-y-auto border-l border-line bg-paper"}>
      {!inChat && <p className="px-4 pt-4 label">Choose for your home</p>}
      <div className={inChat ? '' : 'space-y-2 p-3'}>
        {/* in the chat: only the step being chosen now, as its own card; the next one comes as a new card */}
        {(inChat ? SECTIONS.filter(x => x.id === current) : SECTIONS).map(x => {
          const i = SECTIONS.indexOf(x)
          const isOpen = inChat || (open === x.id && unlocked(i)), ok = done.includes(x.id), I = x.icon
          return (
            <div key={x.id} className={inChat ? '' : `overflow-hidden rounded-2xl border bg-white ${isOpen ? 'border-forest/40 shadow-sm' : 'border-line'}`}>
              {!inChat && <button disabled={!unlocked(i)} onClick={() => setOpen(isOpen ? '' : x.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left disabled:opacity-50">
                <span className={`grid size-8 shrink-0 place-items-center rounded-full ${ok ? 'bg-good text-white' : isOpen ? 'bg-forest text-white' : 'bg-cream text-ink-2'}`}>{ok ? <Check size={15} /> : unlocked(i) ? <I size={15} /> : <Lock size={14} />}</span>
                <span className="min-w-0 flex-1"><b className="block text-sm font-medium">{i + 1}. {x.name}</b><span className="block truncate text-xs text-ink-3">{unlocked(i) ? summary[x.id] : `After ${SECTIONS[i - 1].name.toLowerCase()}`}</span></span>
                {unlocked(i) && <ChevronDown size={16} className={`shrink-0 text-ink-3 transition ${isOpen ? 'rotate-180' : ''}`} />}
              </button>}
              {isOpen && <div className={inChat ? '' : 'border-t border-line'}>
                <div className={x.id === 'furniture' ? 'h-[460px]' : ''}>
                  {x.id === 'paint' ? <PaintPicker h={h} set={paint => update({ paint })} />
                    : x.id === 'tiles' || x.id === 'fittings' ? <TilesPicker key={x.id} mode={x.id} h={h} update={update} start={fit && (isTile(fit.c) === (x.id === 'tiles')) ? fit : undefined} />
                    : <FurniturePicker picks={h.furniture} set={furniture => update({ furniture })} highlight={h.furnitureShown} rooms={plan.rooms} />}
                </div>
                <div className="flex justify-end border-t border-line p-3"><button className="btn-primary px-4 py-2" onClick={() => finish(x.id, i)}>{SECTIONS[i + 1] ? <>Done, next: {SECTIONS[i + 1].name.toLowerCase()}</> : <>Done: see my home</>} <ArrowRight size={15} /></button></div>
              </div>}
            </div>
          )
        })}
      </div>
    </aside>
  )
}

// Tiles and fittings by area: pick one product for each slot; shows its cost for this home
// tiles (floor and wall, how they are laid) and fittings (taps, toilets, basins, showers) are two steps; a fitting clicked in 3D opens its own step's card
const TILE_CATS: Category[] = ['floorTile', 'wallTile']
const isTile = (c: Category) => TILE_CATS.includes(c)
// Everything chosen so far with its cost, for the money step's cart: the plot, then paint, tiles, fittings and furniture
function spentOn(h: HouseState): { id: string; name: string; cost: number; about?: string }[] {
  const plan = h.plan, ls = plan ? houseLines(plan, h.design) : []
  const tiles = ls.filter(l => isTile(l.category)), fit = ls.filter(l => !isTile(l.category))
  const sum = (x: typeof ls) => x.reduce((s, l) => s + l.cost, 0)
  return [
    ...(h.land?.price ? [{ id: 'plot', name: 'Plot', cost: h.land.price, about: `${h.land.place} · ${h.land.cents} cents` }] : []),
    { id: 'paint', name: 'Wall paint', cost: plan && h.paint && Object.keys(h.paint).length ? paintTotal(plan, h.paint).total : 0, about: 'Inside and outside walls' },
    { id: 'tiles', name: 'Tiles', cost: sum(tiles), about: `${tiles.length} chosen · floors and walls` },
    { id: 'fittings', name: 'Fittings', cost: sum(fit), about: `${fit.length} chosen · taps, toilets, basins, showers` },
    { id: 'furniture', name: 'Furniture', cost: furnitureTotal(h.furniture ?? [], cachedCatalog('furniture')), about: `${(h.furniture ?? []).reduce((n, f) => n + f.qty, 0)} pieces` },
  ]
}
function sumOf(plan: HousePlan, design: HouseState['design'], tiles: boolean) {
  const ls = houseLines(plan, design).filter(l => isTile(l.category) === tiles)
  return ls.length ? `${ls.length} chosen · ${inr(ls.reduce((s, l) => s + l.cost, 0))}` : 'Not chosen yet'
}
function TilesPicker({ h, update, mode, start }: { h: HouseState; update: (p: Partial<HouseState>) => void; mode: 'tiles' | 'fittings'; start?: { g: Group; c: Category; room?: string; at: number } }) {
  const plan = h.plan!
  const [g, setG] = useState<Group>(start?.g ?? (mode === 'fittings' ? 'bath' : 'living'))
  const [room, setRoom] = useState<string>(start?.room ?? '') // '' = every room in this group
  const [wall, setWall] = useState<WallEdge | ''>('') // one wall's own wall tile (kitchen and bathrooms, one room)
  const rooms = plan.rooms.filter(r => groupOf(r.type) === g)
  // the 3D view and this card follow each other: a room or wall clicked there opens here, a room picked here zooms there
  const focus = useCam().focus
  useEffect(() => { const r = focus ? plan.rooms.find(x => x.id === focus) : undefined; if (r) { setG(groupOf(r.type)); setRoom(r.id) } }, [focus, plan])
  useEffect(() => { const f = (e: Event) => { const d = (e as CustomEvent<{ room: string; wall: WallEdge }>).detail, r = plan.rooms.find(x => x.id === d.room); if (r) { setG(groupOf(r.type)); setRoom(r.id); setWall(d.wall) } }; addEventListener('ird:wallpick', f); return () => removeEventListener('ird:wallpick', f) }, [plan])
  // a fitting, floor or wall tile clicked in the 3D view: open its row here and bring it into sight
  const [lit, setLit] = useState<Category | ''>('')
  // opened by Aria's pick: the event fired before this card existed, so go to that area/room and light the row now
  useEffect(() => { if (!start) return; setG(start.g); setRoom(start.room ?? ''); setLit(start.c); const t1 = setTimeout(() => document.getElementById(`tile-row-${start.c}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 80), t2 = setTimeout(() => setLit(''), 2200); return () => { clearTimeout(t1); clearTimeout(t2) } }, [start?.at])
  useEffect(() => { const f = (e: Event) => { const d = (e as CustomEvent<{ g: Group; c: Category; room?: string }>).detail; if (isTile(d.c) !== (mode === 'tiles')) return; setG(d.g); if (d.room) setRoom(d.room); setLit(d.c); setTimeout(() => document.getElementById(`tile-row-${d.c}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 80); setTimeout(() => setLit(''), 2200) }; addEventListener('ird:fitpick', f); return () => removeEventListener('ird:fitpick', f) }, [mode])
  const k = room || g, opts = h.design.opts ?? {}
  const wallKey = room && wall ? `wall:${room}:${wall}` : ''
  const opt = (name: string) => opts[`${name}:${k}`] ?? (room ? opts[`${name}:${g}`] : undefined)
  const setOpt = (key: string, v: string | null) => { const o = { ...opts }; if (v) o[key] = v; else delete o[key]; update({ design: { ...h.design, opts: o } }) }
  const cur = (c: Category) => c === 'wallTile' && wallKey && opts[wallKey] ? opts[wallKey] : room ? h.design.byRoom?.[room]?.[c] ?? h.design[g]?.[c] : h.design[g]?.[c]
  const set = (c: Category, id: string | null) => {
    if (c === 'wallTile' && wallKey) { setOpt(wallKey, id); return }
    if (room) {
      const by = { ...h.design.byRoom, [room]: { ...h.design.byRoom?.[room] } }
      if (id) by[room]![c] = id; else delete by[room]![c]
      update({ design: { ...h.design, byRoom: by } })
    } else { const d = { ...h.design, [g]: { ...h.design[g] } }; if (id) d[g]![c] = id; else delete d[g]![c]; update({ design: d }) }
  }
  const groups = GROUPS.filter(x => mode === 'tiles' || x.cats.some(c => !isTile(c)))
  const n = room ? needOf(rooms.filter(r => r.id === room)) : needs(plan, g), group = GROUPS.find(x => x.id === g)!
  const cats = group.cats.filter(c => isTile(c) === (mode === 'tiles'))
  const label = g === 'bath' ? 'All bathrooms' : g === 'kitchen' ? 'Kitchen' : 'All rooms'
  return (
    <div className="p-3">
      <div className="flex flex-wrap gap-1.5">{groups.map(x => <button key={x.id} onClick={() => { setG(x.id); setRoom(''); setWall(''); setCam({ focus: null, zoom: 1 }) }} className={`chip ${g === x.id ? 'border-forest bg-forest text-white' : ''}`}>{x.name}</button>)}</div>
      {rooms.length > 1 && <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs"><span className="text-ink-3">For:</span>
        {[{ id: '', name: label }, ...rooms].map(r => <button key={r.id} onClick={() => { setRoom(r.id); setWall(''); setCam({ focus: r.id || null, zoom: 1 }) }} className={`rounded-full border px-2.5 py-1 ${room === r.id ? 'border-forest bg-forest/10 text-ink' : 'border-line text-ink-2 hover:bg-cream'}`}>{r.name}{r.id && h.design.byRoom?.[r.id] && Object.keys(h.design.byRoom[r.id]!).length ? ' •' : ''}</button>)}
      </div>}
      {cats.map(c => (
        <div key={c} id={`tile-row-${c}`} className={`mt-4 rounded-xl transition-colors duration-500 ${lit === c ? '-mx-2 bg-brass/10 px-2 py-1' : ''}`}>
          <p className="text-xs font-medium text-ink-2">{catName(c)}{c === 'wallTile' && wallKey ? <span className="ml-1 text-brass">· {wall} wall only</span> : room && h.design.byRoom?.[room]?.[c] ? <span className="ml-1 text-brass">· own choice</span> : null}</p>
          {c === 'wallTile' && room && <div className="mt-1.5 flex w-fit rounded-full border border-line bg-cream p-0.5">
            {(['', ...EDGES] as const).map(e => { const own = e && opts[`wall:${room}:${e}`]; return <button key={e} onClick={() => setWall(e)} className={`flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium transition ${wall === e ? 'bg-forest text-white shadow-sm' : 'text-ink-2 hover:bg-white'}`}>{own && <span className="size-1.5 rounded-full bg-brass" />}{e ? e[0].toUpperCase() + e.slice(1) : 'All walls'}</button> })}
          </div>}
          <div className="mt-1.5 flex gap-2 overflow-x-auto pb-1">
            {(() => { const all = inCategory(c), on = cur(c), top = all.slice(0, 12); const chosen = on && !top.some(p => p.id === on) ? all.find(p => p.id === on) : undefined; return chosen ? [chosen, ...top.slice(0, 11)] : top })().map(p => {
              const on = cur(c) === p.id
              return (
                <button key={p.id} onClick={() => set(c, on && (!room || h.design.byRoom?.[room]?.[c]) ? null : p.id)} className={`w-32 shrink-0 overflow-hidden rounded-xl border text-left ${on ? 'border-forest ring-2 ring-forest' : 'border-line hover:shadow'}`}>
                  <span className="block h-20 w-full overflow-hidden bg-cream [&_img]:h-full [&_img]:w-full [&_img]:object-cover"><ProductImg p={p} /></span>
                  <span className="block p-1.5 text-[11px] leading-tight"><b className="line-clamp-2 font-medium">{p.name}</b><span className="text-ink-3">{inr(costOf(p, n))}</span></span>
                </button>
              )
            })}
          </div>
        </div>
      ))}
      {/* living areas and bedrooms have no wall tiles by default: any one wall can still be tiled, like a feature wall behind the TV or bed */}
      {mode === 'tiles' && g === 'living' && <div className="mt-4">
        <p className="text-xs font-medium text-ink-2">Wall tiles <span className="text-ink-3">· tile one wall{room ? '' : ': pick a room first'}</span></p>
        {room && <>
          <div className="mt-1.5 flex w-fit rounded-full border border-line bg-cream p-0.5">
            {EDGES.map(e => { const own = opts[`wall:${room}:${e}`]; return <button key={e} onClick={() => setWall(e)} className={`flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium transition ${wall === e ? 'bg-forest text-white shadow-sm' : 'text-ink-2 hover:bg-white'}`}>{own && <span className="size-1.5 rounded-full bg-brass" />}{e[0].toUpperCase() + e.slice(1)}</button> })}
          </div>
          {wall && <div className="mt-1.5 flex gap-2 overflow-x-auto pb-1">
            {opts[wallKey] && <button onClick={() => setOpt(wallKey, null)} className="grid w-24 shrink-0 place-items-center rounded-xl border border-dashed border-line text-[11px] text-ink-3 hover:bg-cream">No tiles<br />(paint)</button>}
            {inCategory('wallTile').slice(0, 12).map(p => (
              <button key={p.id} onClick={() => setOpt(wallKey, p.id)} className={`w-32 shrink-0 overflow-hidden rounded-xl border text-left ${opts[wallKey] === p.id ? 'border-forest ring-2 ring-forest' : 'border-line hover:shadow'}`}>
                <span className="block h-20 w-full overflow-hidden bg-cream [&_img]:h-full [&_img]:w-full [&_img]:object-cover"><ProductImg p={p} /></span>
                <span className="block p-1.5 text-[11px] leading-tight"><b className="line-clamp-2 font-medium">{p.name}</b></span>
              </button>
            ))}
          </div>}
        </>}
      </div>}
      {/* how it is laid and finished */}
      <div className="mt-5 space-y-2.5 border-t border-line pt-4">
        {mode === 'tiles' && <><OptRow label="Floor pattern" items={Object.entries(TILE_OPTS.pattern).map(([id, x]) => [id, `${x.name}${x.waste > 1 ? ` +${Math.round((x.waste - 1) * 100)}%` : ''}`])} on={opt('pattern') ?? 'straight'} pick={v => setOpt(`pattern:${k}`, v === 'straight' && !room ? null : v)} />
        <OptRow label="Grout" items={Object.entries(TILE_OPTS.grout).map(([hex, name]) => [hex, name, hex])} on={opt('grout') ?? ''} pick={v => setOpt(`grout:${k}`, opt('grout') === v ? null : v)} />
        {g !== 'living' && <OptRow label="Wall tiles" items={Object.entries(TILE_OPTS.height)} on={opt('height') ?? 'full'} pick={v => setOpt(`height:${k}`, v === 'full' && !room ? null : v)} />}</>}
        {mode === 'fittings' && g !== 'living' && <OptRow label="Tap finish" items={Object.entries(TILE_OPTS.tap).map(([id, x]) => [id, x.name, x.hex])} on={opt('tap') ?? 'chrome'} pick={v => setOpt(`tap:${k}`, v === 'chrome' && !room ? null : v)} />}
        <p className="text-[11px] text-ink-3">{room ? `For ${rooms.find(r => r.id === room)?.name} only.` : `For ${label.toLowerCase()}.`} Shows in the 3D view.</p>
      </div>
    </div>
  )
}

// one row of choices as a segmented switch; an item may carry a colour dot
function OptRow({ label, items, on, pick }: { label: string; items: (readonly [string, string, string?] | [string, string, string?])[]; on: string; pick: (v: string) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="w-24 shrink-0 text-xs text-ink-3">{label}</span>
      <div className="flex flex-wrap rounded-full border border-line bg-cream p-0.5">
        {items.map(([id, name, dot]) => <button key={id} onClick={() => pick(id)} className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition ${on === id ? 'bg-forest text-white shadow-sm' : 'text-ink-2 hover:bg-white'}`}>{dot && <span className="size-2.5 rounded-full border border-black/15" style={{ background: dot }} />}{name}</button>)}
      </div>
    </div>
  )
}
