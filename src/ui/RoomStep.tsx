import { useRef, useState } from 'react'
import { ArrowRight, Check, ImagePlus, Loader2, RefreshCw, Trash2, Upload } from 'lucide-react'
import { ROOMS } from '../lib/catalogue'
import type { Room } from '../lib/catalogue'
import { useRoomImage } from '../three/images'
import { Img } from './common'
import type { Session } from '../App'

const MAX = 5
const MAX_MB = 15

function DemoCard({ room, active, onClick }: { room: Room; active: boolean; onClick: () => void }) {
  const img = useRoomImage(room, null, 'before')
  return (
    <button onClick={onClick} aria-pressed={active}
      className={`card group overflow-hidden text-left transition ${active ? 'border-forest ring-2 ring-forest' : 'hover:border-ink-3'}`}>
      <div className="relative aspect-[3/2] overflow-hidden"><Img src={img.url} alt={room.name} className="transition duration-500 group-hover:scale-[1.03]" />
        {active && <span className="absolute right-3 top-3 grid h-7 w-7 place-items-center rounded-full bg-forest text-white"><Check size={16} /></span>}
      </div>
      <div className="p-4">
        <div className="font-medium">{room.name}</div>
        <div className="text-sm text-ink-3">{room.blurb} · {room.floorSqft} sq.ft</div>
      </div>
    </button>
  )
}

function Photo({ src, i, replace, remove }: { src: string; i: number; replace: (f: File) => void; remove: () => void }) {
  const [loaded, setLoaded] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  return (
    <div className="card group relative aspect-[4/3] overflow-hidden">
      {!loaded && <div className="skeleton absolute inset-0 grid place-items-center"><Loader2 className="animate-spin text-ink-3" /></div>}
      <img src={src} alt={`Your room photo ${i + 1}`} onLoad={() => setLoaded(true)} className="h-full w-full object-cover" />
      <span className="absolute left-2 top-2 rounded-full bg-ink/70 px-2 py-0.5 text-[11px] text-white">Angle {i + 1}</span>
      <div className="absolute inset-x-2 bottom-2 flex gap-1.5">
        <button className="btn-ghost flex-1 px-2 py-1.5 text-xs" onClick={() => input.current?.click()}><RefreshCw size={13} />Replace</button>
        <button className="btn-ghost px-2 py-1.5 text-xs" onClick={remove} aria-label={`Remove photo ${i + 1}`}><Trash2 size={13} /></button>
      </div>
      <input ref={input} type="file" accept="image/*" hidden onChange={e => { const f = e.target.files?.[0]; if (f) replace(f); e.target.value = '' }} />
    </div>
  )
}

export default function RoomStep({ s, update, next, notify }: { s: Session; update: (p: Partial<Session>) => void; next: () => void; notify: (t: string, tone?: 'good' | 'bad') => void }) {
  const photos = s.source.kind === 'upload' ? s.source.photos : []
  const input = useRef<HTMLInputElement>(null)
  const [drag, setDrag] = useState(false)

  const valid = (f: File) => {
    if (!f.type.startsWith('image/')) { notify(`${f.name} is not an image`, 'bad'); return false }
    if (f.size > MAX_MB * 1024 * 1024) { notify(`${f.name} is over ${MAX_MB} MB`, 'bad'); return false }
    return true
  }
  const add = (files: FileList | File[]) => {
    const list = [...files].filter(valid)
    const room = MAX - photos.length
    if (list.length > room) notify(`Only ${MAX} photos allowed — added the first ${room}`, 'bad')
    const urls = list.slice(0, room).map(f => URL.createObjectURL(f))
    if (urls.length) update({ source: { kind: 'upload', photos: [...photos, ...urls] } })
  }
  const setPhotos = (p: string[]) => update({ source: p.length ? { kind: 'upload', photos: p } : { kind: 'demo' } })

  return (
    <main className="mx-auto max-w-[1200px] px-4 py-10 md:px-8">
      <span className="label">Step 1 of 4</span>
      <h1 className="mt-2 font-serif text-3xl md:text-4xl">Which bathroom are we redesigning?</h1>
      <p className="mt-2 text-ink-2">Start instantly with a demo bathroom, or upload up to five photos of your own.</p>

      <h2 className="mt-8 font-medium">Demo bathrooms <span className="text-ink-3">— one click to start</span></h2>
      <div className="mt-3 grid gap-4 md:grid-cols-3">
        {ROOMS.map(r => (
          <DemoCard key={r.id} room={r} active={s.source.kind === 'demo' && s.room.id === r.id}
            onClick={() => update({ room: r, source: { kind: 'demo' } })} />
        ))}
      </div>

      <h2 className="mt-10 font-medium">Or upload your bathroom <span className="text-ink-3">— up to {MAX} angles</span></h2>
      <div
        onDragOver={e => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)}
        onDrop={e => { e.preventDefault(); setDrag(false); add(e.dataTransfer.files) }}
        className={`mt-3 rounded-2xl border-2 border-dashed p-5 transition ${drag ? 'border-forest bg-white' : 'border-line'}`}>
        {photos.length === 0 ? (
          <button onClick={() => input.current?.click()} className="flex w-full flex-col items-center gap-2 py-8 text-ink-2">
            <span className="grid h-12 w-12 place-items-center rounded-full bg-white text-forest shadow-sm"><Upload size={20} /></span>
            <span><b className="text-ink">Click to upload</b> or drag photos here</span>
            <span className="text-xs text-ink-3">JPG, PNG or HEIC · up to {MAX_MB} MB each · stays on your device</span>
          </button>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
              {photos.map((src, i) => (
                <Photo key={src} src={src} i={i}
                  replace={f => { if (valid(f)) setPhotos(photos.map((p, j) => (j === i ? URL.createObjectURL(f) : p))) }}
                  remove={() => setPhotos(photos.filter((_, j) => j !== i))} />
              ))}
              {photos.length < MAX && (
                <button onClick={() => input.current?.click()} className="grid aspect-[4/3] place-items-center rounded-2xl border border-line bg-white text-sm text-ink-2 hover:border-forest">
                  <span className="flex flex-col items-center gap-1"><ImagePlus size={20} />Add angle</span>
                </button>
              )}
            </div>
            <div className="mt-5">
              <div className="text-sm font-medium">Which layout is closest to your bathroom?</div>
              <p className="text-xs text-ink-3">We use it for quantities (tile area) and the 3D concept render.</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {ROOMS.map(r => (
                  <button key={r.id} onClick={() => update({ room: r })}
                    className={`chip ${s.room.id === r.id ? 'border-forest bg-forest text-white' : 'border-line bg-white hover:border-ink-3'}`}>
                    {r.name} · {r.floorSqft} sq.ft
                  </button>
                ))}
              </div>
            </div>
          </>
        )}
        <input ref={input} type="file" accept="image/*" multiple hidden onChange={e => { if (e.target.files) add(e.target.files); e.target.value = '' }} />
      </div>

      <div className="mt-8 flex items-center justify-between">
        <span className="text-sm text-ink-3">Selected: <b className="text-ink">{s.source.kind === 'upload' ? `${photos.length} photo${photos.length > 1 ? 's' : ''} · ${s.room.name} layout` : s.room.name}</b></span>
        <button className="btn-primary px-6 py-3" onClick={next}>Continue <ArrowRight size={16} /></button>
      </div>
    </main>
  )
}
