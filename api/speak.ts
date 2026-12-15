// Aria's voice: text in, spoken audio out (Gemini TTS). The browser falls back to its own voice on any error.
import { HttpError, errorResponse, json, readJson } from './_lib/http.ts'
import { geminiKey, geminiSpeak } from './_lib/gemini.ts'
import { limit } from './_lib/limit.ts'

export async function POST(req: Request) {
  try {
    if (!geminiKey()) return json({ error: 'Voice not configured' }, 503)
    await limit(req, 'speak', 80, 600, "Aria's voice needs a short break. Please try again in a few minutes.")
    const { text } = (await readJson(req, 4000)) as { text?: unknown }
    if (typeof text !== 'string' || !text.trim() || text.length > 700) throw new HttpError(400, 'text must be 1-700 characters')
    const { audio, mime } = await geminiSpeak(text.trim())
    return new Response(new Uint8Array(audio), { headers: { 'content-type': mime, 'cache-control': 'no-store' } })
  } catch (e) {
    return errorResponse(e)
  }
}
