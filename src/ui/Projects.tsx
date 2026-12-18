import { useEffect, useState } from 'react'
import { Check, Home as HomeIcon, LayoutGrid, MessageCircle, PencilRuler, Plus, Trash2, Users, Paintbrush, Box, Landmark, FileCheck, HardHat, Hammer, BadgeCheck, MapPin, Route, Circle, Grid3x3, Sofa, ShowerHead } from 'lucide-react'
import { deleteProject, listProjects, projectSteps, renameProject } from '../projects'
import type { Kind, Project } from '../projects'

const ICON: Record<Kind, typeof HomeIcon> = { ai: MessageCircle, template: LayoutGrid, scratch: PencilRuler }

// Keeps a list of the customer's homes up to date as any of them changes
export function useProjects() {
  const [list, setList] = useState<Project[]>(listProjects)
  useEffect(() => { const f = () => setList(listProjects()); window.addEventListener('projects', f); window.addEventListener('storage', f); return () => { window.removeEventListener('projects', f); window.removeEventListener('storage', f) } }, [])
  return list
}

// Left column of the AI chat: every home is its own project, like chats in an AI app
export default function Projects({ current, open, newHome, home }: { current: string; open: (id: string) => void; newHome: () => void; home: () => void }) {
  const list = useProjects()
  return (
    <nav aria-label="Your homes" className="hidden min-h-0 flex-col border-r border-line bg-paper lg:flex">
      <div className="p-3"><button onClick={newHome} className="btn-primary w-full"><Plus size={16} />New home</button></div>
      <span className="label px-4 pb-1">Your homes</span>
      <ul className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2 pb-2">
        {list.map(p => <Row key={p.id} p={p} on={p.id === current} open={open} />)}
      </ul>
      <button onClick={home} className="border-t border-line px-4 py-3 text-left text-xs text-ink-3 hover:text-ink">Back to home</button>
    </nav>
  )
}

export function Row({ p, on, open }: { p: Project; on?: boolean; open: (id: string) => void }) {
  const I = ICON[p.kind]
  const [edit, setEdit] = useState(false)
  return (
    <li className={`group flex items-center gap-2 rounded-xl px-2.5 py-2 text-sm ${on ? 'bg-white shadow-sm' : 'hover:bg-white/70'}`}>
      <I size={15} className="shrink-0 text-ink-3" />
      {edit ? (
        <input autoFocus defaultValue={p.name} maxLength={60} onBlur={e => { renameProject(p.id, e.target.value); setEdit(false) }} onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setEdit(false) }} className="min-w-0 flex-1 rounded border border-line px-1.5 py-0.5 outline-none focus:border-forest" aria-label="Home name" />
      ) : (
        <button onClick={() => open(p.id)} onDoubleClick={() => setEdit(true)} className="min-w-0 flex-1 text-left" title="Double-click to rename">
          <span className={`block truncate ${on ? 'font-medium' : ''}`}>{p.name}</span>
          <StepLine p={p} className="mt-1" />
        </button>
      )}
      <button onClick={() => { if (confirm(`Delete "${p.name}"? Its chat and plan will be removed from this device.`)) deleteProject(p.id) }} className="shrink-0 rounded p-1 text-ink-3 opacity-0 hover:bg-cream hover:text-bad group-hover:opacity-100 focus:opacity-100" aria-label={`Delete ${p.name}`}><Trash2 size={13} /></button>
    </li>
  )
}

// "Step 3 of 9 · Tiles & fittings" with a bar: where this person is in their home
export function StepLine({ p, className = '' }: { p: Project; className?: string }) {
  const { steps, at, current, pct } = projectSteps(p)
  return (
    <div className={className}>
      <div className="flex items-center justify-between gap-2 text-[11px]"><span className="truncate text-ink-2">{current ? <>Step {at + 1} of {steps.length} · <b className="font-medium text-ink">{current.name}</b></> : <b className="font-medium text-good">Home complete</b>}</span><span className="text-ink-3">{pct}%</span></div>
      <div className="mt-1 h-1 overflow-hidden rounded-full bg-cream"><div className="h-full rounded-full bg-good transition-all" style={{ width: `${pct}%` }} /></div>
    </div>
  )
}

// Every step of this home in a row; the current one highlighted. Build steps open the build page.
export function StepStrip({ id, pick }: { id: string; pick?: (stepId: string) => void }) {
  const p = useProjects().find(x => x.id === id)
  if (!p) return null
  const { steps, at } = projectSteps(p)
  return (
    <ol aria-label="Your steps" className="flex gap-1 overflow-x-auto border-b border-line bg-paper px-4 py-2">
      {steps.map((s, i) => (
        <li key={s.id}>
          <button onClick={() => pick?.(s.id)} aria-current={i === at ? 'step' : undefined}
            className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs transition ${i === at ? 'bg-forest text-white' : s.done ? 'text-good hover:bg-white' : 'text-ink-3 hover:bg-white'}`}>
            <span className={`grid h-4 w-4 place-items-center rounded-full text-[10px] ${i === at ? 'bg-white/25' : s.done ? 'bg-good text-white' : 'border border-line'}`}>{s.done ? <Check size={10} /> : i + 1}</span>{s.name}
          </button>
        </li>
      ))}
    </ol>
  )
}

// Slim vertical stepper on the side: numbers only, opens wide with the step names on hover
// One icon per step, in place of a number
export const STEP_ICON: Record<string, typeof Check> = {
  plot: MapPin, needs: Users, plan: LayoutGrid, rooms: Paintbrush, paint: Paintbrush, tiles: Grid3x3, fittings: ShowerHead, furniture: Sofa, view3d: Box, finance: Landmark, approvals: FileCheck,
  contractor: HardHat, build: Hammer, inspect: BadgeCheck, land: MapPin, design: PencilRuler, choose: Route,
}

export function StepRail({ id, pick, current }: { id: string; pick?: (stepId: string) => void; current?: string }) {
  const p = useProjects().find(x => x.id === id)
  if (!p) return null
  const { steps, at: next } = projectSteps(p)
  // the step open on screen, else the first one not done
  const at = current ? Math.max(0, steps.findIndex(s => s.id === current)) : next
  return (
    <nav aria-label="Your steps" className="group relative z-30 hidden w-14 shrink-0 lg:block">
      <div className="absolute inset-y-0 left-0 flex w-14 flex-col overflow-hidden border-r border-line bg-paper shadow-none transition-[width,box-shadow] duration-200 group-hover:w-60 group-hover:shadow-xl">
      {/* same height as Aria's header beside it, so both lines meet */}
      <a href="#/" aria-label="Interio AI, back to your projects" className="flex h-16 shrink-0 items-center gap-3 whitespace-nowrap border-b border-line px-2.5">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-forest font-serif text-sm font-bold tracking-wide text-sand">iA</span>
        <span className="font-serif text-[17px] font-semibold opacity-0 transition-opacity duration-150 group-hover:opacity-100">Interio AI</span>
      </a>
      <ol className="flex flex-col gap-1 px-2 py-6">
        {steps.map((s, i) => (
          <li key={s.id} className="relative">
            {i > 0 && <span className={`absolute -top-1 left-[21px] h-1 w-px ${steps[i - 1].done ? 'bg-good' : 'bg-line'}`} />}
            <button onClick={() => pick?.(s.id)} aria-current={i === at ? 'step' : undefined} title={s.name}
              className={`flex w-full items-center gap-3 whitespace-nowrap rounded-xl px-1.5 py-1.5 text-left text-sm transition ${i === at ? 'bg-forest/10 text-ink' : 'text-ink-2 hover:bg-white'}`}>
              {(() => {
                const I = STEP_ICON[s.id] ?? Circle
                // current: filled dark; done: filled green with a small tick; still to do: outlined
                return <span className={`relative grid size-8 shrink-0 place-items-center rounded-full ${i === at ? 'bg-forest text-white shadow-sm' : s.done ? 'bg-good/15 text-good' : 'border border-line bg-white text-ink-3'}`}>
                  <I size={15} strokeWidth={2} />
                  {s.done && i !== at && <span className="absolute -right-0.5 -bottom-0.5 grid size-3.5 place-items-center rounded-full bg-good text-white ring-2 ring-paper"><Check size={9} strokeWidth={3} /></span>}
                </span>
              })()}
              <span className="opacity-0 transition-opacity duration-150 group-hover:opacity-100">{s.name}</span>
            </button>
          </li>
        ))}
      </ol>
      </div>
    </nav>
  )
}
