// Page addresses (hash routes, so the built app works from any URL path and on static hosting):
//   #/                      your projects
//   #/new/template          pick a template (template + AI)
//   #/p/<id>                a project: the chat with Aria, or the build steps for a manual project
//   #/p/<id>/build[/<stage>] the build steps (land, loan, approvals, contractor, construction, handover)
//   #/plot/<id>, #/contractor/<id>  details: photos, rating, demand and bids / reviews
//   #/contractor[/p/<projectId>] contractor portal (demo login): all contracts, site updates, owner feedback, payments
//   #/admin                 showroom admin: plots for sale and contractors (PIN)
//   #/room, #/studio, ...   the older bathroom screens
import type { StageId } from './journey/journey'

export type Route =
  | { page: 'home' }
  | { page: 'templates' }
  | { page: 'admin' }
  | { page: 'pro'; id?: string }
  | { page: 'plot'; id: string }
  | { page: 'contractor'; id: string }
  | { page: 'project'; id: string }
  | { page: 'build'; id: string; stage?: StageId }
  | { page: 'legacy'; screen: 'room' | 'budget' | 'studio' | 'summary' }

const STAGES: StageId[] = ['choose', 'finance', 'land', 'needs', 'design', 'approvals', 'contractor', 'build', 'inspect']
const LEGACY = ['room', 'budget', 'studio', 'summary'] as const
const ID = /^[a-z0-9]{4,40}$/

export function parse(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent)
  if (parts[0] === 'new' && parts[1] === 'template') return { page: 'templates' }
  if (parts[0] === 'admin') return { page: 'admin' }
  if (parts[0] === 'contractor' && !parts[1]) return { page: 'pro' }
  if (parts[0] === 'contractor' && parts[1] === 'p' && parts[2] && ID.test(parts[2])) return { page: 'pro', id: parts[2] }
  if ((parts[0] === 'plot' || parts[0] === 'contractor') && parts[1] && /^[a-z0-9]{1,40}$/.test(parts[1])) return { page: parts[0], id: parts[1] }
  if (parts[0] === 'p' && parts[1] && ID.test(parts[1])) {
    if (parts[2] === 'build') return { page: 'build', id: parts[1], stage: STAGES.includes(parts[3] as StageId) ? parts[3] as StageId : undefined }
    return { page: 'project', id: parts[1] }
  }
  if ((LEGACY as readonly string[]).includes(parts[0])) return { page: 'legacy', screen: parts[0] as (typeof LEGACY)[number] }
  return { page: 'home' }
}

export function format(r: Route): string {
  switch (r.page) {
    case 'home': return '#/'
    case 'templates': return '#/new/template'
    case 'admin': return '#/admin'
    case 'pro': return `#/contractor${r.id ? `/p/${r.id}` : ''}`
    case 'plot': return `#/plot/${r.id}`
    case 'contractor': return `#/contractor/${r.id}`
    case 'project': return `#/p/${r.id}`
    case 'build': return `#/p/${r.id}/build${r.stage ? `/${r.stage}` : ''}`
    case 'legacy': return `#/${r.screen}`
  }
}

// Go to a page. replace = swap the current history entry (for redirects), so Back skips it.
export function navigate(r: Route, replace = false) {
  const h = format(r)
  if (location.hash === h) return
  if (replace) { history.replaceState(null, '', h); window.dispatchEvent(new HashChangeEvent('hashchange')) }
  else location.hash = h
}
