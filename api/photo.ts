// AI photo redesign: the customer's bathroom photo with their selected products put in (Gemini image model).
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { CATEGORIES, byId } from '../src/lib/catalogue.ts'
import { HttpError, errorResponse, json, readJson } from './_lib/http.ts'
import { geminiEditPhoto, imageKey } from './_lib/gemini.ts'
import { hit, limit } from './_lib/limit.ts'

const PER_VISITOR_PER_DAY = 20, SITE_PER_DAY = 300 // each photo is billed (~₹3)

const PHOTO = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/

export async function POST(req: Request) {
  try {
    // must be switched on for the server too, not only in the app, or anyone could spend the credit directly
    if (process.env.AI_PHOTO !== 'on' || !imageKey()) return json({ error: 'AI photo editing is switched off' }, 503)
    await limit(req, 'photo', PER_VISITOR_PER_DAY, 86_400, "You've made today's AI photos. Please come back tomorrow.")
    if ((await hit('photo:site', 86_400)) > SITE_PER_DAY) throw new HttpError(429, "Today's AI photos are used up. Please come back tomorrow.")
    const b = (await readJson(req, 3_000_000)) as { photo?: unknown; items?: unknown }
    const m = typeof b.photo === 'string' ? PHOTO.exec(b.photo) : null
    if (!m) throw new HttpError(400, 'photo must be a JPEG, PNG or WebP data URL')
    if (!Array.isArray(b.items) || !b.items.length || b.items.length > 9) throw new HttpError(400, 'items must list 1-9 product ids')
    const products = b.items.map(id => (typeof id === 'string' ? byId(id) : undefined))
    if (products.some(p => !p)) throw new HttpError(400, 'Unknown product')
    const refs = await Promise.all(products.map(async p => ({
      label: `${CATEGORIES.find(c => c.id === p!.category)!.name}: ${p!.name}`,
      mime: 'image/jpeg',
      // product photos ship with the function (vercel.json includeFiles)
      data: (await readFile(join(process.cwd(), 'public', p!.image))).toString('base64'),
    })))
    const { image, mime } = await geminiEditPhoto({ mime: m[1], data: m[2] }, refs)
    return new Response(new Uint8Array(image), { headers: { 'content-type': mime, 'cache-control': 'no-store' } })
  } catch (e) {
    return errorResponse(e)
  }
}
