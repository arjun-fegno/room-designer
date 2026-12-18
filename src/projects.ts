// Every home is its own project, kept on this device: the chat with Aria, the house (plot, plan, products)
// and the build journey (land, loan, approvals, construction). Like chats in an AI app: open any, start a new one.
import type { HouseState } from './house/houseAgent'
import type { Journey, StageId } from './journey/journey'
import { MILESTONES, STAGES, TRACKS, progress } from './journey/journey'

export type Kind = 'ai' | 'template' | 'scratch'
export type ChatLine = { who: 'you' | 'aria'; text: string; error?: boolean }
export type Project = { id: string; name: string; named?: boolean; kind: Kind; createdAt: number; updatedAt: number; house?: HouseState; chat?: ChatLine[]; journey?: Journey }

const MAX = 200

// Projects live on the server (/api/projects), each under this browser's private key. This page keeps a copy in memory so every
// read is instant; saves go to the server right after, and changes made elsewhere (the contractor portal,
// another tab, admin) come back within ~1.5 s.
// This browser's private key: the server shows and saves only its homes (showroom staff with the admin PIN see all)
const OWNER = (() => {
  const fresh = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('')
  try { let k = localStorage.getItem('ird:owner'); if (!k || !/^[a-f0-9]{32}$/.test(k)) { k = fresh(); localStorage.setItem('ird:owner', k) } return k } catch { return fresh() }
})()
const who = (): Record<string, string> => {
  let pin: string | null = null
  try { pin = sessionStorage.getItem('abc-room-designer:admin-pin') } catch { /* storage blocked */ } // set by Admin.tsx after a correct PIN
  return pin ? { 'x-owner': OWNER, 'x-admin-pin': pin } : { 'x-owner': OWNER }
}
let cache: Project[] = []
let rev = -1
let saved = -1 // newest revision our own saves produced; older answers are ignored
const pending = new Map<string, ReturnType<typeof setTimeout>>()
const changed = () => { window.dispatchEvent(new Event('projects')); window.dispatchEvent(new Event('storage')) }

let asWho = ''
async function pull() {
  const h = who()
  if (JSON.stringify(h) !== asWho) { asWho = JSON.stringify(h); rev = -1 } // staff just signed in or out: fetch the whole list again
  const r = await fetch(`api/projects?rev=${rev}`, { cache: 'no-store', headers: h })
  if (r.status !== 200) return
  const j = await r.json() as { rev: number; list: Project[] }
  if (j.rev < saved) return
  rev = j.rev
  // keep this page's own unsaved edits; take everything else from the server
  const mine = new Map(cache.filter(p => pending.has(p.id)).map(p => [p.id, p]))
  cache = j.list.map(p => mine.get(p.id) ?? p)
  for (const p of mine.values()) if (!cache.some(x => x.id === p.id)) cache.unshift(p)
  cache.sort((x, y) => y.updatedAt - x.updatedAt)
  changed()
}
// Before the app shows anything: the projects, then a quiet refresh loop
export async function loadProjects() {
  try { await pull() } catch { /* server not reachable: start empty, the loop keeps trying */ }
  setInterval(() => { if (!document.hidden) pull().catch(() => {}) }, 1500)
}

function push(id: string) {
  clearTimeout(pending.get(id))
  pending.set(id, setTimeout(async () => {
    const p = cache.find(x => x.id === id)
    try {
      const r = await fetch(`api/projects/${id}`, p ? { method: 'PUT', headers: { ...who(), 'content-type': 'application/json' }, body: JSON.stringify(p) } : { method: 'DELETE', headers: who() })
      if (r.ok) saved = Math.max(saved, (await r.json()).rev)
    } catch { /* offline: try again shortly */ pending.delete(id); setTimeout(() => push(id), 3000); return }
    pending.delete(id)
  }, 250)) // a burst of saves (chat, drag) is sent once
}

export const listProjects = (): Project[] => cache
const write = (list: Project[]) => {
  const before = new Map(cache.map(p => [p.id, p]))
  cache = list.slice(0, MAX)
  for (const p of cache) if (before.get(p.id) !== p) push(p.id)
  for (const id of before.keys()) if (!cache.some(p => p.id === id)) push(id)
  changed()
}
export const getProject = (id: string) => listProjects().find(p => p.id === id) ?? null

export function newProject(kind: Kind): Project {
  const p: Project = { id: `h${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, name: 'New home', kind, createdAt: Date.now(), updatedAt: Date.now() }
  write([p, ...listProjects()])
  return p
}

// Save part of a project; it moves to the top of the list
export function saveProject(id: string, patch: Partial<Omit<Project, 'id' | 'createdAt'>>) {
  const list = listProjects()
  const i = list.findIndex(p => p.id === id)
  if (i < 0) return
  const p = { ...list[i], ...patch, updatedAt: Date.now() }
  if (!p.named) p.name = autoName(p)
  write([p, ...list.filter((_, j) => j !== i)])
}
export const renameProject = (id: string, name: string) => saveProject(id, { name: name.trim().slice(0, 60) || 'New home', named: !!name.trim() })
export const deleteProject = (id: string) => write(listProjects().filter(p => p.id !== id))

// A name from what the customer told Aria, e.g. "3 BHK · 40 × 60 ft"
export function autoName(p: Project): string {
  const h = p.house, t = new Set(h?.told ?? [])
  const parts: string[] = []
  if (h?.plan) parts.push(h.plan.name)
  else if (h && t.has('bedrooms')) parts.push(`${h.plot.bedrooms} BHK`)
  if (h && t.has('width') && t.has('depth')) parts.push(`${h.plot.widthFt} × ${h.plot.depthFt} ft`)
  if (!parts.length && p.journey?.land) parts.push(p.journey.land.place)
  return parts.join(' · ') || (p.kind === 'template' ? 'Template home' : p.kind === 'scratch' ? 'My home plan' : 'New home')
}

export const ago = (t: number) => {
  const m = Math.round((Date.now() - t) / 60000)
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
}

// Where the person is in their home: every step of their path, which are done, and the current one.
// AI projects: talk with Aria (needs, plan, products), then the build steps. Manual: the build steps of their track.
export type Step = { id: string; name: string; done: boolean }
export function projectSteps(p: Project): { steps: Step[]; at: number; current: Step | null; pct: number } {
  const h = p.house, j = p.journey, told = new Set(h?.told ?? [])
  const done = (id: StageId) => !!j?.done.includes(id)
  let steps: Step[]
  if (p.kind === 'ai') {
    const after: StageId[] = ['approvals', 'finance', 'contractor', 'build', 'inspect'] // land is part of step 1 (Plot & needs)
    steps = [
      { id: 'needs', name: 'Plot & family', done: !!h?.plan || (told.has('width') && told.has('depth') && told.has('bedrooms')) },
      { id: 'plan', name: 'Floor plan', done: !!h?.plan && !!h?.stage },
      // three steps of their own, like the plot and the plan: each is ticked when its 'Done, next' is pressed
      { id: 'paint', name: 'Wall paint', done: h?.stage === '3d' || !!h?.done?.includes('paint') },
      { id: 'tiles', name: 'Tiles', done: h?.stage === '3d' || !!h?.done?.includes('tiles') },
      { id: 'fittings', name: 'Fittings', done: h?.stage === '3d' || !!h?.done?.includes('fittings') },
      { id: 'furniture', name: 'Furniture', done: h?.stage === '3d' || !!h?.done?.includes('furniture') },
      { id: 'view3d', name: 'See it in 3D', done: h?.stage === '3d' && j?.track === 'ai' }, // done once they move on to the loan step
      ...after.map(id => ({ id, name: STAGES[id].name, done: done(id) && j?.track === 'ai' })),
    ]
  } else {
    const track = j?.track ?? (p.kind === 'template' ? 'template' : 'scratch')
    steps = TRACKS[track].stages.map(id => ({ id, name: STAGES[id].name, done: done(id) }))
  }
  const at = steps.findIndex(s => !s.done)
  const n = steps.filter(s => s.done).length
  // inside construction, count finished stages too
  const build = j && !done('build') ? progress(j.build).done / MILESTONES.length / steps.length : 0
  return { steps, at, current: at < 0 ? null : steps[at], pct: Math.round(Math.min(1, n / steps.length + build) * 100) }
}
