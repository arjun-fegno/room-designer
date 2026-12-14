import { useRef, useState } from 'react'
import { ArrowRight, Check, ImagePlus, Loader2, RefreshCw, Trash2, Upload } from 'lucide-react'
import { ROOMS } from '../lib/catalogue'
import { Img } from './common'
import { SHOWCASE } from '../lib/retile'
import type { Session } from '../App'

const MAX = 5
const SAMPLE_PHOTOS = [SHOWCASE, 'demo/sample-bathroom-3.webp', 'demo/sample-bathroom-1.webp', 'demo/sample-bathroom-2.webp']
const MAX_MB = 15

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
    <main className="mx-auto max-w-[1200px] px-4 pb-16 pt-6 md:px-8 md:pt-10">
      <span className="label">Step 1 of 4</span>
      <h1 className="mt-2 font-serif text-3xl md:text-4xl">Which bathroom are we redesigning?</h1>
      <p className="mt-2 text-ink-2">Start instantly with a demo bathroom, or upload up to five photos of your own.</p>

      <h2 className="mt-8 font-medium">Demo bathroom <span className="text-ink-3">— one click to start</span></h2>
      <div className={`card mt-3 grid overflow-hidden transition md:grid-cols-[1.4fr_1fr] ${s.source.kind === 'demo' ? 'border-forest ring-2 ring-forest' : ''}`}>
        <button onClick={() => update({ source: { kind: 'demo' } })} aria-pressed={s.source.kind === 'demo'} className="group relative aspect-[3/2] overflow-hidden" aria-label="Use the demo bathroom">
          <Img src={SHOWCASE} alt="Demo bathroom" className="transition duration-500 group-hover:scale-[1.02]" />
          {s.source.kind === 'demo' && <span className="absolute right-3 top-3 grid h-7 w-7 place-items-center rounded-full bg-forest text-white"><Check size={16} /></span>}
        </button>
        <div className="flex flex-col justify-center gap-3 p-5">
          <div>
            <div className="font-medium">Your tiles in a real bathroom</div>
            <p className="mt-1 text-sm text-ink-3">The floor and wall tiles you choose are laid into this photo. Pick the size closest to your bathroom; it sets tile quantities and prices.</p>
          </div>
          <div className="flex flex-col gap-2">
            {ROOMS.map(r => (
              <button key={r.id} onClick={() => update({ room: r, source: { kind: 'demo' } })} aria-pressed={s.source.kind === 'demo' && s.room.id === r.id}
                className={`rounded-xl border px-3 py-2 text-left text-sm transition ${s.source.kind === 'demo' && s.room.id === r.id ? 'border-forest bg-forest text-white' : 'border-line bg-white hover:border-ink-3'}`}>
                <b className="font-medium">{r.name}</b> <span className={s.source.kind === 'demo' && s.room.id === r.id ? 'text-white/75' : 'text-ink-3'}>· {r.floorSqft} sq.ft · {r.blurb}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      <h2 className="mt-10 font-medium">Or upload your bathroom <span className="text-ink-3">— up to {MAX} angles</span></h2>
      <div
        onDragOver={e => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)}
        onDrop={e => { e.preventDefault(); setDrag(false); add(e.dataTransfer.files) }}
        className={`mt-3 rounded-2xl border-2 border-dashed p-5 transition ${drag ? 'border-forest bg-white' : 'border-line'}`}>
        {photos.length === 0 ? (
          <div className="flex flex-col items-center gap-3 py-6 text-ink-2">
            <button onClick={() => input.current?.click()} className="flex flex-col items-center gap-2">
              <span className="grid h-12 w-12 place-items-center rounded-full bg-white text-forest shadow-sm"><Upload size={20} /></span>
              <span><b className="text-ink">Click to upload</b> or drag photos here</span>
              <span className="text-xs text-ink-3">JPG, PNG or HEIC · up to {MAX_MB} MB each · stays on your device</span>
            </button>
            {/* one-click sample: two angles of a real bathroom, so the photo flow can be shown without a judge's own photos */}
            <button onClick={() => update({ room: ROOMS[2], source: { kind: 'upload', photos: SAMPLE_PHOTOS } })} className="flex items-center gap-2 rounded-full border border-line bg-white py-1.5 pl-1.5 pr-4 text-sm hover:border-forest">
              <span className="flex -space-x-2">{SAMPLE_PHOTOS.map(p => <img key={p} src={p} alt="" className="h-7 w-9 rounded-full border-2 border-white object-cover" />)}</span>
              <span className="hidden sm:inline">No photos handy?</span> <b className="text-forest">Try sample photos</b>
            </button>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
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

      <div className="sticky bottom-0 -mx-4 mt-8 flex items-center justify-between gap-3 border-t border-line bg-cream/95 px-4 py-3 backdrop-blur md:static md:mx-0 md:border-0 md:bg-transparent md:p-0">
        <span className="text-sm text-ink-3">Selected: <b className="text-ink">{s.source.kind === 'upload' ? `${photos.length} photo${photos.length > 1 ? 's' : ''} · ${s.room.name} layout` : s.room.name}</b></span>
        <button className="btn-primary px-6 py-3" onClick={next}>Continue <ArrowRight size={16} /></button>
      </div>
    </main>
  )
}
