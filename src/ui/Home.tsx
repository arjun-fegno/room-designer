import { useMemo } from 'react'
import { ArrowRight, Camera, Home as HomeIcon, IndianRupee, Mic, PackageCheck, Scale, Smartphone, Sparkles, Wand2 } from 'lucide-react'
import { ROOMS, STYLES, inr } from '../lib/catalogue'
import { makePlan } from '../lib/engine'
import { SHOWCASE, useRetiled } from '../lib/retile'
import { BeforeAfter, Tag } from './common'
import type { Saved } from '../App'

export default function Home({ start, quickDemo, talk, wholeHome, saved, open }: { start: () => void; quickDemo: () => void; talk: () => void; wholeHome: () => void; saved: Saved[]; open: (d: Saved) => void }) {
  // showcase: a real bathroom photo re-tiled with the Premium Look plan's floor and wall tiles
  const room = ROOMS[2]
  const HERO_BUDGET = 800000
  const plan = useMemo(() => makePlan('premium', HERO_BUDGET, 'luxe', room, {}), [room])
  const after = useRetiled(plan.design)

  return (
    <main className="mx-auto max-w-[1440px] px-4 pb-16 md:px-8">
      <section className="grid items-center gap-8 py-8 md:gap-10 md:py-12 lg:grid-cols-[1fr_1.25fr] lg:py-16">
        <div className="fade-up">
          <span className="label">Interio AI · prototype</span>
          <h1 className="mt-4 font-serif text-[2.5rem] leading-[1.05] sm:text-5xl lg:text-6xl">
            Redesign your bathroom.<br /><span className="text-forest-2">Stay on budget.</span>
          </h1>
          <p className="mt-5 max-w-lg text-base text-ink-2 sm:text-lg">
            Pick your room, set a budget, and get three complete plans from a real catalogue — Roca, VitrA, Grohe, Toto, Gessi, Ispira and more — then see the redesign before you buy a single tile.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
            <button className="btn flex items-center gap-3 rounded-full bg-ink py-2 pl-2 pr-6 text-base text-white shadow-lg hover:bg-forest" onClick={talk}><span className="aria-orb h-9 w-9" aria-hidden />Talk to Aria, our AI designer</button>
            <button className="btn-ghost py-3 text-base sm:px-6" onClick={start}>Design it myself <ArrowRight size={18} /></button>
            <button className="btn self-center px-2 text-forest underline-offset-4 hover:underline sm:self-auto" onClick={quickDemo}>Skip to the ₹2,00,000 demo</button>
          </div>
          <button onClick={wholeHome} className="group mt-6 flex w-full max-w-lg items-center gap-4 rounded-2xl border border-brass/40 bg-gradient-to-r from-sand to-white p-4 text-left transition hover:border-brass hover:shadow-md">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-forest text-sand"><HomeIcon size={22} /></span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2 font-medium">Building a new home? <Tag tone="brass">New</Tag></span>
              <span className="block text-sm text-ink-2">Plot → floor plan → 3D home → tiles and fittings for every room, in one budget.</span>
            </span>
            <ArrowRight size={18} className="shrink-0 text-forest transition group-hover:translate-x-1" />
          </button>
          <ol className="mt-10 grid max-w-lg grid-cols-3 gap-3 text-xs sm:gap-4 sm:text-sm">
            {[[Camera, 'Choose or upload your room'], [IndianRupee, 'Set budget & style'], [Wand2, 'Get plans & see the redesign']].map(([Icon, t], i) => {
              const I = Icon as typeof Camera
              return (
                <li key={i} className="flex flex-col gap-2">
                  <span className="grid h-9 w-9 place-items-center rounded-full bg-white text-forest shadow-sm"><I size={17} /></span>
                  <span className="text-ink-2"><b className="text-ink">{i + 1}.</b> {t as string}</span>
                </li>
              )
            })}
          </ol>
        </div>
        <div className="fade-up">
          <div className="card overflow-hidden shadow-xl shadow-ink/5">
            <div className="aspect-[3/2]">
              <BeforeAfter before={SHOWCASE} after={after} beforeLabel="Before" afterLabel="New tiles applied" />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 text-sm">
              <span className="flex items-center gap-2 text-ink-2"><Sparkles size={15} className="text-brass" />Premium Look plan · {STYLES[2].name}</span>
              <span><b>{inr(plan.total)}</b> <span className="text-ink-3">of {inr(HERO_BUDGET)}</span></span>
            </div>
          </div>
          <p className="mt-2 text-center text-xs text-ink-3">Drag the slider · the plan's floor and wall tiles laid into the photo · indicative prices</p>
        </div>
      </section>

      <section className="mt-4 grid gap-3 sm:grid-cols-2 lg:mt-8 lg:grid-cols-4" aria-label="What you can do">
        {([
          [Mic, 'Talk, don\'t type', 'Tell Aria about your bathroom in English, Hindi or Malayalam. She redesigns it on screen as you speak.'],
          [Scale, 'Three plans, one budget', 'Budget Friendly, Best Value and Premium Look — never a combination over your budget.'],
          [Smartphone, 'See it in your bathroom', 'Scan a QR code and place the products in your own room through your phone camera.'],
          [PackageCheck, 'Real products', 'Roca, VitrA, Grohe, Kohler, Toto and more, with item numbers and indicative prices.'],
        ] as const).map(([I, title, body]) => (
          <div key={title} className="rounded-2xl border border-line bg-white/60 p-5">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-forest text-sand"><I size={18} /></span>
            <h2 className="mt-4 font-medium">{title}</h2>
            <p className="mt-1 text-sm text-ink-2">{body}</p>
          </div>
        ))}
      </section>

      {saved.length > 0 && (
        <section className="mt-10">
          <h2 className="font-serif text-2xl">Your saved designs</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {saved.map(d => (
              <button key={d.id} onClick={() => open(d)} className="card p-4 text-left transition hover:border-forest">
                <div className="font-medium">{d.name}</div>
                <div className="mt-1 text-sm text-ink-3">Budget {inr(d.budget)} · {STYLES.find(x => x.id === d.style)?.name}</div>
              </button>
            ))}
          </div>
        </section>
      )}
    </main>
  )
}
