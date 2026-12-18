// Admin: describe a plan in words and Gemini draws the layout. It is checked on a sample plot and retried with the reason
// until it works (3 tries). PIN-protected because it spends AI credit.
import { HttpError, errorResponse, json, readJson } from './_lib/http.ts'
import { requireAdmin } from './_lib/admin.ts'
import { limit } from './_lib/limit.ts'
import { geminiKey } from './_lib/gemini.ts'
import { layoutPlan, specToLayout } from '../src/house/house.ts'
import type { LayoutSpec } from '../src/house/house.ts'

const MODEL = () => process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite'
const GUIDE = `You are an architect drawing a concept floor plan for a Kerala home as JSON:
{"floors":[{"columns":[{"width":0.5,"rooms":[{"type":"sitout","depth":0.15,"name":null}]}]}]}
Ground floor first; at most 2 floors. Each floor: 1-4 columns left to right across the house; each column lists rooms from the road (front) to the back.
width and depth are shares, scaled to fill the house. Room types: sitout, living, dining, kitchen, bedroom, bath, work, pooja, parking, stairs, passage, balcony, terrace, upper (family living upstairs), study, store.
Rules: a sit-out or living room first in a ground-floor column; a kitchen and at least one bathroom; every room must touch the living, dining, a passage, the family living or the room it belongs to (a bath next to its bedroom); on two floors a stairs room on both floors in the same column with the same total depth of rooms in front of it; no room narrower or shallower than 6 ft on a 30 x 40 ft house. Reply with the JSON only.`

export async function POST(req: Request) {
  try {
    await requireAdmin(req)
    await limit(req, 'design-plan', 20, 3600, 'Too many plans drawn this hour')
    if (!geminiKey()) throw new HttpError(503, 'AI is not set up')
    const b = (await readJson(req, 4000)) as { describe?: unknown }
    const describe = typeof b.describe === 'string' ? b.describe.trim().slice(0, 1000) : ''
    if (describe.length < 5) throw new HttpError(400, 'Describe the plan in a few words')
    const contents: { role: string; parts: { text: string }[] }[] = [{ role: 'user', parts: [{ text: `Draw this plan: ${describe}` }] }]
    let last = ''
    for (let i = 0; i < 3; i++) {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL()}:generateContent`, {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': geminiKey() },
        body: JSON.stringify({ systemInstruction: { parts: [{ text: GUIDE }] }, contents, generationConfig: { responseMimeType: 'application/json', temperature: 0.4 } }),
      })
      if (!r.ok) throw new HttpError(502, r.status === 429 ? 'The AI is busy, try again in a minute' : 'The AI could not draw the plan')
      const text: string = (await r.json())?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? '').join('') ?? ''
      let spec: LayoutSpec | null = null
      try { spec = JSON.parse(text) } catch { last = 'Reply was not JSON' }
      if (spec) {
        const l = specToLayout(spec)
        const p = l.layout && layoutPlan({ widthFt: 45, depthFt: 70, facing: 'East', bedrooms: 3 }, l.layout)
        if (p && p.plan) return json({ spec, tries: i + 1 })
        last = l.error ?? p?.error ?? 'invalid'
      }
      contents.push({ role: 'model', parts: [{ text }] }, { role: 'user', parts: [{ text: `That does not work: ${last}. Fix it and reply with the full JSON again.` }] })
    }
    throw new HttpError(422, `The AI could not get a working plan: ${last}`)
  } catch (e) { return errorResponse(e) }
}
