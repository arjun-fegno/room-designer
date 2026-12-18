import { useState } from 'react'
import { ChevronLeft, ChevronRight, ImageOff, MapPin } from 'lucide-react'
import { photoUrl } from '../journey/journey'

// A plot's photos: one at a time, with arrows and a count. Falls back to a plain tile when there are none.
export default function PlotPhotos({ photos = [], alt, className = 'h-40' }: { photos?: string[]; alt: string; className?: string }) {
  const [i, setI] = useState(0)
  const [bad, setBad] = useState<Record<number, boolean>>({})
  if (!photos.length) return <div className={`grid place-items-center bg-sand/50 text-ink-3 ${className}`}><MapPin size={24} /></div>
  const n = photos.length, k = ((i % n) + n) % n
  const step = (d: number) => (e: React.MouseEvent) => { e.stopPropagation(); setI(x => x + d) }
  return (
    <div className={`group relative overflow-hidden bg-sand/50 ${className}`}>
      {bad[k] ? <div className="grid h-full place-items-center text-ink-3"><ImageOff size={22} /></div>
        : <img src={photoUrl(photos[k])} alt={`${alt}, photo ${k + 1} of ${n}`} loading="lazy" referrerPolicy="no-referrer" onError={() => setBad(b => ({ ...b, [k]: true }))} className="h-full w-full object-cover" />}
      {n > 1 && <>
        <button type="button" onClick={step(-1)} aria-label="Previous photo" className="absolute left-1.5 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-full bg-white/85 text-ink opacity-0 shadow transition group-hover:opacity-100 focus:opacity-100"><ChevronLeft size={16} /></button>
        <button type="button" onClick={step(1)} aria-label="Next photo" className="absolute right-1.5 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-full bg-white/85 text-ink opacity-0 shadow transition group-hover:opacity-100 focus:opacity-100"><ChevronRight size={16} /></button>
        <span className="absolute bottom-1.5 right-1.5 rounded-full bg-ink/70 px-2 py-0.5 text-[11px] text-white">{k + 1} / {n}</span>
      </>}
    </div>
  )
}
