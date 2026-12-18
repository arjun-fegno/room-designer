// Which panes of the home screen are shown (your homes, chat, the 3D view, the selections). Saved, and shared with the top bar.
import { useSyncExternalStore } from 'react'

export type PaneId = 'projects' | 'chat' | 'view' | 'picks'
type Panes = Record<PaneId, boolean>
const KEY = 'ird:panes'
const DEFAULT: Panes = { projects: true, chat: true, view: true, picks: true }
let panes: Panes = (() => { try { return { ...DEFAULT, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } } catch { return DEFAULT } })()
const subs = new Set<() => void>()

export function togglePane(id: PaneId) {
  const next = { ...panes, [id]: !panes[id] }
  if (!next.chat && !next.view && !next.picks) return // keep at least one main pane
  panes = next; localStorage.setItem(KEY, JSON.stringify(panes)); subs.forEach(f => f())
}
export const usePanes = () => useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f) } }, () => panes)
