import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { ROOMS } from './lib/catalogue'
import type { Room, Style } from './lib/catalogue'
import type { Design } from './lib/engine'
import { Snapshotter } from './three/snapshot'
import Home from './ui/Home'
import RoomStep from './ui/RoomStep'
import BudgetStep from './ui/BudgetStep'
import Studio from './ui/Studio'
import Summary from './ui/Summary'
import { Header, Toast } from './ui/common'

export type Screen = 'home' | 'room' | 'budget' | 'studio' | 'summary'
export type Source = { kind: 'demo' } | { kind: 'upload'; photos: string[] }

export type Session = {
  room: Room
  source: Source
  budget: number
  style: Style
  design: Design
  picks: Design // products the customer chose themselves; plans keep them
}

export type Saved = { id: string; name: string; savedAt: number; roomId: string; budget: number; style: Style; design: Design; picks: Design }
const SAVED_KEY = 'abc-room-designer:saved'
export const loadSaved = (): Saved[] => { try { return JSON.parse(localStorage.getItem(SAVED_KEY) || '[]') } catch { return [] } }

const fresh = (): Session => ({ room: ROOMS[1], source: { kind: 'demo' }, budget: 200000, style: 'modern', design: {}, picks: {} })

const Prerender = lazy(() => import('./Prerender'))

export default function App() {
  if (import.meta.env.DEV && location.search.includes('prerender')) return <Suspense><Prerender /><Snapshotter /></Suspense>
  return <Main />
}

function Main() {
  const [screen, setScreen] = useState<Screen>('home')
  const [s, setS] = useState<Session>(fresh)
  const [toast, setToast] = useState<{ text: string; tone?: 'good' | 'bad' } | null>(null)
  const [saved, setSaved] = useState<Saved[]>(loadSaved)

  const notify = useCallback((text: string, tone?: 'good' | 'bad') => setToast({ text, tone }), [])
  const update = useCallback((patch: Partial<Session>) => setS(prev => ({ ...prev, ...patch })), [])
  const go = (sc: Screen) => { setScreen(sc); window.scrollTo({ top: 0, behavior: 'smooth' }) }
  useEffect(() => { if (toast) { const t = setTimeout(() => setToast(null), 3200); return () => clearTimeout(t) } }, [toast])

  const save = () => {
    const entry: Saved = { id: String(Date.now()), name: `${s.room.name} · ${new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`, savedAt: Date.now(), roomId: s.room.id, budget: s.budget, style: s.style, design: s.design, picks: s.picks }
    const next = [entry, ...saved].slice(0, 12)
    try {
      localStorage.setItem(SAVED_KEY, JSON.stringify(next))
      setSaved(next)
      notify('Design saved on this device', 'good')
    } catch { notify('Could not save — browser storage is full or disabled', 'bad') }
  }

  const open = (d: Saved) => {
    setS({ room: ROOMS.find(r => r.id === d.roomId) ?? ROOMS[1], source: { kind: 'demo' }, budget: d.budget, style: d.style, design: d.design, picks: d.picks })
    go('studio')
  }

  const quickDemo = () => { setS({ ...fresh(), room: ROOMS[1] }); go('studio') }
  const restart = () => { setS(fresh()); go('room') }

  return (
    <div className="min-h-screen">
      <Header screen={screen} go={go} canJump={screen !== 'home'} />
      {screen === 'home' && <Home start={() => go('room')} quickDemo={quickDemo} saved={saved} open={open} />}
      {screen === 'room' && <RoomStep s={s} update={update} next={() => go('budget')} notify={notify} />}
      {screen === 'budget' && <BudgetStep s={s} update={update} back={() => go('room')} next={() => go('studio')} />}
      {screen === 'studio' && <Studio s={s} update={update} notify={notify} finish={() => go('summary')} />}
      {screen === 'summary' && <Summary s={s} back={() => go('studio')} save={save} restart={restart} />}
      <Toast toast={toast} />
      <Snapshotter />
    </div>
  )
}
