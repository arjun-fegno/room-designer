import { lazy, Suspense, useMemo, useRef, useState } from 'react'
import { AlertTriangle, ArrowDownRight, ArrowRight, Box, Smartphone, Check, Columns2, Loader2, Minus, Plus, Repeat, SlidersHorizontal, Sparkles, Wand2, X } from 'lucide-react'
import { CATEGORIES, EXCLUSIONS, PRICE_NOTE, STYLES, byId, inCategory, inr } from '../lib/catalogue'
import type { Category, Product } from '../lib/catalogue'
import { PLAN_META, categoriesFor, lineCost, lines, makePlans, qty, savingSuggestions, totals } from '../lib/engine'
import type { Design, Plan } from '../lib/engine'
import { useRoomImage } from '../three/images'
import { AI_PHOTO, usePhotoEdit } from '../lib/photoEdit'
import { SHOWCASE, useRetiled } from '../lib/retile'
import { BeforeAfter, Img, NoRender, ProductImg, RenderBoundary, RenderStatus, Tag } from './common'
import { WEBGL } from '../three/snapshot'
import { BudgetPicker } from './BudgetStep'
import type { Session } from '../App'

const RoomView3D = lazy(() => import('../three/RoomView3D'))
const catName = (c: Category) => CATEGORIES.find(x => x.id === c)!.name
const unitPrice = (p: Product) => (p.category === 'floorTile' || p.category === 'wallTile' ? `${inr(p.price)}/sq.ft` : inr(p.price))

type Props = { s: Session; update: (p: Partial<Session>) => void; notify: (t: string, tone?: 'good' | 'bad') => void; finish: () => void; quote: () => void; ar: () => void }

export default function Studio({ s, update, notify, finish, quote, ar }: Props) {
  const { room, budget, design, picks, style } = s
  const t = totals(design, budget, room)
  const [view, setView] = useState<'slider' | 'side' | '3d'>(s.source.kind === 'upload' ? 'side' : 'slider')
  const [panel, setPanel] = useState<'catalogue' | 'design'>('catalogue')
  const [cat, setCat] = useState<Category>('toilet')
  const [plans, setPlans] = useState<{ key: string; list: Plan[] } | null>(null)
  const [genStep, setGenStep] = useState(-1)
  const [applied, setApplied] = useState<string | null>(null)
  const [photoIdx, setPhotoIdx] = useState(0)
  const vizRef = useRef<HTMLDivElement>(null)
  const plansRef = useRef<HTMLDivElement>(null)

  const inputsKey = JSON.stringify([budget, style, room.id, picks])
  const stale = plans && plans.key !== inputsKey

  const setDesign = (d: Design, p: Design, msg?: string) => {
    update({ design: d, picks: p })
    setApplied(null)
    const nt = totals(d, budget, room)
    if (nt.over) notify(`Over budget by ${inr(nt.total - budget)} — see cheaper alternatives`, 'bad')
    else if (msg) notify(msg, 'good')
  }
  const choose = (p: Product) => setDesign({ ...design, [p.category]: p.id }, { ...picks, [p.category]: p.id }, `${p.name} added · total ${inr(totals({ ...design, [p.category]: p.id }, budget, room).total)}`)
  const remove = (c: Category) => {
    const d = { ...design }; delete d[c]
    const pk = { ...picks }; delete pk[c]
    setDesign(d, pk, `${catName(c)} removed — existing fixture kept`)
  }
  const applyPlan = (p: Plan) => {
    update({ design: p.design })
    setApplied(p.kind)
    notify(`${PLAN_META[p.kind].name} applied · ${inr(p.total)}`, p.fits ? 'good' : 'bad')
    vizRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
  const generate = () => {
    setGenStep(0)
    // short staged progress so the audience can follow what the planner considers
    ;[1, 2, 3].forEach(i => setTimeout(() => setGenStep(i), i * 450))
    setTimeout(() => {
      setPlans({ key: inputsKey, list: makePlans(budget, style, room, picks) })
      setGenStep(-1)
      setTimeout(() => plansRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
    }, 1500)
  }
  const openCategory = (c: Category) => { setCat(c); setPanel('catalogue') }

  return (
    <main className="mx-auto max-w-[1440px] px-4 pb-24 md:px-8">
      <BudgetBar s={s} t={t} update={update} finish={finish} quote={quote} />
      {t.over && <OverBudget s={s} onSwap={(p) => choose(p)} />}

      <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,1fr)_420px]">
        <div className="min-w-0">
          {/* Visualisation */}
          <section ref={vizRef} className="card scroll-mt-28 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
              <div className="flex gap-1" role="tablist">
                {([['slider', SlidersHorizontal, 'Before / After', 'Compare'], ['side', Columns2, 'Side by side', 'Side'], ['3d', Box, '3D explore', '3D']] as const).map(([id, I, l, short]) => (
                  <button key={id} role="tab" aria-selected={view === id} onClick={() => setView(id)}
                    className={`flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1.5 text-xs sm:px-3 sm:text-sm ${view === id ? 'bg-forest text-white' : 'text-ink-2 hover:bg-cream'}`}><I size={15} /><span className="hidden sm:inline">{l}</span><span className="sm:hidden">{short}</span></button>
                ))}
              </div>
              <button onClick={ar} className="flex items-center gap-1.5 rounded-full bg-brass/15 px-3 py-1.5 text-sm font-medium text-[#7a5f33] hover:bg-brass/25"><Smartphone size={15} /><span className="hidden sm:inline">See it in my bathroom</span><span className="sm:hidden">Try in AR</span></button>
              <span className="hidden text-xs text-ink-3 xl:inline">{room.name} · {room.floorSqft} sq.ft floor · {STYLES.find(x => x.id === style)!.name}</span>
            </div>
            <Visual s={s} view={view} photoIdx={photoIdx} openCategory={openCategory} />
            <VisualCaption s={s} view={view} photoIdx={photoIdx} setPhotoIdx={setPhotoIdx} />
          </section>

          {/* Generate */}
          <section className="mt-5 flex flex-col items-stretch justify-between gap-4 rounded-2xl bg-forest p-5 text-white sm:items-start md:flex-row md:items-center md:p-6">
            <div>
              <div className="flex items-center gap-2 font-serif text-2xl"><Sparkles size={20} className="text-brass" />Let us plan it for you</div>
              <p className="mt-1 max-w-xl text-sm text-white/75">
                Three complete product combinations for this room, built from the catalogue within {inr(budget)}
                {Object.keys(picks).length ? `, keeping your ${Object.keys(picks).length} pick${Object.keys(picks).length > 1 ? 's' : ''}` : ''}.
              </p>
            </div>
            <button onClick={generate} disabled={genStep >= 0}
              className="btn shrink-0 bg-brass px-6 py-3.5 text-base text-white shadow-lg shadow-black/20 hover:bg-[#c29e66] disabled:opacity-80">
              {genStep >= 0 ? <Loader2 size={18} className="animate-spin" /> : <Wand2 size={18} />}
              {genStep >= 0 ? ['Reading room size…', 'Matching catalogue…', 'Optimising budget…', 'Finalising plans…'][genStep] : plans ? 'Regenerate plans' : 'Design My Room Within Budget'}
            </button>
          </section>

          {plans && (
            <section ref={plansRef} className="mt-6 scroll-mt-28">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <h2 className="font-serif text-2xl">Recommended plans</h2>
                  <p className="text-sm text-ink-3">For {inr(JSON.parse(plans.key)[0])} · {STYLES.find(x => x.id === JSON.parse(plans.key)[1])!.name}. Real catalogue products at indicative prices, tiles sized for {room.floorSqft} sq.ft floor + {room.wallSqft} sq.ft walls (+10% wastage).</p>
                </div>
                {stale && <button onClick={generate} className="chip border-brass bg-brass/10 text-[#7a5f33]">Budget, style or picks changed — regenerate</button>}
              </div>
              <div className="mt-4 grid gap-4 xl:grid-cols-3">
                {plans.list.map(p => <PlanCard key={p.kind} plan={p} budget={JSON.parse(plans.key)[0]} room={room} applied={applied === p.kind} apply={() => applyPlan(p)} />)}
              </div>
              <SmartSwaps s={s} onSwap={choose} />
            </section>
          )}
        </div>

        {/* Right panel */}
        <aside className="lg:sticky lg:top-[132px] lg:self-start">
          <div className="card flex flex-col overflow-hidden lg:max-h-[calc(100vh-150px)]">
            <div className="grid grid-cols-2 border-b border-line p-1.5" role="tablist">
              {(['catalogue', 'design'] as const).map(id => (
                <button key={id} role="tab" aria-selected={panel === id} onClick={() => setPanel(id)}
                  className={`rounded-xl py-2 text-sm font-medium ${panel === id ? 'bg-cream text-ink' : 'text-ink-3 hover:text-ink'}`}>
                  {id === 'catalogue' ? 'Product catalogue' : `Your design (${lines(design, room).length})`}
                </button>
              ))}
            </div>
            {panel === 'catalogue'
              ? <Catalogue s={s} cat={cat} setCat={setCat} choose={choose} remove={remove} />
              : <DesignList s={s} choose={choose} remove={remove} browse={openCategory} />}
          </div>
        </aside>
      </div>
    </main>
  )
}

/* ---------- Budget bar ---------- */
function BudgetBar({ s, t, update, finish, quote }: { s: Session; t: ReturnType<typeof totals>; update: Props['update']; finish: () => void; quote: () => void }) {
  const [edit, setEdit] = useState(false)
  const pct = Math.min(t.pct, 100)
  return (
    <div className="no-print sticky top-[61px] z-30 -mx-4 border-b border-line bg-cream/95 px-4 py-2 backdrop-blur md:-mx-8 md:px-8 md:py-3">
      <div className="grid grid-cols-3 items-center gap-x-3 gap-y-2 md:flex md:flex-wrap md:gap-x-8">
        <Stat label="Budget">
          <button onClick={() => setEdit(e => !e)} className="underline decoration-dotted underline-offset-4 hover:text-forest" aria-expanded={edit}>{inr(s.budget)}</button>
        </Stat>
        <Stat label="Your design">{inr(t.total)}</Stat>
        <Stat label={t.over ? 'Over budget' : 'Remaining'}><span className={t.over ? 'text-bad' : 'text-good'}>{t.over ? '−' : ''}{inr(Math.abs(t.remaining))}</span></Stat>
        <div className="col-span-3 min-w-[180px] md:flex-1">
          <div className="hidden justify-between text-xs md:flex"><span className="label">Budget used</span><b className={t.over ? 'text-bad' : ''}>{t.pct.toFixed(0)}%</b></div>
          <div className="h-1.5 overflow-hidden rounded-full bg-line md:mt-1.5 md:h-2.5" role="progressbar" aria-label="Budget used" aria-valuenow={Math.round(t.pct)} aria-valuemin={0} aria-valuemax={100}>
            <div className={`h-full rounded-full transition-all duration-500 ${t.over ? 'bg-bad' : t.pct > 90 ? 'bg-brass' : 'bg-good'}`} style={{ width: `${pct}%` }} />
          </div>
        </div>
        <div className="col-span-3 grid grid-cols-2 gap-2 md:flex">
          <button className="btn-ghost px-4 py-2 md:px-5 md:py-2.5" onClick={quote}>Get my quote</button>
          <button className="btn-primary px-4 py-2 md:px-5 md:py-2.5" onClick={finish}><span className="hidden lg:inline">Save & view summary</span><span className="lg:hidden">Summary</span> <ArrowRight size={16} /></button>
        </div>
      </div>
      {edit && (
        <div className="fade-up mt-3 flex flex-wrap items-center gap-3 border-t border-line pt-3">
          <span className="text-sm text-ink-2">Change budget:</span>
          <BudgetPicker value={s.budget} onChange={budget => update({ budget })} />
          <button className="btn-ghost px-3 py-1.5" onClick={() => setEdit(false)}>Done</button>
        </div>
      )}
    </div>
  )
}

const Stat = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="min-w-0"><div className="label truncate">{label}</div><div className="font-serif text-base tabular-nums sm:text-lg md:text-2xl">{children}</div></div>
)

function OverBudget({ s, onSwap }: { s: Session; onSwap: (p: Product) => void }) {
  const sug = savingSuggestions(s.design, s.budget, s.room, s.style)
  const t = totals(s.design, s.budget, s.room)
  return (
    <div role="alert" className="fade-up mt-4 rounded-2xl border border-bad/30 bg-bad/5 p-4">
      <div className="flex items-center gap-2 font-medium text-bad"><AlertTriangle size={18} />Your design is {inr(t.total - s.budget)} over the {inr(s.budget)} budget.</div>
      {sug.length > 0 ? (
        <div className="mt-3 grid gap-2 md:grid-cols-3">
          {sug.map(x => (
            <button key={x.product.id} onClick={() => onSwap(x.product)} className="flex items-center gap-3 rounded-xl bg-white p-2 text-left text-sm transition hover:ring-2 hover:ring-forest">
              <div className="h-12 w-16 shrink-0 overflow-hidden rounded-lg"><ProductImg p={x.product} /></div>
              <div className="min-w-0">
                <div className="truncate font-medium">{x.product.name}</div>
                <div className="text-good">Save {inr(x.saving)} {x.fixes && <Tag tone="good">fixes budget</Tag>}</div>
              </div>
            </button>
          ))}
        </div>
      ) : <p className="mt-2 text-sm text-ink-2">Everything is already the lowest-priced option. Remove a product or raise the budget.</p>}
    </div>
  )
}

/* ---------- Visualisation ---------- */
function Visual({ s, view, photoIdx, openCategory }: { s: Session; view: string; photoIdx: number; openCategory: (c: Category) => void }) {
  // demo rooms are shown in the showcase photo; customer photos get the 3D concept (or the AI edit when it is on)
  const before = s.source.kind === 'upload' ? s.source.photos[photoIdx] : SHOWCASE
  const showcase = before === SHOWCASE
  const upload = !showcase
  const after = useRoomImage(upload ? s.room : null, s.design, 'after')
  const edit = usePhotoEdit(upload ? before : undefined, s.design)
  const retiled = useRetiled(s.design, showcase)
  const beforeLabel = upload ? 'Your photo' : 'Before'
  const afterLabel = showcase ? 'After · your products' : edit.url ? 'AI redesign of your photo' : 'Concept render · simulated'
  const afterUrl = showcase ? retiled : edit.url ?? after.url
  const pending = edit.pending || after.pending
  const pendingLabel = edit.pending ? 'AI is redesigning your photo…' : undefined
  return (
    <div className="relative aspect-[3/2] w-full bg-sand">
      {view === '3d' ? (
        !WEBGL ? <NoRender /> : <RenderBoundary><Suspense fallback={<div className="skeleton h-full w-full" />}><RoomView3D room={s.room} design={s.design} onPick={openCategory} /></Suspense></RenderBoundary>
      ) : view === 'side' ? (
        <div className="grid h-full grid-cols-2 gap-1 bg-white">
          {[[before, beforeLabel, 'bg-ink/75'], [afterUrl, afterLabel, 'bg-forest/90']].map(([src, l, c], i) => (
            <div key={i} className="relative overflow-hidden"><Img src={src} alt={l!} />
              <span className={`absolute left-3 top-3 rounded-full px-3 py-1 text-xs font-medium text-white ${c}`}>{l}</span>
              {i === 1 && <RenderStatus pending={pending} label={pendingLabel} />}
            </div>
          ))}
        </div>
      ) : (
        <BeforeAfter before={before} after={afterUrl} beforeLabel={beforeLabel} afterLabel={afterLabel} pending={pending} pendingLabel={pendingLabel} />
      )}
      {upload && edit.error && view !== '3d' && <span className="absolute bottom-3 right-3 max-w-[60%] rounded-full bg-white/90 px-3 py-1 text-[11px] text-ink-2 shadow-sm">Showing the 3D concept · {edit.error}</span>}
    </div>
  )
}

function VisualCaption({ s, view, photoIdx, setPhotoIdx }: { s: Session; view: string; photoIdx: number; setPhotoIdx: (i: number) => void }) {
  const photos = s.source.kind === 'upload' ? s.source.photos : []
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs text-ink-3">
      <span className="max-w-2xl">
        {(photos[photoIdx] ?? SHOWCASE) === SHOWCASE && view !== '3d'
          ? <><b className="text-ink-2">Your products, this room:</b> the floor and wall tiles you pick are laid into this photo in perspective, and your toilet, wash basin and tap are placed where the old ones stood. Bathtub, shower, cabinet and accessories show in 3D explore.</>
          : photos.length
          ? AI_PHOTO ? <><b className="text-ink-2">AI photo redesign:</b> Gemini redraws your photo with the products you select (takes about 10–20 seconds per change). It's a visual guide; product shapes and sizes may differ slightly. Without AI, the 3D concept of the {s.room.name.toLowerCase()} layout is shown.</>
            : <><b className="text-ink-2">Simulated:</b> the redesign is a 3D concept of the {s.room.name.toLowerCase()} layout using your selected products — it is not an edit of your photo.</>
          : view === '3d'
            ? <><b className="text-ink-2">Live 3D:</b> the room updates instantly as you change products. Click a fixture to swap it.</>
            : <><b className="text-ink-2">3D render:</b> same demo room, same camera — only the products you selected change. Categories you haven't chosen keep the existing fixture. Lighting, plants and décor are styling, not part of the estimate.</>}
      </span>
      {photos.length > 1 && view !== '3d' && (
        <div className="flex gap-1.5">
          {photos.map((p, i) => (
            <button key={p} onClick={() => setPhotoIdx(i)} className={`h-9 w-12 overflow-hidden rounded-md border-2 ${i === photoIdx ? 'border-forest' : 'border-transparent'}`} aria-label={`Show photo ${i + 1}`}>
              <img src={p} alt="" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/* ---------- Plans ---------- */
function PlanCard({ plan, budget, room, applied, apply }: { plan: Plan; budget: number; room: Session['room']; applied: boolean; apply: () => void }) {
  const [open, setOpen] = useState(false)
  const ls = lines(plan.design, room)
  const pct = Math.min((plan.total / budget) * 100, 100)
  const featured = plan.kind === 'value'
  return (
    <div className={`card fade-up flex flex-col p-5 ${featured ? 'border-forest ring-1 ring-forest' : ''}`}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="font-serif text-xl">{PLAN_META[plan.kind].name}</div>
          <div className="text-sm text-ink-3">{PLAN_META[plan.kind].tagline}</div>
        </div>
        {featured && <Tag tone="brass">Recommended</Tag>}
      </div>
      <div className="mt-4 flex items-baseline gap-2">
        <span className="font-serif text-3xl tabular-nums">{inr(plan.total)}</span>
        {plan.fits ? <Tag tone="good"><Check size={11} />Within budget</Tag> : <Tag tone="bad">Over budget</Tag>}
      </div>
      <div className="text-sm text-ink-3">{plan.fits ? `${inr(plan.remaining)} left of ${inr(budget)}` : `${inr(-plan.remaining)} over ${inr(budget)}`}</div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line"><div className={`h-full ${plan.fits ? 'bg-forest' : 'bg-bad'}`} style={{ width: `${pct}%` }} /></div>
      {plan.note && <p className="mt-3 rounded-lg bg-cream p-2 text-xs text-ink-2">{plan.note}</p>}

      <ul className="mt-4 space-y-2">
        {(open ? ls : ls.slice(0, 4)).map(l => (
          <li key={l.category} className="flex items-center gap-3 text-sm">
            <div className="h-10 w-14 shrink-0 overflow-hidden rounded-md"><ProductImg p={l.product} /></div>
            <div className="min-w-0 flex-1">
              <div className="truncate">{l.product.name}</div>
              {open && <div className="text-xs text-ink-3">{plan.reasons[l.category]}</div>}
            </div>
            <span className="tabular-nums text-ink-2">{inr(l.cost)}</span>
          </li>
        ))}
      </ul>
      <button onClick={() => setOpen(o => !o)} className="mt-2 self-start text-sm text-forest hover:underline">
        {open ? 'Hide details' : `Show all ${ls.length} products & reasons`}
      </button>
      <div className="mt-auto pt-4">
        <button onClick={apply} disabled={!plan.fits} className={`w-full ${applied ? 'btn-ghost border-good text-good' : 'btn-primary'} disabled:opacity-50`}>
          {applied ? <><Check size={16} />Applied to your room</> : plan.fits ? 'Apply this plan' : 'Does not fit budget'}
        </button>
      </div>
    </div>
  )
}

function SmartSwaps({ s, onSwap }: { s: Session; onSwap: (p: Product) => void }) {
  if (!lines(s.design, s.room).length) return null
  const sug = savingSuggestions(s.design, 0, s.room, s.style).filter(x => x.saving >= 2000)
  if (!sug.length) return null
  return (
    <div className="mt-6">
      <h3 className="flex items-center gap-2 font-medium"><Sparkles size={16} className="text-brass" />Smart swaps for your current design</h3>
      <div className="mt-3 grid gap-3 md:grid-cols-3">
        {sug.map(x => {
          const cur = byId(s.design[x.category]!)!
          return (
            <div key={x.product.id} className="card flex flex-col p-4 text-sm">
              <div className="label">{catName(x.category)}</div>
              <div className="mt-2 flex items-center gap-2 text-ink-3"><span className="truncate line-through">{cur.name}</span></div>
              <div className="flex items-center gap-2 font-medium"><ArrowDownRight size={15} className="text-good" />{x.product.name}</div>
              <p className="mt-1 text-xs text-ink-3">Looks {x.product.looks}/10 vs {cur.looks}/10 · {x.product.styles.includes(s.style) ? 'matches your style' : 'different style'}</p>
              <button onClick={() => onSwap(x.product)} className="btn-ghost mt-3 py-2">Swap & save {inr(x.saving)}</button>
            </div>
          )
        })}
      </div>
    </div>
  )
}

/* ---------- Catalogue ---------- */
function Catalogue({ s, cat, setCat, choose, remove }: { s: Session; cat: Category; setCat: (c: Category) => void; choose: (p: Product) => void; remove: (c: Category) => void }) {
  const cats = categoriesFor(s.room)
  const t = totals(s.design, s.budget, s.room)
  const curId = s.design[cat]
  const cur = curId ? lineCost(byId(curId)!, s.room) : 0
  const items = useMemo(() => [...inCategory(cat)].sort((a, b) => a.price - b.price), [cat])
  return (
    <>
      <div className="flex flex-wrap gap-1.5 border-b border-line px-3 py-2.5" role="tablist" aria-label="Categories">
        {cats.map(c => (
          <button key={c} role="tab" aria-selected={cat === c} onClick={() => setCat(c)}
            className={`chip shrink-0 whitespace-nowrap px-3 py-1 text-xs ${cat === c ? 'border-forest bg-forest text-white' : 'border-line hover:border-ink-3'}`}>
            {catName(c)}{s.design[c] && <span className="ml-1">•</span>}
          </button>
        ))}
      </div>
      <div className="overflow-y-auto p-3">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-2">
          {items.map(p => {
            const selected = curId === p.id
            const newTotal = t.total - cur + lineCost(p, s.room)
            const fits = newTotal <= s.budget
            return (
              <div key={p.id} className={`fade-up flex flex-col overflow-hidden rounded-xl border bg-white ${selected ? 'border-forest ring-1 ring-forest' : 'border-line'}`}>
                <div className="relative aspect-[3/2]"><ProductImg p={p} />
                  {p.styles.includes(s.style) && <span className="absolute left-1.5 top-1.5"><Tag tone="brass">Your style</Tag></span>}
                </div>
                <div className="flex flex-1 flex-col p-2.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-brass">{p.brand}{p.collection ? ` · ${p.collection}` : ''}</div>
                  <div className="line-clamp-2 text-[13px] font-medium leading-snug" title={p.name}>{p.name}</div>
                  <a href={p.url} target="_blank" rel="noreferrer" className="text-[10px] text-ink-3 hover:text-forest hover:underline">Item {p.sku} ↗</a>
                  <ul className="mt-1 space-y-0.5 text-[11px] text-ink-2">{p.specs.slice(0, 2).map(x => <li key={x}>· {x}</li>)}</ul>
                  <div className="mt-auto pt-2">
                    <div className="font-semibold tabular-nums">{unitPrice(p)} <span className="text-[10px] font-normal text-ink-3" title={PRICE_NOTE}>indicative</span></div>
                    {qty(p, s.room) > 1 && <div className="text-[11px] text-ink-3">{qty(p, s.room)} sq.ft = {inr(lineCost(p, s.room))}</div>}
                    <div className={`text-[11px] ${fits ? 'text-good' : 'text-bad'}`}>{selected ? (t.over ? 'Over budget' : 'In your design') : fits ? 'Fits your budget' : `Exceeds budget by ${inr(newTotal - s.budget)}`}</div>
                    {selected
                      ? <button onClick={() => remove(p.category)} className="btn-ghost mt-2 w-full px-2 py-1.5 text-xs"><Minus size={13} />Remove</button>
                      : <button onClick={() => choose(p)} className="btn-primary mt-2 w-full px-2 py-1.5 text-xs">{curId ? <><Repeat size={13} />Replace</> : <><Plus size={13} />Add</>}</button>}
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

/* ---------- Your design ---------- */
function DesignList({ s, choose, remove, browse }: { s: Session; choose: (p: Product) => void; remove: (c: Category) => void; browse: (c: Category) => void }) {
  const [swap, setSwap] = useState<Category | null>(null)
  const t = totals(s.design, s.budget, s.room)
  return (
    <div className="overflow-y-auto">
      <ul className="divide-y divide-line">
        {categoriesFor(s.room).map(c => {
          const p = s.design[c] ? byId(s.design[c]!) : undefined
          if (!p) return (
            <li key={c} className="flex items-center justify-between gap-2 px-4 py-3 text-sm">
              <div><div className="label">{catName(c)}</div><div className="text-ink-3">Existing fixture kept</div></div>
              <button onClick={() => browse(c)} className="btn-ghost px-3 py-1.5 text-xs"><Plus size={13} />Choose</button>
            </li>
          )
          const cost = lineCost(p, s.room)
          return (
            <li key={c} className="px-4 py-3">
              <div className="flex items-center gap-3">
                <div className="h-12 w-16 shrink-0 overflow-hidden rounded-lg"><ProductImg p={p} /></div>
                <div className="min-w-0 flex-1 text-sm">
                  <div className="label">{catName(c)}</div>
                  <div className="truncate font-medium">{p.name}</div>
                  <div className="text-xs text-ink-3">{qty(p, s.room) > 1 ? `${qty(p, s.room)} sq.ft × ${inr(p.price)}` : p.sku}</div>
                </div>
                <div className="text-right text-sm">
                  <div className="font-semibold tabular-nums">{inr(cost)}</div>
                  <div className="mt-1 flex gap-1">
                    <button onClick={() => setSwap(swap === c ? null : c)} className="rounded-md px-1.5 py-0.5 text-xs text-forest hover:bg-cream" aria-expanded={swap === c}>Swap</button>
                    <button onClick={() => remove(c)} className="rounded-md px-1 text-ink-3 hover:bg-cream hover:text-bad" aria-label={`Remove ${p.name}`}><X size={14} /></button>
                  </div>
                </div>
              </div>
              {swap === c && (
                <div className="fade-up mt-3 space-y-1.5 rounded-xl bg-cream p-2">
                  {[...inCategory(c)].filter(x => x.id !== p.id).sort((a, b) => a.price - b.price).map(x => {
                    const diff = lineCost(x, s.room) - cost
                    const fits = t.total + diff <= s.budget
                    return (
                      <button key={x.id} onClick={() => { choose(x); setSwap(null) }} className="flex w-full items-center gap-2 rounded-lg bg-white p-1.5 text-left text-xs hover:ring-1 hover:ring-forest">
                        <div className="h-8 w-11 shrink-0 overflow-hidden rounded"><ProductImg p={x} /></div>
                        <span className="min-w-0 flex-1 truncate">{x.name}</span>
                        <span className={`tabular-nums font-medium ${diff < 0 ? 'text-good' : 'text-ink-2'}`}>{diff < 0 ? '−' : '+'}{inr(Math.abs(diff))}</span>
                        {!fits && <Tag tone="bad">over</Tag>}
                      </button>
                    )
                  })}
                </div>
              )}
            </li>
          )
        })}
      </ul>
      <div className="border-t border-line bg-cream/60 p-4 text-sm">
        <div className="flex justify-between"><span>Products total</span><b className="tabular-nums">{inr(t.total)}</b></div>
        <div className="flex justify-between"><span>{t.over ? 'Over budget' : 'Remaining'}</span><b className={`tabular-nums ${t.over ? 'text-bad' : 'text-good'}`}>{inr(Math.abs(t.remaining))}</b></div>
        <p className="mt-2 text-xs text-ink-3">Indicative prices — final prices are quoted by the retailer. Excludes {EXCLUSIONS.slice(0, 2).join('; ').toLowerCase()}.</p>
      </div>
    </div>
  )
}

