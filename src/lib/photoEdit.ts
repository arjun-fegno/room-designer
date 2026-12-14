import { useEffect, useState } from 'react'
import type { Design } from './engine'

// AI redesign of the customer's own photo (server: api/photo). One result per photo + product set, kept for the session.
type Result = { url?: string; error?: string }
// Off until the Gemini key has billing for image models; set VITE_AI_PHOTO=on (and redeploy) to turn it on.
export const AI_PHOTO = import.meta.env.VITE_AI_PHOTO === 'on'
const cache = new Map<string, Result>()
const inflight = new Map<string, Promise<Result>>()
let off = '' // set when the key can't edit photos at all (no billing / not configured), so we stop asking

async function toDataUrl(src: string, max = 1280) {
  const img = new Image()
  img.src = src
  await img.decode()
  const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight))
  const c = document.createElement('canvas')
  c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k)
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', 0.85)
}

function request(key: string, photo: string, items: string[]) {
  let p = inflight.get(key)
  if (!p) {
    p = (async (): Promise<Result> => {
      try {
        const r = await fetch('api/photo', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ photo: await toDataUrl(photo), items }) })
        if (r.ok) return { url: URL.createObjectURL(await r.blob()) }
        const error = ((await r.json().catch(() => ({}))) as { error?: string }).error || 'AI photo editing is unavailable'
        if (r.status === 402 || r.status === 503 || r.status === 404) off = error
        return { error }
      } catch { return { error: 'No connection to the AI photo editor' } }
    })().then(res => { if (res.url) cache.set(key, res); inflight.delete(key); return res })
    inflight.set(key, p)
  }
  return p
}

export function usePhotoEdit(photo: string | undefined, design: Design) {
  const items = Object.values(design).sort()
  const key = AI_PHOTO && photo && items.length ? photo + '|' + items.join(',') : ''
  const [state, setState] = useState<Result & { pending: boolean }>({ pending: false })
  useEffect(() => {
    if (!key || !photo) return setState({ pending: false })
    const hit = cache.get(key)
    if (hit) return setState({ ...hit, pending: false })
    if (off) return setState({ error: off, pending: false })
    let live = true
    setState(s => ({ url: s.url, pending: true })) // keep the previous edit on screen while the new one renders
    const t = setTimeout(() => request(key, photo, items).then(res => { if (live) setState({ ...res, pending: false }) }), 900) // wait for quick successive swaps
    return () => { live = false; clearTimeout(t) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return state
}
