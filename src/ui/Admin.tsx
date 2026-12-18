import { useEffect, useState } from 'react'
import { HardHat, LayoutGrid, Paintbrush, Loader2, Lock, MapPin, Pencil, Plus, Sofa, Sparkles, Tags, Trash2, X } from 'lucide-react'
import { layoutPlan, specToLayout } from '../house/house'
import type { PlanTemplate } from '../house/house'
import type { Paint } from '../house/paint'
import { PlanFloors } from '../house/PlanSvg'
import { HOUSE_PHOTOS, MILESTONES, lakh, photoUrl, progress, samplePhotos, stagePay } from '../journey/journey'
import { listProjects } from '../projects'
import PlotPhotos from './PlotPhotos'
import type { Contractor, Land } from '../journey/journey'
import { cachedCatalog, loadCatalog, removeItem, saveItem } from '../lib/catalogApi'
import { ROOMS, SAMPLE_FURNITURE } from '../furniture/furniture'
import type { Furniture, FurnitureCategory } from '../furniture/furniture'
import type { CatalogType } from '../lib/catalogApi'

// Showroom admin: the plots for sale and contractors that customers see, and that Aria suggests.
type Field = { k: string; label: string; type?: 'number' | 'check' | 'photos' | 'list' | 'demand' | 'long' | 'category' | 'room' | 'style' | 'plan' | 'colour'; wide?: boolean; hint?: string }
const FIELDS: Record<CatalogType, Field[]> = {
  plots: [
    { k: 'place', label: 'Place', wide: true, hint: 'e.g. Kakkanad, Ernakulam' },
    { k: 'widthFt', label: 'Width (ft)', type: 'number' }, { k: 'depthFt', label: 'Depth (ft)', type: 'number' },
    { k: 'cents', label: 'Cents (blank = from size)', type: 'number' }, { k: 'pricePerCent', label: 'Price per cent (₹)', type: 'number' },
    { k: 'road', label: 'Road', hint: 'e.g. 6 m road' }, { k: 'note', label: 'Note', wide: true, hint: 'e.g. Corner plot, near school' },
    { k: 'rating', label: 'Area rating (0–5)', type: 'number' }, { k: 'demand', label: 'Demand', type: 'demand' },
    { k: 'facing', label: 'Facing', hint: 'East' }, { k: 'views', label: 'Views', type: 'number' },
    { k: 'about', label: 'About the plot', type: 'long', wide: true },
    { k: 'nearby', label: 'Nearby (one per line)', type: 'list', wide: true, hint: 'School 1 km' },
    { k: 'photos', label: 'Photo links (one per line, https)', type: 'photos', wide: true },
  ],
  contractors: [
    { k: 'name', label: 'Name', wide: true }, { k: 'place', label: 'Place' },
    { k: 'rate', label: 'Rate per sq.ft (₹)', type: 'number' }, { k: 'months', label: 'Months to build', type: 'number' },
    { k: 'rating', label: 'Rating (0–5)', type: 'number' }, { k: 'jobs', label: 'Homes built', type: 'number' },
    { k: 'since', label: 'Working since (year)', type: 'number' }, { k: 'licensed', label: 'Licensed', type: 'check' },
    { k: 'team', label: 'Crew size (1 = individual, works alone)', type: 'number' },
    { k: 'about', label: 'About', type: 'long', wide: true },
    { k: 'skills', label: 'Good at (one per line)', type: 'list', wide: true, hint: 'Traditional roofs' },
    { k: 'photos', label: 'Photos of their homes (one per line, https)', type: 'photos', wide: true },
  ],
  furniture: [
    { k: 'name', label: 'Name', wide: true, hint: 'e.g. Teak 3-seater sofa' },
    { k: 'category', label: 'Category', type: 'category' }, { k: 'price', label: 'Price (₹)', type: 'number' },
    { k: 'brand', label: 'Brand' }, { k: 'style', label: 'Style', type: 'style' },
    { k: 'size', label: 'Size', hint: '210 × 85 cm' }, { k: 'rating', label: 'Rating (0–5)', type: 'number' },
    { k: 'stock', label: 'In stock', type: 'number' },
    { k: 'about', label: 'About', type: 'long', wide: true },
    { k: 'photos', label: 'Photo links (one per line, https)', type: 'photos', wide: true },
    { k: 'model', label: '3D model link (.gltf or .glb, optional)', wide: true, hint: 'https://…/model.glb' },
  ],
  paints: [
    { k: 'name', label: 'Colour name', hint: 'e.g. Warm sand' },
    { k: 'hex', label: 'Colour', type: 'colour' },
    { k: 'brand', label: 'Brand & range', wide: true, hint: 'e.g. Asian Paints Royale' },
    { k: 'rate', label: 'Price per sq.ft (₹)', type: 'number', hint: '2 coats with primer and labour' },
    { k: 'mood', label: 'Feel', hint: 'e.g. calm, good for bedrooms' },
  ],
  plans: [
    { k: 'name', label: 'Plan name', wide: true, hint: 'e.g. 3 BHK with ground-floor room for parents' },
    { k: 'about', label: 'About', wide: true, hint: 'One line customers and Aria see' },
    { k: 'spec', label: 'Layout', type: 'plan', wide: true },
  ],
  categories: [
    { k: 'name', label: 'Category name', wide: true, hint: 'e.g. Sofas' },
    { k: 'room', label: 'Room', type: 'room', wide: true },
  ],
}
type AnyItem = Land | Contractor | Furniture | FurnitureCategory | PlanTemplate | Paint
const TABS: { id: CatalogType; name: string; one: string; icon: typeof MapPin }[] = [
  { id: 'plots', name: 'Plots', one: 'plot', icon: MapPin }, { id: 'contractors', name: 'Contractors', one: 'contractor', icon: HardHat },
  { id: 'furniture', name: 'Furniture & fittings', one: 'item', icon: Sofa }, { id: 'categories', name: 'Rooms & categories', one: 'category', icon: Tags },
  { id: 'plans', name: 'Plan templates', one: 'plan template', icon: LayoutGrid },
  { id: 'paints', name: 'Paint colours', one: 'colour', icon: Paintbrush },
]
const TITLE: Record<CatalogType, string> = { plots: 'Plots for sale', contractors: 'Contractors', furniture: 'Furniture & fittings', categories: 'Rooms & categories', plans: 'Plan templates', paints: 'Paint colours & prices' }
const PIN_KEY = 'abc-room-designer:admin-pin'

const SAMPLE_PLOT = { widthFt: 45, depthFt: 70, facing: 'East' as const, bedrooms: 3 as const }
// Plan layout: describe it and let AI draw it, or edit the JSON. Shows a live preview on a 45 x 70 ft plot.
function PlanField({ value, set, pin }: { value: string; set: (v: string) => void; pin: string }) {
  const [describe, setDescribe] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  let preview: ReturnType<typeof layoutPlan> | null = null
  try { const l = value ? specToLayout(JSON.parse(value)) : null; preview = l ? (l.layout ? layoutPlan(SAMPLE_PLOT, l.layout) : { error: l.error }) : null } catch { preview = { error: 'Not valid JSON' } }
  const draw = async () => {
    setBusy(true); setErr('')
    try {
      const r = await fetch('api/design-plan', { method: 'POST', headers: { 'content-type': 'application/json', 'x-admin-pin': pin }, body: JSON.stringify({ describe }) })
      const j = await r.json(); if (!r.ok) throw new Error(j.error || 'Could not draw')
      set(JSON.stringify(j.spec, null, 1))
    } catch (e) { setErr(e instanceof Error ? e.message : 'Could not draw') }
    setBusy(false)
  }
  return (
    <div className="col-span-2 space-y-2">
      <span className="text-ink-2">Describe it and AI draws the layout</span>
      <div className="flex gap-2">
        <input value={describe} onChange={e => setDescribe(e.target.value.slice(0, 1000))} placeholder="e.g. 3 BHK, two floors, parents' bedroom downstairs, pooja room, car parking" className="min-w-0 flex-1 rounded-xl border border-line bg-white px-3 py-2 outline-none focus:border-forest" />
        <button type="button" onClick={draw} disabled={busy || describe.trim().length < 5} className="btn-ghost shrink-0 px-3">{busy ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}Draw</button>
      </div>
      {err && <p className="text-xs text-bad">{err}</p>}
      <div className="rounded-xl border border-line bg-white p-2">{preview?.plan ? <PlanFloors plan={preview.plan} compact className={`pointer-events-none h-52 w-full ${preview.plan.floors === 2 ? 'grid-cols-2' : ''}`} /> : <p className="p-6 text-center text-xs text-ink-3">{preview?.error ?? 'No layout yet'}</p>}</div>
      <details><summary className="cursor-pointer text-xs text-ink-3">Edit layout JSON</summary><textarea rows={8} value={value} onChange={e => set(e.target.value)} className="mt-1 w-full rounded-xl border border-line bg-white px-3 py-2 font-mono text-[11px] outline-none focus:border-forest" /></details>
    </div>
  )
}

export default function Admin({ home }: { home: () => void }) {
  const [pin, setPin] = useState(() => sessionStorage.getItem(PIN_KEY) ?? '')
  const [ok, setOk] = useState(false)
  const [tab, setTab] = useState<CatalogType>('plots')
  const [deals, setDeals] = useState(false)
  const [items, setItems] = useState<AnyItem[]>([])
  const [cats, setCats] = useState<FurnitureCategory[]>([])
  const [cat, setCat] = useState('')
  const [room, setRoom] = useState('')
  useEffect(() => { loadCatalog('categories', true).then(setCats) }, [tab, items])
  const [edit, setEdit] = useState<Record<string, unknown> | null>(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => { loadCatalog(tab, true).then(setItems); if (tab === 'categories') loadCatalog('furniture', true) }, [tab])

  // check the PIN by trying a harmless no-op: deleting an id that doesn't exist
  const unlock = async () => {
    setBusy(true); setErr('')
    try { await removeItem('plots', pin, '__check__'); sessionStorage.setItem(PIN_KEY, pin); setOk(true); setItems(await loadCatalog(tab, true)) }
    catch (e) { setErr(e instanceof Error ? e.message : 'Wrong PIN') }
    setBusy(false)
  }
  const save = async () => {
    if (!edit) return
    setBusy(true); setErr('')
    try { const item: Record<string, unknown> = { ...edit, ...(Array.isArray(edit.photos) ? { photos: (edit.photos as string[]).map(u => u.trim()).filter(Boolean) } : {}) }; for (const k of ['views', 'price', 'stock']) if (typeof item[k] === 'string') item[k] = item[k] ? Number(item[k]) : undefined; if (typeof item.views === 'string') item.views = item.views ? Number(item.views) : undefined; setItems(await saveItem(tab, pin, item) as AnyItem[]); setEdit(null) }
    catch (e) { setErr(e instanceof Error ? e.message : 'Could not save') }
    setBusy(false)
  }
  const remove = async (id: string, name: string) => {
    if (!confirm(`Remove "${name}"? Customers and Aria will no longer see it.`)) return
    try { setItems(await removeItem(tab, pin, id) as AnyItem[]) } catch (e) { setErr(e instanceof Error ? e.message : 'Could not remove') }
  }

  if (!ok) return (
    <main className="mx-auto grid max-w-sm place-items-center px-4 py-20">
      <form onSubmit={e => { e.preventDefault(); unlock() }} className="card w-full p-6 text-center">
        <span className="mx-auto grid h-12 w-12 place-items-center rounded-xl bg-forest text-sand"><Lock size={20} /></span>
        <h1 className="mt-4 font-serif text-2xl">Showroom admin</h1>
        <p className="mt-1 text-sm text-ink-2">Plots, contractors and furniture</p>
        <input type="password" inputMode="numeric" autoFocus value={pin} onChange={e => setPin(e.target.value.slice(0, 20))} placeholder="Admin PIN" className="mt-5 w-full rounded-xl border border-line px-3 py-2.5 text-center tracking-widest outline-none focus:border-forest" aria-label="Admin PIN" />
        {err && <p role="alert" className="mt-2 text-sm text-bad">{err}</p>}
        <button className="btn-primary mt-4 w-full" disabled={!pin || busy}>Open</button>
        <button type="button" onClick={home} className="mt-3 text-xs text-ink-3 hover:underline">Back to the app</button>
      </form>
    </main>
  )

  const fields = FIELDS[tab]
  const furnitureCount: Record<string, number> = {}
  if (tab === 'categories') for (const f of cachedCatalog('furniture')) furnitureCount[f.category] = (furnitureCount[f.category] ?? 0) + 1
  if (deals) return (
    <main className="mx-auto max-w-[1200px] px-4 pb-16 pt-8 md:px-8">
      <span className="label">Showroom admin</span><h1 className="mt-1 font-serif text-4xl">Contracts</h1><p className="mt-1 text-sm text-ink-2">Quotes, agreed prices and construction progress for homes on this device (prototype).</p>
      <div className="mt-5 flex flex-wrap gap-1.5">
        {TABS.map(t => <button key={t.id} onClick={() => { setTab(t.id); setDeals(false); setEdit(null); setCat(''); setRoom('') }} className={`chip flex items-center gap-1.5 ${tab === t.id && !deals ? 'border-forest bg-forest text-white' : 'border-line bg-white'}`}><t.icon size={14} />{t.name}</button>)}
        <button onClick={() => setDeals(true)} className={`chip flex items-center gap-1.5 ${deals ? 'border-forest bg-forest text-white' : 'border-line bg-white'}`}><HardHat size={14} />Contracts</button>
      </div>
      <Contracts />
    </main>
  )
  return (
    <main className="mx-auto max-w-[1200px] px-4 pb-16 pt-8 md:px-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><span className="label">Showroom admin</span><h1 className="mt-1 font-serif text-4xl">{TITLE[tab]}</h1><p className="mt-1 text-sm text-ink-2">Customers see these in the app, and Aria suggests them to them.</p></div>
        <button className="btn-primary" onClick={() => setEdit(tab === 'contractors' ? { licensed: true } : tab === 'furniture' ? { category: cat || cats.find(c => !room || c.room === room)?.id } : tab === 'categories' ? { room: 'living' } : tab === 'plans' ? { spec: '' } : tab === 'paints' ? { hex: '#E4D3B4' } : {})}><Plus size={16} />Add {TABS.find(t => t.id === tab)!.one}</button>
      </div>
      <div className="mt-5 flex gap-1.5">
        {TABS.map(t => <button key={t.id} onClick={() => { setTab(t.id); setDeals(false); setEdit(null); setCat(''); setRoom('') }} className={`chip flex items-center gap-1.5 ${tab === t.id && !deals ? 'border-forest bg-forest text-white' : 'border-line bg-white'}`}><t.icon size={14} />{t.name}</button>)}
        <button onClick={() => setDeals(true)} className={`chip flex items-center gap-1.5 ${deals ? 'border-forest bg-forest text-white' : 'border-line bg-white'}`}><HardHat size={14} />Contracts</button>
      </div>
      {tab === 'furniture' && (() => {
        const n = (ids: string[]) => (items as Furniture[]).filter(f => ids.includes(f.category)).length
        const rooms = ROOMS.filter(r => cats.some(c => c.room === r.id))
        return (
          <div className="mt-3 space-y-2 text-xs">
            <div className="flex flex-wrap gap-1.5">
              {[{ id: '', name: 'All rooms' }, ...rooms].map(r => <button key={r.id} onClick={() => { setRoom(r.id); setCat('') }} className={`rounded-full border px-3 py-1.5 font-medium ${room === r.id ? 'border-forest bg-forest text-white' : 'border-line bg-white text-ink-2'}`}>{r.name} <span className="opacity-60">{n(cats.filter(c => !r.id || c.room === r.id).map(c => c.id))}</span></button>)}
            </div>
            {room && <div className="flex flex-wrap gap-1.5">
              {[{ id: '', name: 'All' }, ...cats.filter(c => c.room === room)].map(c => <button key={c.id} onClick={() => setCat(c.id)} className={`rounded-full border px-3 py-1 ${cat === c.id ? 'border-forest bg-forest/10 text-forest' : 'border-line bg-white text-ink-2'}`}>{c.name} <span className="text-ink-3">{n(c.id ? [c.id] : cats.filter(k => k.room === room).map(k => k.id))}</span></button>)}
            </div>}
          </div>
        )
      })()}
      {err && !edit && <p role="alert" className="mt-3 text-sm text-bad">{err}</p>}
      {tab === 'paints' ? (
        <div className="mt-4 grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {(items as Paint[]).map(c => (
            <button key={c.id} onClick={() => setEdit({ ...c })} className="card overflow-hidden text-left transition hover:shadow-md">
              <span className="block h-20" style={{ background: c.hex }} />
              <span className="flex items-start justify-between gap-2 p-3 text-sm">
                <span><b className="block font-medium">{c.name}</b><span className="text-xs text-ink-3">{c.brand}</span><b className="mt-1 block">₹{c.rate} / sq.ft</b></span>
                <span role="button" tabIndex={0} onClick={e => { e.stopPropagation(); remove(c.id, c.name) }} className="rounded p-1.5 text-ink-3 hover:bg-cream hover:text-bad" aria-label="Remove"><Trash2 size={14} /></span>
              </span>
            </button>
          ))}
        </div>
      ) : tab === 'plans' ? (
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {(items as PlanTemplate[]).map(t => {
            const l = specToLayout(t.spec), p = l.layout && layoutPlan(SAMPLE_PLOT, l.layout, t.name).plan
            return (
              <button key={t.id} onClick={() => setEdit({ ...t, spec: JSON.stringify(t.spec, null, 1) })} className="card overflow-hidden text-left transition hover:shadow-md">
                <div className="bg-white p-3">{p ? <PlanFloors plan={p} compact className={`pointer-events-none h-44 w-full ${p.floors === 2 ? 'grid-cols-2' : ''}`} /> : <p className="p-8 text-center text-sm text-bad">Layout has a problem</p>}</div>
                <div className="flex items-start justify-between gap-2 border-t border-line p-4">
                  <span><b className="block font-medium">{t.name}</b><span className="text-xs text-ink-3">{p ? `${p.bhk} BHK · ${p.floors === 2 ? 'two floors' : 'single floor'}` : ''}{t.about ? ` · ${t.about}` : ''}</span></span>
                  <span role="button" tabIndex={0} onClick={e => { e.stopPropagation(); remove(t.id, t.name) }} className="rounded p-1.5 text-ink-3 hover:bg-cream hover:text-bad" aria-label="Remove"><Trash2 size={14} /></span>
                </div>
              </button>
            )
          })}
        </div>
      ) : tab === 'furniture' || tab === 'categories' ? (
        <div className="card mt-4 overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-line text-left text-ink-3">{tab === 'furniture' ? <><th className="p-3 font-medium">Item</th><th className="p-3 font-medium">Category</th><th className="p-3 font-medium">Price</th><th className="p-3 font-medium">Rating · stock</th></> : <><th className="p-3 font-medium">Category</th><th className="p-3 font-medium">Room</th><th className="p-3 font-medium">Items</th></>}<th /></tr></thead>
            <tbody>
              {(tab === 'furniture' ? (items as Furniture[]).filter(f => cat ? f.category === cat : !room || cats.find(c => c.id === f.category)?.room === room) : [...items as FurnitureCategory[]].sort((a, b) => ROOMS.findIndex(r => r.id === a.room) - ROOMS.findIndex(r => r.id === b.room))).map(x => (
                <tr key={x.id} onClick={() => setEdit({ ...x })} className="cursor-pointer border-b border-line transition last:border-0 hover:bg-cream/60">
                  {'price' in x ? <>
                    <td className="p-3"><div className="flex items-center gap-3"><PlotPhotos photos={x.photos} alt={x.name} className="h-12 w-16 shrink-0 rounded-lg" /><span><b className="block font-medium">{x.name}</b><span className="text-xs text-ink-3">{x.model && <span className="mr-1 rounded bg-forest/10 px-1 font-medium text-forest">3D</span>}{[x.brand, x.style, x.size].filter(Boolean).join(' · ')}</span></span></div></td>
                    <td className="p-3">{cats.find(c => c.id === x.category)?.name ?? x.category}<span className="block text-xs text-ink-3">{ROOMS.find(r => r.id === cats.find(c => c.id === x.category)?.room)?.name}</span></td><td className="p-3">₹{x.price.toLocaleString('en-IN')}</td>
                    <td className="p-3">{x.rating !== undefined ? `★ ${x.rating}` : '—'} · {x.stock ?? '—'} in stock</td>
                  </> : <>
                    <td className="p-3 font-medium">{x.name}</td><td className="p-3">{ROOMS.find(r => r.id === (x as FurnitureCategory).room)?.name}</td>
                    <td className="p-3">{furnitureCount[x.id] ?? 0}</td>
                  </>}
                  <td className="whitespace-nowrap p-3 text-right"><button onClick={e => { e.stopPropagation(); remove(x.id, x.name) }} className="rounded p-1.5 text-ink-3 hover:bg-cream hover:text-bad" aria-label="Remove"><Trash2 size={14} /></button></td>
                </tr>
              ))}
              {!items.length && <tr><td colSpan={5} className="p-8 text-center text-ink-3">Nothing yet. Add the first one.</td></tr>}
            </tbody>
          </table>
        </div>
      ) : (
      <div className="card mt-4 overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="border-b border-line text-left text-ink-3">{tab === 'plots' ? <><th className="p-3 font-medium">Place</th><th className="p-3 font-medium">Size</th><th className="p-3 font-medium">Price</th><th className="p-3 font-medium">Road · note</th></> : <><th className="p-3 font-medium">Name</th><th className="p-3 font-medium">Place</th><th className="p-3 font-medium">Rate · time</th><th className="p-3 font-medium">Rating</th></>}<th /></tr></thead>
          <tbody>
            {(items as (Land | Contractor)[]).map(x => (
              <tr key={x.id} onClick={() => { location.hash = `#/${tab === 'plots' ? 'plot' : 'contractor'}/${x.id}` }} className="cursor-pointer border-b border-line transition last:border-0 hover:bg-cream/60">
                {'place' in x && 'cents' in x ? <>
                  <td className="p-3"><div className="flex items-center gap-3"><PlotPhotos photos={x.photos} alt={x.place} className="h-12 w-16 shrink-0 rounded-lg" /><span><b className="block font-medium">{x.place}</b><span className="text-xs text-ink-3">{x.photos?.length ?? 0} photos · {x.rating !== undefined ? `★ ${x.rating} · ` : ''}{x.bids?.length ?? 0} bids{x.bids?.length ? ` (top ${lakh(Math.max(...x.bids.map(b => b.amount)))})` : ''}</span></span></div></td><td className="p-3">{x.cents} cents · {x.widthFt} × {x.depthFt} ft</td>
                  <td className="p-3">{lakh(x.cents * x.pricePerCent)} <span className="text-ink-3">({lakh(x.pricePerCent)}/cent)</span></td><td className="p-3 text-ink-2">{[x.road, x.note].filter(Boolean).join(' · ')}</td>
                </> : <>
                  <td className="p-3 font-medium"><div className="flex items-center gap-3"><PlotPhotos photos={(x as Contractor).photos} alt={(x as Contractor).name} className="h-12 w-16 shrink-0 rounded-lg" /><span>{(x as Contractor).name}{!(x as Contractor).licensed && <span className="ml-2 rounded-full bg-bad/10 px-2 py-0.5 text-[11px] text-bad">No licence</span>}<span className="block text-xs font-normal text-ink-3">{(x as Contractor).reviews?.length ?? 0} reviews</span></span></div></td><td className="p-3">{x.place}</td>
                  <td className="p-3">₹{(x as Contractor).rate}/sq.ft · {(x as Contractor).months} months</td><td className="p-3">★ {(x as Contractor).rating} · {(x as Contractor).jobs} homes</td>
                </>}
                <td className="whitespace-nowrap p-3 text-right">
                  <button onClick={e => { e.stopPropagation(); setEdit({ ...x }) }} className="rounded p-1.5 text-ink-3 hover:bg-cream hover:text-ink" aria-label="Edit"><Pencil size={14} /></button>
                  <button onClick={e => { e.stopPropagation(); remove(x.id, 'name' in x ? (x as Contractor).name : x.place) }} className="rounded p-1.5 text-ink-3 hover:bg-cream hover:text-bad" aria-label="Remove"><Trash2 size={14} /></button>
                </td>
              </tr>
            ))}
            {!items.length && <tr><td colSpan={5} className="p-8 text-center text-ink-3">Nothing yet. Add the first one.</td></tr>}
          </tbody>
        </table>
      </div>
      )}

      {edit && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-ink/40 p-4" onClick={() => setEdit(null)}>
          <form role="dialog" aria-modal="true" aria-label="Edit" onClick={e => e.stopPropagation()} onSubmit={e => { e.preventDefault(); save() }} className="fade-up w-full max-w-lg rounded-3xl bg-cream p-6 shadow-2xl">
            <div className="flex items-center justify-between"><h2 className="font-serif text-2xl">{edit.id ? 'Edit' : 'Add'} {TABS.find(t => t.id === tab)!.one}</h2><button type="button" onClick={() => setEdit(null)} className="rounded-full p-2 hover:bg-white" aria-label="Close"><X size={18} /></button></div>
            <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
              {fields.map(f => f.type === 'colour' ? (
                <label key={f.k} className="text-sm"><span className="text-ink-2">{f.label}</span>
                  <span className="mt-1 flex items-center gap-2"><input type="color" value={String(edit.hex ?? '#E4D3B4')} onChange={e => setEdit({ ...edit, hex: e.target.value })} className="h-10 w-14 cursor-pointer rounded-lg border border-line" /><span className="font-mono text-xs text-ink-3">{String(edit.hex ?? '')}</span></span>
                </label>
              ) : f.type === 'plan' ? (
                <PlanField key={f.k} value={String(edit.spec ?? '')} set={v => setEdit({ ...edit, spec: v })} pin={pin} />
              ) : f.type === 'category' || f.type === 'room' || f.type === 'style' ? (
                <label key={f.k} className={f.wide ? 'col-span-2' : ''}><span className="text-ink-2">{f.label}</span>
                  <select value={String(edit[f.k] ?? '')} onChange={e => setEdit({ ...edit, [f.k]: e.target.value || undefined })} className="mt-1 w-full rounded-xl border border-line bg-white px-3 py-2 outline-none focus:border-forest">
                    {f.type === 'category' ? cats.map(c => <option key={c.id} value={c.id}>{c.name}</option>) : f.type === 'room' ? ROOMS.map(r => <option key={r.id} value={r.id}>{r.name}</option>) : <><option value="">Any</option><option value="modern">Modern</option><option value="warm">Warm</option><option value="luxe">Luxe</option></>}
                  </select>
                </label>
              ) : f.type === 'demand' ? (
                <label key={f.k}><span className="text-ink-2">{f.label}</span>
                  <select value={String(edit.demand ?? '')} onChange={e => setEdit({ ...edit, demand: e.target.value || undefined })} className="mt-1 w-full rounded-xl border border-line bg-white px-3 py-2 outline-none focus:border-forest"><option value="">From bids</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></select>
                </label>
              ) : f.type === 'list' || f.type === 'long' ? (
                <label key={f.k} className="col-span-2"><span className="text-ink-2">{f.label}</span>
                  <textarea rows={f.type === 'long' ? 3 : 2} placeholder={f.hint} value={Array.isArray(edit[f.k]) ? (edit[f.k] as string[]).join('\n') : String(edit[f.k] ?? '')} onChange={e => setEdit({ ...edit, [f.k]: f.type === 'list' ? e.target.value.split('\n') : e.target.value })} className="mt-1 w-full rounded-xl border border-line bg-white px-3 py-2 outline-none focus:border-forest" />
                </label>
              ) : f.type === 'photos' ? (
                <div key={f.k} className="col-span-2">
                  <div className="flex items-center justify-between"><span className="text-ink-2">{f.label}</span><button type="button" onClick={() => setEdit({ ...edit, photos: tab === 'furniture' ? SAMPLE_FURNITURE.filter(f => f.category === edit.category).flatMap(f => f.photos ?? []).slice(0, 3) : tab === 'plots' ? samplePhotos(Math.floor(Math.random() * 5)) : [0, 1, 2].map(k => HOUSE_PHOTOS[(Math.floor(Math.random() * 4) * 3 + k) % HOUSE_PHOTOS.length]) })} className="text-xs font-medium text-forest hover:underline">Use sample photos</button></div>
                  <textarea rows={3} value={Array.isArray(edit.photos) ? (edit.photos as string[]).join('\n') : String(edit.photos ?? '')} onChange={e => setEdit({ ...edit, photos: e.target.value.split('\n') })} placeholder="https://…" className="mt-1 w-full rounded-xl border border-line bg-white px-3 py-2 font-mono text-xs outline-none focus:border-forest" />
                  {Array.isArray(edit.photos) && (edit.photos as string[]).some(u => u.trim()) && <div className="mt-2 flex gap-1.5 overflow-x-auto">{(edit.photos as string[]).filter(u => /^https:\/\//.test(u.trim())).map(u => <img key={u} src={photoUrl(u.trim(), 200)} alt="" referrerPolicy="no-referrer" className="h-14 w-20 shrink-0 rounded-lg object-cover" />)}</div>}
                </div>
              ) : f.type === 'check' ? (
                <label key={f.k} className="col-span-2 flex items-center gap-2"><input type="checkbox" className="accent-forest" checked={edit[f.k] === true} onChange={e => setEdit({ ...edit, [f.k]: e.target.checked })} />{f.label}</label>
              ) : (
                <label key={f.k} className={f.wide ? 'col-span-2' : ''}><span className="text-ink-2">{f.label}</span>
                  <input value={String(edit[f.k] ?? '')} placeholder={f.hint} inputMode={f.type === 'number' ? 'decimal' : undefined} onChange={e => setEdit({ ...edit, [f.k]: f.type === 'number' ? e.target.value.replace(/[^\d.]/g, '') : e.target.value })} className="mt-1 w-full rounded-xl border border-line bg-white px-3 py-2 outline-none focus:border-forest" />
                </label>
              ))}
            </div>
            {err && <p role="alert" className="mt-3 text-sm text-bad">{err}</p>}
            <div className="mt-5 flex justify-end gap-2"><button type="button" className="btn-ghost" onClick={() => setEdit(null)}>Cancel</button><button className="btn-primary" disabled={busy}>Save</button></div>
          </form>
        </div>
      )}
    </main>
  )
}

// Every home on this device: quotes asked, negotiation, who was hired at what price, build progress and payments
function Contracts() {
  const list = cachedCatalog('contractors') as Contractor[]
  const homes = listProjects().filter(p => p.kind === 'ai' && p.journey && (p.journey.quotes || p.journey.contractor))
  const L = (n: number) => `₹${(n / 100000).toFixed(1)} L`
  const name = (id: string) => list.find(c => c.id === id)?.name ?? id
  if (!homes.length) return <p className="card mt-6 p-6 text-sm text-ink-2">No quotes or contracts yet. They appear when a homeowner asks contractors for quotes.</p>
  return (
    <div className="mt-6 space-y-4">{homes.map(p => {
      const j = p.journey!, agreed = j.contractorDeal?.agreed ?? 0, pr = progress(j.build ?? {})
      const paid = MILESTONES.filter(m => j.build?.[m.id]?.done).reduce((t, m) => t + stagePay(agreed, m.id), 0)
      const waiting = MILESTONES.filter(m => j.build?.[m.id]?.ready && !j.build?.[m.id]?.done).map(m => m.name)
      return (
        <div key={p.id} className="card p-4 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2"><b className="font-medium">{p.name}</b><span className="text-ink-3">{p.house?.plan?.builtUpSqft?.toLocaleString('en-IN')} sq.ft</span></div>
          {j.contractor && agreed ? <p className="mt-1">Hired <b>{name(j.contractor)}</b> at <b>{L(agreed)}</b>{j.contractorDeal.quote > agreed ? ` (quoted ${L(j.contractorDeal.quote)})` : ''} · built {pr.pct}% · paid {L(paid)}{waiting.length ? ` · waiting for owner: ${waiting.join(', ')}` : ''}</p> : <p className="mt-1 text-ink-3">No contractor hired yet</p>}
          {j.quotes && <table className="mt-3 w-full text-left text-xs"><thead className="text-ink-3"><tr><th className="py-1">Contractor</th><th>Status</th><th>First quote</th><th>Latest</th><th>Rounds</th></tr></thead>
            <tbody>{Object.entries(j.quotes).map(([id, q]) => <tr key={id} className="border-t border-line"><td className="py-1.5">{name(id)}</td><td>{q.status}</td><td>{q.first ? L(q.first) : '-'}</td><td>{q.amount ? L(q.amount) : '-'}</td><td>{q.log.filter(x => x.by === 'you' && x.amount && x.text !== 'Accepted').length}</td></tr>)}</tbody></table>}
        </div>)
    })}</div>
  )
}
