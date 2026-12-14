import { useState } from 'react'
import { Check, ChevronsLeftRight, Loader2, AlertTriangle } from 'lucide-react'
import { Component, type ReactNode } from 'react'
import type { Screen } from '../App'
import { WEBGL } from '../three/snapshot'
import type { Product } from '../lib/catalogue'

export function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <div className="grid h-9 w-9 place-items-center rounded-xl bg-forest font-serif text-sm font-bold tracking-wide text-sand">RD</div>
      <div className="leading-tight">
        <div className="font-serif text-[17px] font-semibold">Room Designer</div>
        <div className="text-[10px] uppercase tracking-[.18em] text-ink-3">Prototype</div>
      </div>
    </div>
  )
}

const STEPS: { id: Screen; label: string }[] = [
  { id: 'room', label: 'Room' }, { id: 'budget', label: 'Budget & style' }, { id: 'studio', label: 'Design studio' }, { id: 'summary', label: 'Summary' },
]

export function Header({ screen, go, canJump }: { screen: Screen; go: (s: Screen) => void; canJump: boolean }) {
  const idx = STEPS.findIndex(s => s.id === screen)
  return (
    <header className="no-print sticky top-0 z-40 border-b border-line bg-cream/90 backdrop-blur">
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-4 py-3 md:px-8">
        <button onClick={() => go('home')} aria-label="Home"><Logo /></button>
        {canJump && (
          <nav className="hidden items-center gap-1 md:flex" aria-label="Steps">
            {STEPS.map((st, i) => (
              <button key={st.id} onClick={() => go(st.id)}
                className={`flex items-center gap-2 rounded-full px-3 py-1.5 text-sm transition ${i === idx ? 'bg-forest text-white' : 'text-ink-2 hover:bg-white'}`}>
                <span className={`grid h-5 w-5 place-items-center rounded-full text-[11px] ${i === idx ? 'bg-white/20' : i < idx ? 'bg-good text-white' : 'border border-line'}`}>
                  {i < idx ? <Check size={12} /> : i + 1}
                </span>
                {st.label}
              </button>
            ))}
          </nav>
        )}
        {canJump && idx >= 0 && (
          <div className="flex items-center gap-2 md:hidden" aria-label={`Step ${idx + 1} of 4: ${STEPS[idx].label}`}>
            <span className="text-xs font-medium text-ink-2">{STEPS[idx].label}</span>
            <div className="flex gap-1">{STEPS.map((st, i) => <button key={st.id} onClick={() => go(st.id)} aria-label={st.label} className={`h-1.5 rounded-full transition-all ${i === idx ? 'w-6 bg-forest' : i < idx ? 'w-3 bg-good' : 'w-3 bg-line'}`} />)}</div>
          </div>
        )}
        <div className="hidden text-xs text-ink-3 lg:block">Independent prototype · indicative prices</div>
      </div>
    </header>
  )
}

export function Toast({ toast }: { toast: { text: string; tone?: 'good' | 'bad' } | null }) {
  if (!toast) return null
  return (
    <div role="status" className="no-print fade-up fixed bottom-6 left-1/2 z-50 -translate-x-1/2">
      <div className={`flex items-center gap-2 rounded-full px-5 py-3 text-sm text-white shadow-lg ${toast.tone === 'bad' ? 'bg-bad' : 'bg-ink'}`}>
        {toast.tone === 'bad' ? <AlertTriangle size={16} /> : <Check size={16} />}{toast.text}
      </div>
    </div>
  )
}

export function Img({ src, alt, className = '' }: { src?: string; alt: string; className?: string }) {
  if (src) return <img src={src} alt={alt} className={`fade-up h-full w-full object-cover ${className}`} draggable={false} />
  if (!WEBGL) return <NoRender className={className} />
  return <div className={`skeleton h-full w-full ${className}`} aria-label={`Rendering ${alt}`} />
}

export function NoRender({ className = '' }: { className?: string }) {
  return (
    <div className={`grid h-full w-full place-items-center bg-sand p-3 text-center text-xs text-ink-2 ${className}`}>
      <span>Live render unavailable — this browser has WebGL turned off.<br /><span className="text-ink-3">Products, prices and totals are unaffected.</span></span>
    </div>
  )
}

export class RenderBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() { return this.state.failed ? <NoRender /> : this.props.children }
}

// Real product photo from abcemporio.com, shown whole on white like the website does.
export function ProductImg({ p, className = '' }: { p: Product; className?: string }) {
  return <img src={p.image} alt={p.name} loading="lazy" draggable={false} className={`h-full w-full bg-white object-contain p-1 ${className}`} />
}

export function Tag({ children, tone = 'neutral' }: { children: React.ReactNode; tone?: 'neutral' | 'good' | 'bad' | 'brass' }) {
  const c = { neutral: 'bg-cream text-ink-2', good: 'bg-good/10 text-good', bad: 'bg-bad/10 text-bad', brass: 'bg-brass/15 text-[#7a5f33]' }[tone]
  return <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${c}`}>{children}</span>
}

// Before/after drag slider. Works with mouse, touch and keyboard (native range input).
export function BeforeAfter({ before, after, beforeLabel, afterLabel, pending, pendingLabel }: { before?: string; after?: string; beforeLabel: string; afterLabel: string; pending?: boolean; pendingLabel?: string }) {
  const [pos, setPos] = useState(50)
  return (
    <div className="relative h-full w-full select-none overflow-hidden bg-sand">
      <Img src={after} alt="Redesigned room" className="absolute inset-0" />
      <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}>
        <Img src={before} alt="Original room" />
      </div>
      <div className="pointer-events-none absolute inset-y-0" style={{ left: `${pos}%` }}>
        <div className="absolute inset-y-0 -translate-x-1/2 border-l-2 border-white shadow-[0_0_12px_rgba(0,0,0,.25)]" />
        <div className="absolute top-1/2 grid h-11 w-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white text-forest shadow-lg"><ChevronsLeftRight size={20} /></div>
      </div>
      <span className="absolute left-3 top-3 rounded-full bg-ink/75 px-3 py-1 text-xs font-medium text-white">{beforeLabel}</span>
      <span className="absolute right-3 top-3 rounded-full bg-forest/90 px-3 py-1 text-xs font-medium text-white">{afterLabel}</span>
      <RenderStatus pending={pending} label={pendingLabel} />
      <input type="range" min={0} max={100} value={pos} onChange={e => setPos(+e.target.value)} aria-label="Compare before and after"
        className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0" />
    </div>
  )
}

// Shown while a new render of the latest change is being produced.
export function RenderStatus({ pending, label = 'Updating render…' }: { pending?: boolean; label?: string }) {
  if (!pending) return null
  return (
    <span className="pointer-events-none absolute bottom-3 right-3 flex items-center gap-1.5 rounded-full bg-white/90 px-3 py-1 text-xs text-ink-2 shadow-sm">
      <Loader2 size={12} className="animate-spin" />{label}
    </span>
  )
}
