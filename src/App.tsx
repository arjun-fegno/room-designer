// Interio AI: every home is a project the customer builds by talking to Aria.
// Pages: projects, template picker, a project (Aria), plot / contractor details, contractor portal, admin.
import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import Home from './ui/Home'
import { newProject, saveProject, getProject } from './projects'
import { navigate, parse } from './route'
import type { Route } from './route'
import type { StageId } from './journey/journey'
import { Header, Toast } from './ui/common'

export type Screen = 'home' | 'house' | 'templates' | 'admin' | 'pro' | 'plot' | 'contractor'

const HousePlanner = lazy(() => import('./house/HousePlanner'))
const ContractorPortal = lazy(() => import('./ui/ContractorPortal'))
const Admin = lazy(() => import('./ui/Admin'))
const TemplatePicker = lazy(() => import('./journey/TemplatePicker'))
const PlotDetail = lazy(() => import('./ui/Details').then(m => ({ default: m.PlotDetail })))
const ContractorDetail = lazy(() => import('./ui/Details').then(m => ({ default: m.ContractorDetail })))
// Back from a detail page: the previous page if there is one in this tab, else home
const back = () => (history.length > 1 ? history.back() : (location.hash = '#/'))

export default function App() {
  // the address bar is the source of truth: Back, Forward, refresh and shared links all land on the right page
  const [route, setRoute] = useState<Route>(() => parse(location.hash))
  useEffect(() => { const f = () => { setRoute(parse(location.hash)); window.scrollTo({ top: 0 }) }; window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f) }, [])
  const [toast, setToast] = useState<{ text: string; tone?: 'good' | 'bad' } | null>(null)
  const notify = useCallback((text: string, tone?: 'good' | 'bad') => setToast({ text, tone }), [])
  useEffect(() => { if (toast) { const t = setTimeout(() => setToast(null), 3200); return () => clearTimeout(t) } }, [toast])

  const project = route.page === 'project' || route.page === 'build' ? getProject(route.id) : null
  const pid = project?.id ?? ''
  useEffect(() => { if ((route.page === 'project' || route.page === 'build') && !project) navigate({ page: 'home' }, true) }, [route, project])
  const screen: Screen = route.page === 'project' || route.page === 'build' ? (project ? 'house' : 'home') : route.page === 'legacy' ? 'home' : route.page
  const go = (sc: Screen) => navigate(sc === 'templates' ? { page: 'templates' } : sc === 'admin' ? { page: 'admin' } : { page: 'home' })
  const startHome = () => navigate({ page: 'project', id: newProject('ai').id })
  const openHome = (id: string) => navigate({ page: 'project', id })

  return (
    <div className="min-h-screen">
      {screen !== 'pro' && screen !== 'house' && <Header screen={screen} go={go} canJump={false} />}
      {screen === 'home' && <Home create={src => src === 'scratch' ? startHome() : go('templates')} openHome={openHome} />}
      {route.page === 'plot' && <Suspense fallback={null}><PlotDetail id={route.id} back={back} notify={notify} /></Suspense>}
      {route.page === 'contractor' && <Suspense fallback={null}><ContractorDetail id={route.id} back={back} /></Suspense>}
      {screen === 'admin' && <Suspense fallback={null}><Admin home={() => go('home')} /></Suspense>}
      {route.page === 'pro' && <Suspense fallback={null}><ContractorPortal projectId={route.id} notify={notify} /></Suspense>}
      {screen === 'templates' && <Suspense fallback={null}><TemplatePicker back={() => go('home')} pick={t => {
        // the chosen design becomes the starting house; Aria helps change it
        const p = newProject('ai')
        saveProject(p.id, { name: t.name, named: true, house: { plot: t.plot, budget: 600000, style: 'modern', plan: t.plan, design: {}, told: ['width', 'depth', 'floors', 'bedrooms', 'facing'] } })
        navigate({ page: 'project', id: p.id }, true)
      }} /></Suspense>}
      {screen === 'house' && <Suspense fallback={<div className="skeleton m-8 h-96 rounded-2xl" />}><HousePlanner key={pid} projectId={pid} stage={route.page === 'build' ? route.stage : undefined} home={() => go('home')} journey={st => navigate({ page: 'build', id: pid, stage: st as StageId | undefined })} openProject={openHome} newHome={startHome} notify={notify} /></Suspense>}
      <Toast toast={toast} />
    </div>
  )
}
