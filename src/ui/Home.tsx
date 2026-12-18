import { useEffect, useState } from 'react'
import { ArrowRight, LayoutGrid, MessageCircle, PencilRuler, Plus, Sparkles, Trash2, X } from 'lucide-react'
import { PlanFloors } from '../house/PlanSvg'
import { ago, deleteProject, renameProject } from '../projects'
import type { Kind, Project } from '../projects'
import { StepLine, useProjects } from './Projects'

const KIND: Record<Kind, { name: string; icon: typeof MessageCircle }> = {
  ai: { name: 'With Aria (AI)', icon: MessageCircle },
  template: { name: 'From a template', icon: LayoutGrid },
  scratch: { name: 'Manual', icon: PencilRuler },
}

// The home page is the list of the customer's homes, like projects in an AI app. One button creates a new one.
export default function Home({ create, openHome }: { create: (source: 'template' | 'scratch', mode: 'ai' | 'manual') => void; openHome: (id: string) => void }) {
  const homes = useProjects()
  const [picking, setPicking] = useState(false)
  return (
    <main className="mx-auto max-w-[1200px] px-4 pb-16 pt-8 md:px-8 md:pt-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="label">Interio AI · prototype</span>
          <h1 className="mt-2 font-serif text-4xl md:text-5xl">Your projects</h1>
          <p className="mt-2 text-ink-2">Each project is one home: the plan, the chat with Aria, money, land and construction.</p>
        </div>
        <button onClick={() => setPicking(true)} className="btn-primary px-6 py-3 text-base"><Plus size={18} />Create project</button>
      </div>

      {homes.length === 0 ? (
        <button onClick={() => setPicking(true)} className="mt-10 grid w-full place-items-center rounded-3xl border-2 border-dashed border-line p-14 text-center transition hover:border-forest">
          <span className="aria-orb h-16 w-16" aria-hidden />
          <span className="mt-5 font-serif text-3xl">Create your first project</span>
          <span className="mt-2 max-w-md text-ink-2">Tell Aria about your plot and family. She plans it with you, one choice at a time.</span>
          <span className="btn-primary mt-6"><Plus size={16} />Create project</span>
        </button>
      ) : (
        <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <li><button onClick={() => setPicking(true)} className="grid h-full min-h-56 w-full place-items-center rounded-2xl border-2 border-dashed border-line text-ink-2 transition hover:border-forest hover:text-forest"><span className="flex flex-col items-center gap-2"><Plus size={26} />Create project</span></button></li>
          {homes.map(p => <Card key={p.id} p={p} open={openHome} />)}
        </ul>
      )}
      {picking && <StartPicker close={() => setPicking(false)} pick={(src, mode) => { setPicking(false); create(src, mode) }} />}
    </main>
  )
}

function Card({ p, open }: { p: Project; open: (id: string) => void }) {
  const K = KIND[p.kind]
  const plan = p.house?.plan
  return (
    <li className="group card relative flex flex-col overflow-hidden transition hover:border-forest hover:shadow-md">
      <button onClick={() => open(p.id)} className="flex flex-1 flex-col text-left">
        <div className="grid h-36 place-items-center bg-paper">
          {plan ? <PlanFloors plan={plan} compact className={`h-full w-full p-2 ${plan.floors === 2 ? 'grid-cols-2' : ''}`} /> : <K.icon size={30} className="text-ink-3" />}
        </div>
        <div className="p-4">
          <h2 className="truncate font-medium">{p.name}</h2>
          <p className="mt-0.5 text-xs text-ink-3">{K.name} · {ago(p.updatedAt)}</p>
          <StepLine p={p} className="mt-3" />
        </div>
      </button>
      <div className="absolute right-2 top-2 flex gap-1 opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
        <button onClick={() => { const n = prompt('Name this home', p.name); if (n !== null) renameProject(p.id, n) }} className="rounded-full bg-white px-2.5 py-1 text-xs shadow-sm hover:text-forest">Rename</button>
        <button onClick={() => { if (confirm(`Delete "${p.name}"? Its chat and plan will be removed from this device.`)) deleteProject(p.id) }} className="rounded-full bg-white p-1.5 shadow-sm hover:text-bad" aria-label={`Delete ${p.name}`}><Trash2 size={13} /></button>
      </div>
    </li>
  )
}

// Two choices: from a template or from scratch. Both go straight to Aria (AI only).
function StartPicker({ close, pick }: { close: () => void; pick: (source: 'template' | 'scratch', mode: 'ai' | 'manual') => void }) {
  useEffect(() => { const f = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }; window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f) }, [close])
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink/40 p-4 backdrop-blur-sm" onClick={close}>
      <div role="dialog" aria-modal="true" aria-label="Create project" className="fade-up w-full max-w-2xl rounded-3xl bg-cream p-6 shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="font-serif text-3xl">Create project</h2>
          <button onClick={close} className="rounded-full p-2 hover:bg-white" aria-label="Close"><X size={18} /></button>
        </div>
        <p className="mt-1 text-ink-2">How do you want to start? Aria guides you either way.</p>
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          {([['template', LayoutGrid, 'bg-forest text-sand', 'From a template', 'Start from a ready house design and change it with Aria.'], ['scratch', PencilRuler, 'bg-brass text-white', 'From scratch', 'Tell Aria your plot, family and budget. She designs it with you.']] as const).map(([id, I, tone, title, body]) => (
            <button key={id} autoFocus={id === 'template'} onClick={() => pick(id, 'ai')} className="card group flex flex-col p-5 text-left transition hover:border-forest hover:shadow-md">
              <span className={`grid h-11 w-11 place-items-center rounded-xl ${tone}`}><I size={20} /></span>
              <b className="mt-4 font-serif text-2xl font-normal">{title}</b>
              <span className="mt-1 text-sm text-ink-2">{body}</span>
              <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-forest">Start <ArrowRight size={15} className="transition group-hover:translate-x-1" /></span>
            </button>
          ))}
        </div>
        <p className="mt-4 flex items-center gap-1.5 text-xs text-ink-3"><Sparkles size={12} />Saved on this device as a new project. You can come back to it any time.</p>
      </div>
    </div>
  )
}
