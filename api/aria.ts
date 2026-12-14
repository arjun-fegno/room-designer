// Aria's brain: one Claude turn per request. The browser owns the conversation and runs the tools.
import Anthropic from '@anthropic-ai/sdk'
import { CATEGORIES, PRODUCTS, ROOMS, STYLES } from '../src/lib/catalogue.ts'
import { ARIA_TOOLS } from '../src/aria/tools.ts'
import { HttpError, errorResponse, json, readJson } from './_lib/http.ts'

const catalogueText = PRODUCTS.map(p =>
  `${p.id} | ${p.category} | ${p.brand} | ${p.name.replace(/\s+/g, ' ').trim()} | ₹${p.price}${p.category.endsWith('Tile') ? '/sqft' : ''} | quality ${p.quality} looks ${p.looks} | ${p.styles.join('/')} | ${p.visual.kind} ${p.visual.color}`,
).join('\n')

// Frozen text (no dates or per-request values) so the prompt cache keeps hitting.
const SYSTEM = `You are Aria, the voice design assistant of a bathroom fittings and tiles showroom's room designer app.
The customer talks to you, often by voice, in English, Hindi or Malayalam. Reply in the language they use.

How you speak:
- Your replies are read aloud. Keep each reply to one to three short sentences, plain text, no lists, markdown or emoji.
- Be warm and decisive, like a good showroom designer. Ask at most one question at a time, and only when the answer changes the design.

How you design:
- Always change the room through the tools; the screen updates live as you call them.
- When you know roughly the room, budget and style, call make_plans, pick the plan that best fits what they said, apply it, then say in a sentence why it suits them.
- For specific requests (darker, cheaper toilet, gold taps, no bathtub), use update_design with products from the catalogue below that match.
- Prices: only state totals and remaining budget exactly as the tools return them. Never invent or estimate prices. Prices are indicative; the showroom confirms the final quote.
- Respect the budget. If something does not fit, say so and suggest a cheaper option from the catalogue.
- Tile prices are per square foot; the engine multiplies them by the room area.
- Only use product ids from the catalogue. Bathtubs only fit the family and ensuite rooms.

Leads:
- When the customer seems happy, or asks about price, quote, visit, call or WhatsApp, offer to send the design to their WhatsApp. If they agree, call request_contact with a useful summary for the showroom team (needs, who it is for, constraints). Never ask for a phone number yourself.
- If they want to see products in their own bathroom, call open_ar.

Each user message starts with a <design_state> block describing what is on screen now. Trust it over earlier turns.

Rooms: ${ROOMS.map(r => `${r.id} (${r.name}, ${r.floorSqft} sq.ft floor${r.hasTub ? ', bathtub possible' : ', no bathtub'})`).join('; ')}
Styles: ${STYLES.map(s => `${s.id} = ${s.name} (${s.blurb})`).join('; ')}
Categories: ${CATEGORIES.map(c => `${c.id} = ${c.name}`).join(', ')}

Catalogue (id | category | brand | name | indicative price | ratings | styles | look):
${catalogueText}`

const client = new Anthropic() // reads ANTHROPIC_API_KEY from the server environment

export async function POST(req: Request) {
  try {
    if (!process.env.ANTHROPIC_API_KEY) return json({ offline: true, error: 'AI key not configured' }, 503)
    const body = (await readJson(req, 400_000)) as { messages?: unknown }
    const messages = body.messages
    if (!Array.isArray(messages) || messages.length === 0 || messages.length > 80) throw new HttpError(400, 'messages must be a non-empty array (max 80)')
    for (const m of messages) {
      const role = (m as { role?: unknown }).role
      if (role !== 'user' && role !== 'assistant') throw new HttpError(400, 'Only user and assistant turns are accepted')
    }

    const response = await client.beta.messages.create({
      model: 'claude-opus-5-5',
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default', // on a safety decline, the API re-runs the turn on a fallback model
      output_config: { effort: 'low' }, // voice replies: keep latency down
      system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
      tools: ARIA_TOOLS,
      messages: messages as Anthropic.Beta.BetaMessageParam[],
    })
    return json({ content: response.content, stop_reason: response.stop_reason })
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return json({ error: 'Aria is busy, try again in a moment' }, 429)
    if (e instanceof Anthropic.AuthenticationError) return json({ offline: true, error: 'AI key rejected' }, 503)
    if (e instanceof Anthropic.BadRequestError) { console.error(e.message); return json({ error: 'Aria could not read that conversation' }, 400) }
    if (e instanceof Anthropic.APIError) { console.error(e.status, e.message); return json({ error: 'Aria is unavailable right now' }, 502) }
    return errorResponse(e)
  }
}
