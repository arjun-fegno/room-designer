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
import Aria from './ui/Aria'
import LeadForm, { type LeadRequest } from './ui/LeadForm'
import ArQr from './ui/ArQr'

export type Screen = 'home' | 'room' | 'budget' | 'studio' | 'summary' | 'house'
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

const fresh = (): Session => ({ room: ROOMS[2], source: { kind: 'demo' }, budget: 200000, style: 'modern', design: {}, picks: {} })

const Prerender = lazy(() => import('./Prerender'))
const ArPage = lazy(() => import('./ar/ArPage'))
const Inbox = lazy(() => import('./ui/Inbox'))
const HousePlanner = lazy(() => import('./house/HousePlanner'))

export default function App() {
  const q = new URLSearchParams(location.search)
  if (import.meta.env.DEV && q.has('prerender')) return <Suspense><Prerender /><Snapshotter /></Suspense>
  if (q.has('ar')) return <Suspense fallback={null}><ArPage ids={q.get('ar') ?? ''} /></Suspense>
  if (q.has('inbox')) return <Suspense fallback={null}><Inbox /></Suspense>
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
    setS({ room: ROOMS.find(r => r.id === d.roomId) ?? ROOMS[2], source: { kind: 'demo' }, budget: d.budget, style: d.style, design: d.design, picks: d.picks })
    go('studio')
  }

  const [ariaOpen, setAriaOpen] = useState(false)
  const [lead, setLead] = useState<LeadRequest | null>(null)
  const [arOpen, setArOpen] = useState(false)
  const openLead = useCallback((notes: string, visit: boolean) => setLead({ source: 'aria', notes, visit }), [])
  const openAr = useCallback(() => setArOpen(true), [])

  const quickDemo = () => { setS(fresh()); go('studio') }
  const talkToAria = () => { setS(fresh()); go('studio'); setAriaOpen(true) }
  const restart = () => { setS(fresh()); go('room') }

  return (
    <div className="min-h-screen">
      <Header screen={screen} go={go} canJump={screen !== 'home' && screen !== 'house'} />
      {screen === 'home' && <Home start={() => go('room')} quickDemo={quickDemo} talk={talkToAria} wholeHome={() => go('house')} saved={saved} open={open} />}
      {screen === 'house' && <Suspense fallback={<div className="skeleton m-8 h-96 rounded-2xl" />}><HousePlanner home={() => go('home')} notify={notify} /></Suspense>}
      {screen === 'room' && <RoomStep s={s} update={update} next={() => go('budget')} notify={notify} />}
      {screen === 'budget' && <BudgetStep s={s} update={update} back={() => go('room')} next={() => go('studio')} />}
      {screen === 'studio' && <Studio s={s} update={update} notify={notify} finish={() => go('summary')} quote={() => setLead({ source: 'quote' })} ar={openAr} />}
      {screen === 'summary' && <Summary s={s} back={() => go('studio')} save={save} restart={restart} quote={() => setLead({ source: 'quote' })} />}
      {(screen === 'studio' || screen === 'summary') && <Aria s={s} update={update} openLead={openLead} openAr={openAr} open={ariaOpen} setOpen={setAriaOpen} />}
      {lead && <LeadForm s={s} req={lead} close={() => setLead(null)} />}
      {arOpen && <ArQr design={s.design} close={() => setArOpen(false)} />}
      <Toast toast={toast} />
      <Snapshotter />
    </div>
  )
}
