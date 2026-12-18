import { Suspense, lazy, useEffect, useMemo, useState } from 'react'
import { Minus, Plus, Star, X } from 'lucide-react'
const Model3D = lazy(() => import('./Model3D'))
import { ROOMS, furnitureTotal, setRoomPick } from './furniture'
import type { Furniture, FurnitureCategory, Pick } from './furniture'
import { cachedCatalog, loadCatalog } from '../lib/catalogApi'
import PlotPhotos from '../ui/PlotPhotos'
import { setCam, useCam } from '../house/view3d'

const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`

// Browse the showroom's furniture by room and category, and add pieces to this home.
// a plan room's type -> the showroom's room for its furniture
const FOR: Record<string, string> = { sitout: 'outdoor', balcony: 'outdoor', terrace: 'outdoor', living: 'living', upper: 'living', dining: 'dining', kitchen: 'kitchen', bedroom: 'bedroom', study: 'study', work: 'study', pooja: 'pooja' }

export default function FurniturePicker({ picks = [], set, highlight = [], rooms = [] }: { picks?: Pick[]; set: (p: Pick[]) => void; highlight?: string[]; rooms?: { id: string; type: string; name?: string }[] }) {
  // one real room (Parents's room, Rahul's room...): what is added then goes in that room only
  const [own, setOwn] = useState('')
  const [items, setItems] = useState(() => cachedCatalog('furniture'))
  const [cats, setCats] = useState(() => cachedCatalog('categories'))
  const [cat, setCat] = useState('')
  const [room, setRoom] = useState('')
  const [open, setOpen] = useState<Furniture | null>(null)
  const [mine, setMine] = useState(false)
  useEffect(() => { loadCatalog('furniture').then(setItems); loadCatalog('categories').then(setCats) }, [])
  // like paint and tiles: a room clicked in the 3D view opens its furniture here, and a room picked here zooms the 3D view to it
  const focus = useCam().focus
  const show = (id?: string | null) => { const f = FOR[rooms.find(x => x.id === id)?.type ?? '']; if (f) { setRoom(f); setCat(''); setMine(false); setOwn(id!) } else if (!id) setOwn('') }
  useEffect(() => { show(focus) }, [focus]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const f = (e: Event) => show((e as CustomEvent<{ room: string }>).detail.room); addEventListener('ird:wallpick', f); return () => removeEventListener('ird:wallpick', f) }) 
  const zoomTo = (fr: string) => { const r = rooms.find(x => FOR[x.type] === fr); setCam({ focus: r?.id ?? null, zoom: 1 }) }
  // Aria's suggestions first, then the chosen category
  const shown = useMemo(() => {
    const roomOf = (f: Furniture) => cats.find(c => c.id === f.category)?.room
    const list = mine ? items.filter(f => picks.some(p => p.id === f.id)) : items.filter(f => roomOf(f) !== 'bathroom' && (cat ? f.category === cat : !room || roomOf(f) === room))
    return [...list].sort((a, b) => Number(highlight.includes(b.id)) - Number(highlight.includes(a.id)))
  }, [items, cats, cat, room, mine, picks, highlight])
  const qty = (id: string) => (own ? picks.find(p => p.id === id && p.room === own) : picks.find(p => p.id === id && !p.room))?.qty ?? 0
  const put = (id: string, q: number) => set(own ? setRoomPick(picks, id, q, own) : [...picks.filter(p => !(p.id === id && !p.room)), ...(q > 0 ? [{ id, qty: Math.min(20, Math.round(q)) }] : [])])
  const mineHere = rooms.filter(x => FOR[x.type] === room)
  // every piece goes in one real room: with a kind of room open, one of its rooms is always picked
  useEffect(() => { if (mineHere.length && !mineHere.some(x => x.id === own)) setOwn(mineHere[0].id) }, [room, rooms.length]) // eslint-disable-line react-hooks/exhaustive-deps
  const count = picks.reduce((s, p) => s + p.qty, 0)
  // bathroom fittings (toilets, basins, showers) are chosen in the Fittings step, not here
  const byRoom = ROOMS.filter(r => r.id !== 'bathroom').map(r => ({ ...r, cats: cats.filter((c: FurnitureCategory) => c.room === r.id) })).filter(r => r.cats.length)

  return (
    <div className="flex h-full flex-col">
      <div className="space-y-2 border-b border-line p-3">
        <div className="flex gap-1.5 overflow-x-auto pb-0.5 text-xs">
          <button onClick={() => setMine(true)} className={`shrink-0 rounded-full border px-3 py-1.5 ${mine ? 'border-forest bg-forest text-white' : 'border-line'}`}>My picks ({count})</button>
          {[{ id: '', name: 'All rooms' }, ...byRoom].map(r => <button key={r.id} onClick={() => { setRoom(r.id); setCat(''); setMine(false); setOwn(''); if (rooms.length) zoomTo(r.id) }} className={`shrink-0 rounded-full border px-3 py-1.5 font-medium ${room === r.id && !mine ? 'border-forest bg-forest text-white' : 'border-line'}`}>{r.name}</button>)}
        </div>
        {room && !mine && mineHere.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs"><span className="text-ink-3">For:</span>
            {mineHere.map(x => <button key={x.id} onClick={() => { setOwn(x.id); setCam({ focus: x.id || null, zoom: 1 }) }} className={`rounded-full border px-2.5 py-1 ${own === x.id ? 'border-forest bg-forest text-white' : 'border-line hover:bg-cream'}`}>{x.name ?? x.id}</button>)}
          </div>
        )}
        {room && !mine && (
          <div className="flex flex-wrap gap-1.5 text-xs">
            {[{ id: '', name: 'All' }, ...(byRoom.find(r => r.id === room)?.cats ?? [])].map(c => <button key={c.id} onClick={() => setCat(c.id)} className={`rounded-full border px-2.5 py-0.5 ${cat === c.id ? 'border-forest bg-forest/10 text-forest' : 'border-line text-ink-2'}`}>{c.name}</button>)}
          </div>
        )}
      </div>
      {/* a real room is open: like fittings, one choice per kind of piece (its bed, its wardrobe...), each with its own place in the 3D room */}
      {own && !mine ? <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {(byRoom.find(r => r.id === room)?.cats ?? []).filter(c => !cat || c.id === cat).map(c => {
          const here = picks.find(p => p.room === own && items.find(i => i.id === p.id)?.category === c.id)
          const pick = (id: string | null) => set([...picks.filter(p => p !== here), ...(id ? [{ id, qty: 1, room: own }] : [])])
          return (
            <div key={c.id} className="mb-4">
              <p className="text-xs font-medium text-ink-2">{c.name}{here && <span className="ml-1 text-ink-3">· {items.find(i => i.id === here.id)?.name}</span>}</p>
              <div className="mt-1.5 flex gap-2 overflow-x-auto pb-1">
                {items.filter(f => f.category === c.id).map(f => {
                  const on = here?.id === f.id
                  return (
                    <button key={f.id} onClick={() => pick(on ? null : f.id)} className={`w-32 shrink-0 overflow-hidden rounded-xl border text-left ${on ? 'border-forest ring-2 ring-forest' : highlight.includes(f.id) ? 'border-brass' : 'border-line hover:shadow-sm'}`}>
                      <PlotPhotos photos={f.photos} alt={f.name} className="h-20 shrink-0" />
                      <span className="block p-1.5 text-[11px] leading-tight"><b className="line-clamp-2 font-medium">{f.name}</b><span className="text-ink-3">{inr(f.price)}</span></span>
                    </button>
                  )
                })}
              </div>
            </div>
          )
        })}
      </div> :
      <div className="grid min-h-0 flex-1 auto-rows-max grid-cols-2 content-start gap-3 overflow-y-auto p-3 xl:grid-cols-3">
        {shown.map((f: Furniture) => {
          const q = qty(f.id)
          return (
            <div key={f.id} className={`overflow-hidden rounded-xl border bg-white ${q ? 'border-forest ring-1 ring-forest/30' : highlight.includes(f.id) ? 'border-brass' : 'border-line'}`}>
              <button onClick={() => setOpen(f)} className="relative block w-full text-left" aria-label={`See ${f.name}`}>
                <PlotPhotos photos={f.photos} alt={f.name} className="h-28 shrink-0" />
                {f.model && <span className="absolute left-1.5 top-1.5 rounded-full bg-white/90 px-1.5 text-[10px] font-semibold text-forest">3D</span>}
              </button>
              <div className="p-2.5">
                {highlight.includes(f.id) && <span className="mb-1 inline-block rounded bg-brass/20 px-1.5 text-[10px] font-medium">Aria suggests</span>}
                <button onClick={() => setOpen(f)} className="text-left text-sm font-medium leading-snug hover:underline">{f.name}</button>
                <p className="text-xs text-ink-3">{[f.style, f.size].filter(Boolean).join(' · ')}{f.rating !== undefined && <span className="ml-1 inline-flex items-center gap-0.5"><Star size={10} className="fill-brass text-brass" />{f.rating}</span>}</p>
                <div className="mt-2 flex items-center justify-between">
                  <b className="text-sm">{inr(f.price)}</b>
                  {q ? (
                    <span className="flex items-center gap-1">
                      <button onClick={() => put(f.id, q - 1)} className="grid h-6 w-6 place-items-center rounded-full border border-line" aria-label={`One less ${f.name}`}><Minus size={12} /></button>
                      <span className="w-4 text-center text-sm">{q}</span>
                      <button onClick={() => put(f.id, q + 1)} className="grid h-6 w-6 place-items-center rounded-full border border-line" aria-label={`One more ${f.name}`}><Plus size={12} /></button>
                    </span>
                  ) : <button onClick={() => put(f.id, 1)} className="rounded-full bg-forest px-3 py-1 text-xs text-white">Add</button>}
                </div>
              </div>
            </div>
          )
        })}
        {!shown.length && <p className="col-span-full p-6 text-center text-sm text-ink-3">{mine ? 'Nothing picked yet.' : 'No furniture in this category yet.'}</p>}
      </div>}
      {open && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-ink/40 p-4" onClick={() => setOpen(null)}>
          <div role="dialog" aria-modal="true" aria-label={open.name} onClick={e => e.stopPropagation()} className="fade-up max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl bg-paper p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div><span className="label">{cats.find(c => c.id === open.category)?.name}</span><h2 className="font-serif text-2xl">{open.name}</h2></div>
              <button onClick={() => setOpen(null)} className="rounded-full p-2 hover:bg-white" aria-label="Close"><X size={18} /></button>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {open.model ? <Suspense fallback={<div className="skeleton h-72 rounded-2xl" />}><Model3D url={open.model} /></Suspense> : null}
              <PlotPhotos photos={open.photos} alt={open.name} className={`rounded-2xl ${open.model ? 'h-72' : 'h-72 sm:col-span-2'}`} />
            </div>
            <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
              <div className="text-sm text-ink-2">
                <b className="block text-2xl text-ink">{inr(open.price)}</b>
                {[open.brand, open.style, open.size].filter(Boolean).join(' · ')}{open.rating !== undefined && ` · ★ ${open.rating}`}{open.stock !== undefined && ` · ${open.stock} in stock`}
              </div>
              <button onClick={() => { put(open.id, qty(open.id) + 1); setOpen(null) }} className="btn-primary"><Plus size={16} />{qty(open.id) ? `Add one more (${qty(open.id)})` : 'Add to my home'}</button>
            </div>
            {open.about && <p className="mt-3 text-sm text-ink-2">{open.about}</p>}
            {open.credit && <p className="mt-2 text-xs text-ink-3">3D model by {open.credit}, Poly Haven (CC0)</p>}
          </div>
        </div>
      )}
      <div className="border-t border-line px-4 py-2 text-sm text-ink-2">{count} pieces · Furniture <b className="text-ink">{inr(furnitureTotal(picks, items))}</b></div>
    </div>
  )
}
