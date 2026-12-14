import { ArrowLeft, Download, MessageCircle, RotateCcw, Save } from 'lucide-react'
import { CATEGORIES, EXCLUSIONS, STYLES, inr } from '../lib/catalogue'
import { categoriesFor, lines, totals } from '../lib/engine'
import { useRoomImage } from '../three/images'
import { usePhotoEdit } from '../lib/photoEdit'
import { SHOWCASE, useRetiled } from '../lib/retile'
import { Img, ProductImg, Tag } from './common'
import type { Session } from '../App'

export default function Summary({ s, back, save, restart, quote }: { s: Session; back: () => void; save: () => void; restart: () => void; quote: () => void }) {
  const t = totals(s.design, s.budget, s.room)
  const ls = lines(s.design, s.room)
  const kept = categoriesFor(s.room).filter(c => !s.design[c])
  const render = useRoomImage(s.room, null, 'before')
  const after = useRoomImage(s.room, s.design, 'after')
  const upload = s.source.kind === 'upload'
  const before = upload ? (s.source as { photos: string[] }).photos[0] : render.url
  const edit = usePhotoEdit(upload ? before : undefined, s.design)
  const showcase = upload && before === SHOWCASE
  const retiled = useRetiled(s.design, showcase)
  const style = STYLES.find(x => x.id === s.style)!
  const date = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })

  return (
    <main className="mx-auto max-w-[1100px] px-4 pb-24 pt-6 md:px-8 md:pt-10">
      <div className="no-print flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <button className="btn-ghost self-start" onClick={back}><ArrowLeft size={16} />Back to studio</button>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap [&>*:last-child]:col-span-2">
          <button className="btn-ghost" onClick={restart}><RotateCcw size={16} />New design</button>
          {/* the hosted page's frame blocks the print dialog, so the button only exists where it works */}
          {import.meta.env.MODE !== 'hosted' && <button className="btn-ghost" onClick={() => window.print()}><Download size={16} />Download PDF</button>}
          <button className="btn-ghost" onClick={save}><Save size={16} />Save design</button>
          <button className="btn-primary" onClick={quote}><MessageCircle size={16} />Get my quote on WhatsApp</button>
        </div>
      </div>

      <header className="mt-8 flex flex-wrap items-end justify-between gap-4 border-b border-line pb-6">
        <div>
          <span className="label">Room Designer · Design summary</span>
          <h1 className="mt-2 font-serif text-3xl md:text-4xl">{s.room.name}</h1>
          <p className="mt-1 text-ink-2">{style.name} · {s.room.floorSqft} sq.ft floor · {date}</p>
        </div>
        <div className="sm:text-right">
          <div className="label">Estimated product cost</div>
          <div className="font-serif text-4xl tabular-nums">{inr(t.total)}</div>
          <div className={t.over ? 'text-bad' : 'text-good'}>{t.over ? `${inr(-t.remaining)} over` : `${inr(t.remaining)} under`} your {inr(s.budget)} budget</div>
        </div>
      </header>

      <section className="print-break mt-8 grid gap-4 md:grid-cols-2">
        {[[before, upload ? 'Your photo' : 'Original room'], [showcase ? retiled : edit.url ?? after.url, !upload ? 'Redesigned' : showcase ? 'Your tiles applied' : edit.url ? 'AI redesign of your photo' : 'Concept render (simulated)']].map(([src, l]) => (
          <figure key={l} className="card overflow-hidden">
            <div className="aspect-[3/2]"><Img src={src} alt={l!} /></div>
            <figcaption className="px-4 py-2.5 text-sm font-medium">{l}</figcaption>
          </figure>
        ))}
      </section>
      <p className="mt-2 text-xs text-ink-3">{upload ? (showcase ? 'Your floor and wall tiles laid into this photo; fixtures in the photo are unchanged.' : edit.url ? 'The redesign is an AI edit of your photo with these products; a visual guide, product shapes and sizes may differ slightly.' : 'The redesign is a 3D concept of the selected layout using these products, not an edit of your photo.') : 'Both images are 3D renders of the same demo room from the same camera; only the selected products differ.'}</p>

      <section className="print-break mt-10">
        <h2 className="font-serif text-2xl">Selected products</h2>
        <div className="card mt-4 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-cream text-left text-xs uppercase tracking-wider text-ink-3">
              <tr><th className="p-3">Product</th><th className="hidden p-3 md:table-cell">Category</th><th className="hidden p-3 text-right sm:table-cell">Qty</th><th className="hidden p-3 text-right sm:table-cell">Unit price*</th><th className="p-3 text-right">Amount</th></tr>
            </thead>
            <tbody className="divide-y divide-line">
              {ls.map(l => (
                <tr key={l.category} className="print-break">
                  <td className="p-3">
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-12 shrink-0 overflow-hidden rounded-md sm:h-12 sm:w-16"><ProductImg p={l.product} /></div>
                      <div className="min-w-0 [overflow-wrap:anywhere]"><div className="text-[10px] font-semibold uppercase tracking-wider text-brass">{l.product.brand}</div><div className="font-medium">{l.product.name}</div><div className="text-xs text-ink-3"><span className="sm:hidden">{l.qty > 1 ? `${l.qty} sq.ft × ${inr(l.product.price)} · ` : ''}</span>Item {l.product.sku}{l.product.specs[0] ? ` · ${l.product.specs[0]}` : ''}</div></div>
                    </div>
                  </td>
                  <td className="hidden p-3 text-ink-2 md:table-cell">{CATEGORIES.find(c => c.id === l.category)!.name}</td>
                  <td className="hidden p-3 text-right tabular-nums sm:table-cell">{l.qty}{l.qty > 1 ? ' sq.ft' : ''}</td>
                  <td className="hidden p-3 text-right tabular-nums sm:table-cell">{inr(l.product.price)}</td>
                  <td className="whitespace-nowrap p-3 text-right align-top font-medium tabular-nums sm:align-middle">{inr(l.cost)}</td>
                </tr>
              ))}
              {ls.length === 0 && <tr><td colSpan={5} className="p-6 text-center text-ink-3">No products selected yet — go back to the studio to add some.</td></tr>}
            </tbody>
          </table>
          <dl className="space-y-2 border-t border-line bg-cream/60 p-3 text-sm">
            <div className="flex items-baseline justify-between gap-3"><dt className="font-medium">Total estimated cost <span className="text-xs font-normal text-ink-3">* indicative</span></dt><dd className="font-serif text-xl tabular-nums">{inr(t.total)}</dd></div>
            <div className="flex justify-between gap-3"><dt>Budget</dt><dd className="tabular-nums">{inr(s.budget)}</dd></div>
            <div className="flex justify-between gap-3"><dt>{t.over ? 'Over budget' : 'Remaining budget'}</dt><dd className={`font-medium tabular-nums ${t.over ? 'text-bad' : 'text-good'}`}>{inr(Math.abs(t.remaining))}</dd></div>
          </dl>
        </div>
      </section>

      <section className="print-break mt-8 grid gap-4 md:grid-cols-2">
        <div className="card p-5">
          <h3 className="font-medium">Not included in this estimate</h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink-2">{EXCLUSIONS.map(e => <li key={e}>{e}</li>)}</ul>
          <p className="mt-2 text-xs text-ink-3">Independent prototype. Product names, item numbers and photos from abcemporio.com; prices are indicative estimates — confirm with the retailer. Tile quantities include 10% wastage.</p>
        </div>
        <div className="card p-5">
          <h3 className="font-medium">Design details</h3>
          <dl className="mt-2 space-y-1 text-sm">
            <div className="flex justify-between"><dt className="text-ink-3">Style</dt><dd>{style.name}</dd></div>
            <div className="flex justify-between"><dt className="text-ink-3">Room</dt><dd>{s.room.name} ({upload ? 'your photos' : 'demo'})</dd></div>
            <div className="flex justify-between"><dt className="text-ink-3">Products</dt><dd>{ls.length}</dd></div>
          </dl>
          {kept.length > 0 && <div className="mt-3 flex flex-wrap gap-1.5"><span className="text-xs text-ink-3">Existing kept:</span>{kept.map(c => <Tag key={c}>{CATEGORIES.find(x => x.id === c)!.name}</Tag>)}</div>}
        </div>
      </section>
    </main>
  )
}
