// Contractor portal (prototype, #/contractor): one demo login shows every contract on this device (any
// contractor). Post site updates with photos, mark a stage finished, see the owner's approval, feedback and
// payment, and answer the owner's messages.
// Everything is saved in the same project on this device, so the homeowner's Construction screen (another tab)
// changes at once. Not real accounts: for the demo every sample contractor uses PIN 1234.
import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Check, LogOut, MessageCircle, Pause, Play, Plus, Send, X } from 'lucide-react'
import { Logo } from './common'
import { useProjects } from './Projects'
import { listProjects, saveProject } from '../projects'
import type { Project } from '../projects'
import { cachedCatalog, loadCatalog } from '../lib/catalogApi'
import { navigate } from '../route'
import { MILESTONES, contractorAnswer, freshJourney, isTeam, manualQuotes, progress, stagePay } from '../journey/journey'
import type { Contractor, Journey, Quote } from '../journey/journey'
import { SITE_SAMPLES } from '../journey/siteSamples'

const DEMO_PIN = '1234'
const SESSION = 'ird:pro'
const lakh = (n: number) => `₹${(n / 100000).toFixed(1)} L`
const day = (t: number) => new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
const jOf = (p: Project): Journey => ({ ...freshJourney(), ...(p.journey ?? {}) })
const sqftOf = (p: Project) => p.house?.plan?.builtUpSqft ?? 1000
const entry = (j: Journey, id: string) => j.build[id] ?? { done: false, checked: [], notes: [] }

export default function ContractorPortal({ projectId, notify }: { projectId?: string; notify: (t: string, tone?: 'good' | 'bad') => void }) {
  const [list, setList] = useState<Contractor[]>(() => cachedCatalog('contractors'))
  useEffect(() => { loadCatalog('contractors').then(setList) }, [])
  const [inn, setIn] = useState(() => sessionStorage.getItem(SESSION) === '1')
  if (!inn) return <Login login={() => { sessionStorage.setItem(SESSION, '1'); setIn(true) }} />
  const logout = () => { sessionStorage.removeItem(SESSION); setIn(false); navigate({ page: 'pro' }) }
  return (
    <div className="min-h-dvh bg-paper">
      <header className="flex items-center justify-between border-b border-line bg-white px-5 py-3">
        <span className="flex items-center gap-3"><Logo /><span className="rounded-full bg-forest px-2.5 py-0.5 text-xs text-white">Contractor portal</span></span>
        <span className="flex items-center gap-3 text-sm"><span className="hidden text-ink-3 sm:inline">Demo contractor login</span><button onClick={logout} className="btn-ghost px-3 py-1.5 text-xs"><LogOut size={13} />Log out</button></span>
      </header>
      {projectId ? <Job list={list} projectId={projectId} notify={notify} /> : <Jobs list={list} />}
    </div>
  )
}

function Login({ login }: { login: () => void }) {
  const [user, setUser] = useState('contractor'), [pin, setPin] = useState(''), [bad, setBad] = useState(false)
  const go = () => { if (user.trim().toLowerCase() === 'contractor' && pin === DEMO_PIN) login(); else setBad(true) }
  return (
    <div className="grid min-h-dvh place-items-center bg-paper p-4">
      <div className="card w-full max-w-md p-6">
        <Logo />
        <h1 className="mt-5 font-serif text-3xl">Contractor portal</h1>
        <p className="mt-1 text-sm text-ink-2">Post site updates and photos for your contracts. The homeowner checks each stage, gives feedback and releases the payment.</p>
        <label className="mt-5 block text-sm"><span className="text-ink-2">User</span>
          <input value={user} onChange={e => { setUser(e.target.value); setBad(false) }} autoComplete="off" className="mt-1 w-full rounded-xl border border-line px-3 py-2.5 outline-none focus:border-forest" /></label>
        <label className="mt-3 block text-sm"><span className="text-ink-2">PIN</span>
          <input value={pin} onChange={e => { setPin(e.target.value.replace(/\D/g, '').slice(0, 6)); setBad(false) }} onKeyDown={e => { if (e.key === 'Enter') go() }} inputMode="numeric" type="password" autoComplete="off" className={`mt-1 w-full rounded-xl border px-3 py-2.5 outline-none focus:border-forest ${bad ? 'border-bad' : 'border-line'}`} /></label>
        {bad && <p className="mt-1 text-xs text-bad">Wrong user or PIN</p>}
        <button className="btn-primary mt-4 w-full" onClick={go}>Log in</button>
        <p className="mt-4 rounded-xl bg-cream p-3 text-xs text-ink-2">Demo login: user <b>contractor</b>, PIN <b>{DEMO_PIN}</b>. Not a real account.</p>
      </div>
    </div>
  )
}

// Every home on this device that has chosen a contractor
function Jobs({ list }: { list: Contractor[] }) {
  const all = useProjects().filter(p => p.kind === 'ai' && p.house?.plan)
  const jobs = all.filter(p => p.journey?.contractor && p.journey.contractorDeal?.agreed)
  const asks = all.flatMap(p => Object.entries(p.journey?.quotes ?? {}).filter(([, q]) => q.status !== 'declined' && q.status !== 'agreed').map(([cid, q]) => ({ p, cid, q, c: list.find(x => x.id === cid) })))
  const [manual, setManual] = useState(manualQuotes)
  useEffect(() => { const t = setInterval(() => window.dispatchEvent(new Event('projects')), 1500); return () => clearInterval(t) }, [])
  return (
    <main className="mx-auto max-w-5xl p-5">
      <div className="flex flex-wrap items-end justify-between gap-3"><div><h1 className="font-serif text-3xl">Quote requests</h1><p className="text-sm text-ink-3">Homeowners asking for your price. Send a quote, then accept or counter their offer.</p></div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-forest" checked={manual} onChange={e => { localStorage.setItem('ird:pro-manual', e.target.checked ? '1' : '0'); setManual(e.target.checked) }} />Answer quotes myself (off: sample contractors reply by themselves)</label></div>
      {!asks.length && <p className="card mt-4 p-5 text-sm text-ink-2">No open requests. When a homeowner asks for quotes, they appear here.</p>}
      <div className="mt-4 grid gap-3 md:grid-cols-2">{asks.map(({ p, cid, q, c }) => c && <Ask key={p.id + cid} p={p} c={c} q={q} />)}</div>
      <h1 className="mt-10 font-serif text-3xl">Contracts</h1>
      <p className="text-sm text-ink-3">Homes where the owner chose a contractor. Open one to post site updates.</p>
      {!jobs.length && <p className="card mt-4 p-5 text-sm text-ink-2">No contracts yet. When a homeowner chooses a contractor in the Contractor step, the home appears here.</p>}
      <div className="mt-4 grid gap-3 md:grid-cols-2">{jobs.map(p => <JobCard key={p.id} p={p} c={list.find(x => x.id === p.journey!.contractor)} />)}</div>
    </main>
  )
}
// One homeowner's request to one contractor: send the quote, then answer their offers
function Ask({ p, c, q }: { p: Project; c: Contractor; q: Quote }) {
  const sq = sqftOf(p), base = Math.round(c.rate * sq), [amt, setAmt] = useState(String(q.status === 'asked' ? base : Math.round((q.amount + (q.log.filter(x => x.by === 'you' && x.amount).at(-1)?.amount ?? q.amount)) / 2)))
  const answer = (a: Parameters<typeof contractorAnswer>[2]) => { const cur = listProjects().find(x => x.id === p.id); if (cur) saveProject(p.id, { journey: contractorAnswer(jOf(cur), c.id, a) }) }
  const offer = q.log.filter(x => x.by === 'you' && x.amount).at(-1)?.amount
  return (
    <div className="card p-4 text-sm">
      <div className="flex items-center justify-between gap-2"><b className="font-medium">{p.name}</b><span className="rounded-full bg-cream px-2 py-0.5 text-xs">to {c.name}</span></div>
      <p className="text-ink-3">{p.house?.plan?.name} · {sq.toLocaleString('en-IN')} sq.ft · your rate {lakh(base)}</p>
      {q.status === 'asked' && <p className="mt-2">The owner asks for your price.</p>}
      {q.status === 'offer' && <p className="mt-2">You quoted {lakh(q.amount)}. The owner offers <b>{lakh(offer!)}</b>.</p>}
      {(q.status === 'quoted' || q.status === 'counter') && <p className="mt-2 text-ink-3">You sent {lakh(q.amount)}. Waiting for the owner.</p>}
      {(q.status === 'asked' || q.status === 'offer') && <div className="mt-3 flex flex-wrap items-center gap-2">
        {q.status === 'offer' && <button className="btn-primary px-3 py-1.5 text-xs" onClick={() => answer({ kind: 'accept' })}>Accept {lakh(offer!)}</button>}
        <span className="flex items-center gap-1 rounded-xl border border-line pl-2 text-xs">₹<input value={amt} onChange={e => setAmt(e.target.value.replace(/\D/g, '').slice(0, 9))} inputMode="numeric" className="w-24 bg-transparent py-1.5 outline-none" aria-label="Your price" /><button className="px-2 py-1.5 font-medium text-forest" onClick={() => answer(q.status === 'asked' ? { kind: 'quote', amount: +amt, months: c.months, text: `${c.months} months, full structure and finishing` } : { kind: 'counter', amount: +amt })}>{q.status === 'asked' ? 'Send quote' : 'Counter'}</button></span>
        <button className="btn-ghost px-3 py-1.5 text-xs" onClick={() => answer({ kind: 'decline' })}>Decline</button>
      </div>}
    </div>
  )
}

function JobCard({ p, c }: { p: Project; c?: Contractor }) {
  const j = jOf(p), pr = progress(j.build), unread = (j.messages?.[j.contractor!] ?? []).filter(m => m.from === 'you').length
  const waiting = MILESTONES.find(m => entry(j, m.id).ready && !entry(j, m.id).approved)
  return (
    <button onClick={() => navigate({ page: 'pro', id: p.id })} className="card p-4 text-left transition hover:shadow-md">
      <span className="flex items-center justify-between"><b className="font-medium">{p.name}</b><span className="text-sm">{lakh(j.contractorDeal.agreed ?? Math.round((c?.rate ?? 2000) * sqftOf(p)))}</span></span>
      <span className="block text-sm text-ink-3">{c ? `${c.name} · ${isTeam(c) ? 'Team' : 'Individual'} · ` : ''}{p.house?.plan?.name} · {sqftOf(p).toLocaleString('en-IN')} sq.ft</span>
      <span className="mt-3 block h-2 overflow-hidden rounded-full bg-cream"><span className="block h-full bg-good" style={{ width: `${pr.pct}%` }} /></span>
      <span className="mt-2 flex flex-wrap gap-2 text-xs text-ink-2"><span>{pr.pct}% · {pr.next ? `now: ${pr.next.name}` : 'structure complete'}</span>{waiting && <span className="rounded-full bg-sand px-2 text-ink">waiting for owner's check</span>}{unread > 0 && <span className="rounded-full bg-forest/10 px-2 text-forest">{unread} messages</span>}</span>
    </button>
  )
}

function Job({ list, projectId, notify }: { list: Contractor[]; projectId: string; notify: (t: string, tone?: 'good' | 'bad') => void }) {
  const p = useProjects().find(x => x.id === projectId)
  const [tab, setTab] = useState<'site' | 'chat'>('site')
  const [auto, setAuto] = useState(false)
  useEffect(() => { const t = setInterval(() => window.dispatchEvent(new Event('projects')), 1500); return () => clearInterval(t) }, [])
  if (!p) return <main className="p-8 text-center text-ink-2">This home is not on this device. <button className="underline" onClick={() => navigate({ page: 'pro' })}>Back</button></main>
  const j = jOf(p), c = list.find(x => x.id === j.contractor)
  if (!c) return <main className="p-8 text-center text-ink-2">This home has no contractor yet. <button className="underline" onClick={() => navigate({ page: 'pro' })}>Back</button></main>
  const total = j.contractorDeal.agreed ?? Math.round(c.rate * sqftOf(p)), paid = MILESTONES.filter(m => entry(j, m.id).done).reduce((t, m) => t + stagePay(total, m.id), 0)
  // always change the latest saved journey (the owner may have approved or paid in the other tab meanwhile)
  const save = (change: (j: Journey) => Journey) => { const cur = listProjects().find(x => x.id === projectId); if (cur) saveProject(projectId, { journey: change(jOf(cur)) }) }
  const pr = progress(j.build)
  return (
    <main className="mx-auto max-w-6xl p-5">
      <button onClick={() => navigate({ page: 'pro' })} className="mb-3 flex items-center gap-1 text-sm text-ink-3 hover:text-ink"><ArrowLeft size={14} />All projects</button>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="font-serif text-3xl">{p.name}</h1><p className="text-sm text-ink-3"><b className="text-ink">{c.name}</b> · {p.house?.plan?.name} · {sqftOf(p).toLocaleString('en-IN')} sq.ft · agreed {lakh(j.contractorDeal.agreed ?? Math.round(c.rate * sqftOf(p)))}</p></div>
        <div className="flex gap-1 rounded-full bg-white p-1 text-sm">{(['site', 'chat'] as const).map(t => <button key={t} onClick={() => setTab(t)} className={`rounded-full px-4 py-1.5 ${tab === t ? 'bg-forest text-white' : 'text-ink-2'}`}>{t === 'site' ? 'Site updates' : <span className="flex items-center gap-1.5"><MessageCircle size={14} />Messages</span>}</button>)}</div>
      </div>
      <div className="mt-5 grid gap-5 lg:grid-cols-[260px_minmax(0,1fr)]">
        <aside className="card h-fit p-4 text-sm">
          <p className="font-serif text-3xl">{pr.pct}%</p>
          <ol className="mt-3 space-y-1.5">{MILESTONES.map(m => { const e = entry(j, m.id); return <li key={m.id} className="flex items-center gap-2"><span className={`grid size-5 place-items-center rounded-full ${e.done ? 'bg-good text-white' : e.ready ? 'bg-brass text-white' : 'border border-line'}`}>{e.done && <Check size={11} />}</span><span className="flex-1">{m.name}</span><span className="text-xs text-ink-3">{e.done ? `paid ${lakh(stagePay(total, m.id))}` : e.approved ? 'approved, payment due' : e.ready ? "owner's check" : e.notes.length ? 'working' : ''}</span></li> })}</ol>
          <p className="mt-3 border-t border-line pt-3">Received <b>{lakh(paid)}</b> of {lakh(total)}</p>
          <button onClick={() => setAuto(a => !a)} className={`mt-4 w-full ${auto ? 'btn-ghost' : 'btn-primary'}`}>{auto ? <><Pause size={15} />Stop demo run</> : <><Play size={15} />Demo: run sample progress</>}</button>
          <p className="mt-2 text-xs text-ink-3">Posts the sample updates and photos stage by stage. It waits while a finished stage is with the owner for checking.</p>
        </aside>
        {tab === 'site' ? <Site pid={projectId} j={j} save={save} c={c} total={total} notify={notify} auto={auto} stopAuto={() => setAuto(false)} /> : <Chat j={j} save={save} c={c} owner={p.name} />}
      </div>
    </main>
  )
}

// Which sample update comes next: stage by stage, each stage's samples in turn, the last one marks it finished
function nextSample(j: Journey) {
  for (const m of MILESTONES) {
    const e = entry(j, m.id); if (e.done) continue
    if (e.ready) return { wait: m }
    const posted = e.notes.filter(n => n.by === 'contractor').length, list = SITE_SAMPLES[m.id] ?? []
    const s = list[Math.min(posted, list.length - 1)]
    return { m, s, last: posted >= list.length - 1 }
  }
  return {}
}

function Site({ pid, j, save, c, total, notify, auto, stopAuto }: { pid: string; j: Journey; save: (f: (j: Journey) => Journey) => void; c: Contractor; total: number; notify: (t: string, tone?: 'good' | 'bad') => void; auto: boolean; stopAuto: () => void }) {
  const ns = nextSample(j)
  const [stage, setStage] = useState(ns.m?.id ?? MILESTONES[0].id)
  const [text, setText] = useState(ns.s?.text ?? ''), [photos, setPhotos] = useState<string[]>(ns.s?.photos ?? []), [finished, setFinished] = useState(!!ns.last)
  // refill the form with the next sample whenever the site moves on
  const key = `${ns.m?.id}-${ns.m ? entry(j, ns.m.id).notes.length : 0}`
  useEffect(() => { if (ns.m) { setStage(ns.m.id); setText(ns.s?.text ?? ''); setPhotos(ns.s?.photos ?? []); setFinished(!!ns.last) } }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  const post = (at: { stage: string; text: string; photos: string[]; finished: boolean }) => {
    save(j => { const e = entry(j, at.stage); return { ...j, build: { ...j.build, [at.stage]: { ...e, notes: [...e.notes, { at: Date.now(), by: 'contractor', text: at.text, photos: at.photos }], ...(at.finished ? { ready: true } : {}) } } } })
  }
  // demo run: one sample update every 2.5 s; pauses while the owner checks a finished stage
  const jr = useRef(Object.assign({ current: j }, { pid })).current; jr.current = j
  useEffect(() => {
    if (!auto) return
    const t = setInterval(() => {
      const cur = listProjects().find(x => x.id === jr.pid); const n = nextSample(cur ? jOf(cur) : jr.current)
      if (n.wait) return
      if (!n.m || !n.s) { stopAuto(); notify('All stages posted', 'good'); return }
      post({ stage: n.m.id, text: n.s.text, photos: n.s.photos, finished: !!n.last })
    }, 2500)
    return () => clearInterval(t)
  }, [auto]) // eslint-disable-line react-hooks/exhaustive-deps
  const add = (fs: FileList | null) => {
    if (!fs) return
    Promise.all([...fs].slice(0, 6 - photos.length).map(f => new Promise<string>((ok, bad) => { const img = new Image(), u = URL.createObjectURL(f); img.onload = () => { const k = Math.min(1, 760 / Math.max(img.width, img.height)), cv = document.createElement('canvas'); cv.width = img.width * k; cv.height = img.height * k; cv.getContext('2d')!.drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(u); ok(cv.toDataURL('image/jpeg', 0.66)) }; img.onerror = () => bad(new Error('bad')); img.src = u })))
      .then(out => setPhotos(x => [...x, ...out].slice(0, 6)), () => notify('Could not read that photo', 'bad'))
  }
  const feed = useMemo(() => MILESTONES.flatMap(m => entry(j, m.id).notes.map(n => ({ m, n }))).sort((a, b) => b.n.at - a.n.at), [j])
  const reviews = MILESTONES.filter(m => entry(j, m.id).approved).map(m => ({ m, e: entry(j, m.id) })).reverse()
  return (
    <div className="min-w-0 space-y-4">
      {reviews.length > 0 && <div className="card p-4 text-sm"><p className="label">Owner's approvals and feedback</p>
        <ul className="mt-2 space-y-2">{reviews.map(({ m, e }) => <li key={m.id} className="flex flex-wrap items-start gap-2 rounded-xl bg-cream p-2.5"><span className="flex-1"><b>{m.name}</b> <span className="text-brass">{'★'.repeat(e.rating ?? 0)}</span>{e.feedback && <span className="block text-ink-2">“{e.feedback}”</span>}</span><span className={`rounded-full px-2.5 py-0.5 text-xs ${e.done ? 'bg-good text-white' : 'bg-sand text-ink'}`}>{e.done ? `Paid ${lakh(stagePay(total, m.id))}${e.paidAt ? ` · ${day(e.paidAt)}` : ''}` : `Approved · ${lakh(stagePay(total, m.id))} payment due`}</span></li>)}</ul></div>}
      <div className="card p-4 text-sm">
        <p className="label">Post an update</p>
        {ns.wait && <p className="mt-2 rounded-xl bg-sand/50 p-2.5 text-ink-2"><b>{ns.wait.name}</b> is with the owner for checking. You can post more photos meanwhile.</p>}
        <div className="mt-2 grid gap-2 sm:grid-cols-[180px_minmax(0,1fr)]">
          <select value={stage} onChange={e => setStage(e.target.value)} className="rounded-xl border border-line bg-white px-3 py-2">{MILESTONES.map(m => <option key={m.id} value={m.id} disabled={entry(j, m.id).done}>{m.name}{entry(j, m.id).done ? ' (paid)' : ''}</option>)}</select>
          <textarea value={text} onChange={e => setText(e.target.value.slice(0, 300))} rows={2} placeholder="What was done today" className="rounded-xl border border-line px-3 py-2 outline-none focus:border-forest" />
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {photos.map((ph, i) => <span key={i} className="relative"><img src={ph} alt="" className="size-16 rounded-lg object-cover" /><button onClick={() => setPhotos(x => x.filter((_, k) => k !== i))} className="absolute -right-1.5 -top-1.5 rounded-full bg-ink p-0.5 text-white" aria-label="Remove photo"><X size={11} /></button></span>)}
          {photos.length < 6 && <label className="grid size-16 cursor-pointer place-items-center rounded-lg border border-dashed border-line text-ink-3 hover:bg-cream"><Plus size={18} /><input type="file" accept="image/*" multiple className="hidden" onChange={e => add(e.target.files)} /></label>}
          <label className="ml-auto flex items-center gap-2"><input type="checkbox" className="accent-forest" checked={finished} onChange={e => setFinished(e.target.checked)} />Stage finished: send for owner's check</label>
          <button className="btn-primary px-4 py-2" onClick={() => { if (!text.trim() && !photos.length) return notify('Write the update or add a photo', 'bad'); post({ stage, text: text.trim(), photos, finished }); notify(finished ? 'Sent to the owner for checking' : 'Update posted', 'good') }}>Post update</button>
        </div>
        <p className="mt-2 text-xs text-ink-3">The form is filled with sample text and photos for the demo. Change anything or add your own photos.</p>
      </div>
      <ol className="space-y-3">{feed.map(({ m, n }) => (
        <li key={m.id + n.at} className={`card p-3 text-sm ${n.by === 'you' ? 'border-brass/40 bg-sand/20' : ''}`}>
          <span className="flex flex-wrap items-center gap-2 text-xs text-ink-3"><b className="text-ink">{n.by === 'you' ? 'Homeowner' : c.name}</b>· {day(n.at)}<span className="rounded-full bg-cream px-2 text-ink-2">{m.name}</span></span>
          <p className="mt-1">{n.text}</p>
          {!!n.photos?.length && <div className="mt-2 flex gap-2">{n.photos.map((ph, i) => <img key={i} src={ph} alt="" className="h-16 w-24 rounded-lg object-cover" />)}</div>}
        </li>))}</ol>
    </div>
  )
}

function Chat({ j, save, c, owner }: { j: Journey; save: (f: (j: Journey) => Journey) => void; c: Contractor; owner: string }) {
  const msgs = j.messages?.[c.id] ?? [], [t, setT] = useState('')
  const send = () => { const x = t.trim(); if (!x) return; save(j => ({ ...j, messages: { ...j.messages, [c.id]: [...(j.messages?.[c.id] ?? []), { from: 'them', text: x.slice(0, 500), at: Date.now() }] } })); setT('') }
  return (
    <div className="card flex h-[560px] flex-col overflow-hidden">
      <div className="border-b border-line px-4 py-3 font-medium">{owner}: homeowner</div>
      <div className="flex-1 space-y-2 overflow-y-auto p-4 text-sm">
        {!msgs.length && <p className="text-ink-3">No messages yet.</p>}
        {/* from the contractor's side: 'them' is you (the contractor), 'you' is the homeowner */}
        {msgs.map((m, i) => <div key={i} className={`max-w-[80%] rounded-2xl px-3 py-2 ${m.from === 'them' ? 'ml-auto bg-forest text-white' : 'bg-cream'}`}>{m.text}</div>)}
      </div>
      <div className="flex gap-2 border-t border-line p-3"><input value={t} onChange={e => setT(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') send() }} placeholder="Reply to the homeowner" className="min-w-0 flex-1 rounded-xl border border-line px-3 py-2 outline-none focus:border-forest" /><button className="btn-primary px-3" onClick={send} aria-label="Send"><Send size={15} /></button></div>
    </div>
  )
}

