import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { Smartphone, X } from 'lucide-react'
import type { Design } from '../lib/engine'

export const arLink = (design: Design) => {
  const u = new URL(location.href)
  u.search = ''; u.hash = ''
  u.searchParams.set('ar', Object.values(design).join('.'))
  return u.toString()
}

// QR handoff from the laptop to the customer's phone for the AR try-on.
export default function ArQr({ design, close }: { design: Design; close: () => void }) {
  const link = arLink(design)
  const [qr, setQr] = useState('')
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }; addEventListener('keydown', k); return () => removeEventListener('keydown', k) }, [close])
  useEffect(() => { QRCode.toDataURL(link, { margin: 1, width: 520, color: { dark: '#1c2321', light: '#ffffff' } }).then(setQr) }, [link])
  const local = /^(localhost|127\.|192\.168\.|10\.|172\.)/.test(location.hostname)
  const empty = Object.keys(design).length === 0
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="ar-title" className="fixed inset-0 z-[60] grid place-items-center bg-ink/50 p-4 backdrop-blur-sm" onClick={close}>
      <div className="fade-up w-full max-w-sm rounded-2xl bg-white p-6 text-center shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="flex justify-end"><button onClick={close} className="rounded-full p-1 text-ink-3 hover:bg-cream" aria-label="Close"><X size={18} /></button></div>
        <h2 id="ar-title" className="font-serif text-2xl">See it in your bathroom</h2>
        <p className="mt-1 text-sm text-ink-2">Scan with your phone camera, then point it at your bathroom floor.</p>
        <div className="mx-auto mt-4 aspect-square w-64 overflow-hidden rounded-xl border border-line bg-white">{qr ? <img src={qr} alt="QR code for the AR try-on" className="h-full w-full" /> : <div className="skeleton h-full w-full" />}</div>
        {empty && <p className="mt-3 text-xs text-bad">Add some products first; the AR view shows the products in your design.</p>}
        {local && <p className="mt-3 text-xs text-ink-3">This link points to your local computer, so it only opens on a phone on the same Wi-Fi. Use the deployed site for judges.</p>}
        <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-ink-3"><Smartphone size={14} />Works in Chrome on Android with ARCore. iPhones get a 3D view.</p>
        <a href={link} className="btn-ghost mt-4 w-full">Open the AR view here</a>
      </div>
    </div>
  )
}
