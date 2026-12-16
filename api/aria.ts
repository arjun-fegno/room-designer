// Aria's brain: one model turn per request. Gemini if GEMINI_API_KEY is set, else Claude if ANTHROPIC_API_KEY is set,
// else 503 (the browser then uses its offline brain). The browser owns the conversation and runs the tools.
import Anthropic from '@anthropic-ai/sdk'
import { HOUSE_SYSTEM, SYSTEM } from './_lib/aria-prompt.ts'
import { ARIA_TOOLS } from '../src/aria/tools.ts'
import { HOUSE_TOOLS } from '../src/aria/houseTools.ts'
import { HttpError, errorResponse, json, readJson } from './_lib/http.ts'
import { geminiKey, geminiTurn } from './_lib/gemini.ts'
import { limit } from './_lib/limit.ts'

const PICTURE_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const client = new Anthropic() // reads ANTHROPIC_API_KEY from the server environment

export async function POST(req: Request) {
  try {
    if (!geminiKey() && !process.env.ANTHROPIC_API_KEY) return json({ offline: true, error: 'AI key not configured' }, 503)
    await limit(req, 'aria', 60, 600, 'Aria needs a short break. Please try again in a few minutes.')
    const body = (await readJson(req, 400_000)) as { messages?: unknown; mode?: unknown }
    const messages = body.messages
    // which Aria: the whole-home planner or the bathroom studio (anything else is the bathroom)
    const [system, tools] = body.mode === 'house' ? [HOUSE_SYSTEM, HOUSE_TOOLS] : [SYSTEM, ARIA_TOOLS]
    if (!Array.isArray(messages) || messages.length === 0 || messages.length > 80) throw new HttpError(400, 'messages must be a non-empty array (max 80)')
    let pictures = 0
    for (const m of messages) {
      const role = (m as { role?: unknown }).role
      if (role !== 'user' && role !== 'assistant') throw new HttpError(400, 'Only user and assistant turns are accepted')
      const content = (m as { content?: unknown }).content
      for (const b of Array.isArray(content) ? content : []) {
        if ((b as { type?: unknown })?.type !== 'image') continue
        // camera pictures from the video call: only from the customer, one per request, a real JPEG/PNG/WebP
        const src = (b as { source?: { type?: unknown; media_type?: unknown; data?: unknown } }).source
        if (role !== 'user' || ++pictures > 1) throw new HttpError(400, 'Show Aria one camera picture at a time')
        if (src?.type !== 'base64' || !PICTURE_TYPES.includes(src.media_type as string) || typeof src.data !== 'string' || !/^[A-Za-z0-9+/=]+$/.test(src.data))
          throw new HttpError(400, 'The camera picture could not be read. Please try again.')
      }
    }

    if (geminiKey()) {
      try { return json(await geminiTurn(messages, system, tools)) }
      catch (e) { if (e instanceof HttpError && e.status === 503) return json({ offline: true, error: e.message }, 503); throw e }
    }

    // Claude path: drop the Gemini bookkeeping field in case the provider changed mid-conversation
    for (const m of messages as { content: unknown }[]) if (Array.isArray(m.content)) for (const b of m.content) delete (b as { gemini_interaction?: string }).gemini_interaction
    const response = await client.beta.messages.create({
      model: 'claude-opus-5-5',
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default', // on a safety decline, the API re-runs the turn on a fallback model
      output_config: { effort: 'low' }, // voice replies: keep latency down
      system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
      tools,
      messages: messages as Anthropic.Beta.BetaMessageParam[],
    })
    return json({ content: response.content, stop_reason: response.stop_reason, provider: 'claude' })
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return json({ error: 'Aria is busy, try again in a moment' }, 429)
    if (e instanceof Anthropic.AuthenticationError) return json({ offline: true, error: 'AI key rejected' }, 503)
    if (e instanceof Anthropic.BadRequestError) { console.error(e.message); return json({ error: 'Aria could not read that conversation' }, 400) }
    if (e instanceof Anthropic.APIError) { console.error(e.status, e.message); return json({ error: 'Aria is unavailable right now' }, 502) }
    return errorResponse(e)
  }
}
