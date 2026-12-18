// Gemini (Interactions API, plain fetch) for Aria's brain and voice. Server-only: the key never reaches the browser.
import type Anthropic from '@anthropic-ai/sdk'
import { HttpError } from './http.ts'

const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/interactions'
export const geminiKey = () => process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || ''
// measured: 3.5 Flash-Lite at minimal thinking ~3 s per turn vs ~12 s for 3.8 Flash, which matters for voice
const BRAIN_MODEL = () => process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite'
const THINKING = () => process.env.GEMINI_THINKING || 'minimal'
const VOICE_MODEL = () => process.env.GEMINI_TTS_MODEL || 'gemini-3.8-flash-lite-tts'
const VOICE = () => process.env.GEMINI_VOICE || 'Sulafat' // warm female-sounding voice; auto-detects Hindi/Malayalam

async function interact(body: object) {
  const send = (b: object) => fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': geminiKey(), 'Api-Revision': '2026-05-20' },
    body: JSON.stringify(b),
  })
  let r = await send(body)
  // Gemini is often overloaded at busy times (503 "high demand"): wait and try again, then try the fallback model
  for (const wait of [1000, 2500, 5000]) {
    if (r.status !== 503) break
    await new Promise(res => setTimeout(res, wait))
    r = await send(body)
  }
  const fb = process.env.GEMINI_FALLBACK_MODEL || 'gemini-3.5-flash'
  if (r.status === 503 && (body as { model?: string }).model === BRAIN_MODEL() && fb !== BRAIN_MODEL()) {
    console.warn(`Gemini ${BRAIN_MODEL()} overloaded, trying ${fb}`)
    r = await send({ ...body, model: fb })
  }
  if (r.status === 503) throw new HttpError(429, 'Google AI is very busy right now. Please send that again in a minute.')
  const data = await r.json().catch(() => ({}))
  if (!r.ok) {
    console.error('Gemini error', r.status, JSON.stringify(data).slice(0, 500))
    if (r.status === 401 || r.status === 403) throw new HttpError(503, 'Gemini key rejected')
    if (r.status === 429) throw new HttpError(429, 'Aria is busy, try again in a moment')
    throw new HttpError(502, 'Aria is unavailable right now')
  }
  return data as GeminiInteraction
}

type Step = { type: string; id?: string; name?: string; arguments?: Record<string, unknown>; content?: { type: string; text?: string; data?: string; mime_type?: string }[] }
type GeminiInteraction = { id: string; status: string; steps?: Step[] }

// Gemini takes a JSON Schema subset: no type arrays, nullable values or additionalProperties.
// Nullable fields become optional; the browser executor treats a missing field as "no change".
function simplify(schema: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(schema)) {
    if (k === 'additionalProperties' || k === 'strict') continue
    if (k === 'type' && Array.isArray(v)) out.type = v.find(t => t !== 'null')
    else if (k === 'enum' && Array.isArray(v)) out.enum = v.filter(e => e !== null)
    else if (k === 'properties') out.properties = Object.fromEntries(Object.entries(v as object).map(([n, p]) => [n, simplify(p)]))
    else if (k === 'items') out.items = simplify(v as Record<string, unknown>)
    else if (k === 'required') {
      const props = schema.properties as Record<string, { type?: unknown }> | undefined
      out.required = (v as string[]).filter(n => !(Array.isArray(props?.[n]?.type) && (props![n].type as string[]).includes('null')))
    } else out[k] = v
  }
  return out
}
const toGemini = (tools: Anthropic.Tool[]) => tools.map(t => ({ type: 'function', name: t.name, description: t.description, parameters: simplify(t.input_schema as Record<string, unknown>) }))

// The browser keeps one transcript in the Anthropic message shape (text / tool_use / tool_result blocks).
// Gemini is stateful: each assistant turn carries the interaction id, and we send only what came after it.
type Block = { type: string; text?: string; source?: { type?: string; media_type?: string; data?: string }; id?: string; name?: string; input?: unknown; tool_use_id?: string; content?: unknown; is_error?: boolean; gemini_interaction?: string }
type Msg = { role: 'user' | 'assistant'; content: string | Block[] }

// `system` and `tools`: the bathroom Aria or the whole-home Aria.
export async function geminiTurn(messages: Msg[], system: string, tools: Anthropic.Tool[]) {
  let prevIdx = -1, prevId: string | undefined
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i]
    const id = m.role === 'assistant' && Array.isArray(m.content) ? m.content.find(b => b.gemini_interaction)?.gemini_interaction : undefined
    if (id) { prevIdx = i; prevId = id; break }
  }
  const toolNames = new Map<string, string>()
  for (const m of messages) if (m.role === 'assistant' && Array.isArray(m.content)) for (const b of m.content) if (b.type === 'tool_use' && b.id) toolNames.set(b.id, b.name!)

  const input: object[] = []
  let text = ''
  const pictures: object[] = [] // camera pictures from the video call
  for (const m of messages.slice(prevIdx + 1)) {
    if (m.role !== 'user') continue
    for (const b of typeof m.content === 'string' ? [{ type: 'text', text: m.content } as Block] : m.content) {
      if (b.type === 'text' && b.text) text += (text ? '\n' : '') + b.text
      if (b.type === 'image' && b.source?.data) pictures.push({ type: 'image', data: b.source.data, mime_type: b.source.media_type })
      if (b.type === 'tool_result' && b.tool_use_id) input.push({
        type: 'function_result', call_id: b.tool_use_id, name: toolNames.get(b.tool_use_id) ?? 'unknown', is_error: !!b.is_error,
        result: [{ type: 'text', text: typeof b.content === 'string' ? b.content : JSON.stringify(b.content) }],
      })
    }
  }
  if (text || pictures.length) input.push({ type: 'user_input', content: [...(text ? [{ type: 'text', text }] : []), ...pictures] })
  if (!input.length) throw new HttpError(400, 'Nothing new to send')

  const res = await interact({
    model: BRAIN_MODEL(),
    system_instruction: system,
    tools: toGemini(tools),
    input,
    ...(prevId ? { previous_interaction_id: prevId } : {}),
    store: true, // conversation state lives with Gemini between turns
    generation_config: { thinking_level: THINKING(), thinking_summaries: 'none' },
  })

  const content: Block[] = []
  for (const s of res.steps ?? []) {
    if (s.type === 'model_output') for (const c of s.content ?? []) if (c.type === 'text' && c.text) content.push({ type: 'text', text: c.text })
    if (s.type === 'function_call' && s.id && s.name) content.push({ type: 'tool_use', id: s.id, name: s.name, input: s.arguments ?? {} })
  }
  if (!content.length) content.push({ type: 'text', text: '' })
  content[0].gemini_interaction = res.id
  const calls = content.some(b => b.type === 'tool_use')
  if (res.status === 'failed') throw new HttpError(502, 'Aria could not finish that, please try again')
  return { content, stop_reason: calls ? 'tool_use' : 'end_turn', provider: 'gemini' }
}

// Text -> spoken WAV (24 kHz mono 16-bit) in Aria's voice.
export async function geminiSpeak(text: string) {
  const req = (speechField: 'speech_config' | 'structured_speech_config') => interact({
    model: VOICE_MODEL(),
    input: [{ type: 'user_input', content: [{ type: 'text', text, annotations: [{ type: 'speech_metadata', style: 'warm, friendly and calm, like a helpful interior designer' }] }] }],
    response_format: { type: 'audio', mime_type: 'audio/wav' },
    generation_config: { [speechField]: [{ voice: VOICE() }] },
  })
  // The docs name this field two ways (speech page vs API reference); try the second if the first is rejected.
  let res: GeminiInteraction
  try { res = await req('speech_config') } catch (e) { if (e instanceof HttpError && e.status === 502) res = await req('structured_speech_config'); else throw e }
  for (const s of res.steps ?? []) for (const c of s.content ?? []) if (c.type === 'audio' && c.data) return { audio: Buffer.from(c.data, 'base64'), mime: c.mime_type || 'audio/wav' }
  throw new HttpError(502, 'No audio returned')
}

// Photo redesign: the customer's photo plus product reference photos in, the same room with those products out.
// photo editing can bill to its own (paid) key; falls back to Aria's key
export const imageKey = () => process.env.GEMINI_IMAGE_API_KEY || geminiKey()
// Flash Lite Image: $0.0336 per 1K image (~₹3), half the price of Flash Image
const IMAGE_MODEL = () => process.env.GEMINI_IMAGE_MODEL || 'gemini-3.1-flash-lite-image'
type Inline = { mime: string; data: string } // base64

export async function geminiEditPhoto(photo: Inline, refs: (Inline & { label: string })[]) {
  const parts: object[] = [{ inline_data: { mime_type: photo.mime, data: photo.data } }]
  for (const r of refs) parts.push({ inline_data: { mime_type: r.mime, data: r.data } })
  parts.push({
    text:
      'Image 1 is a photo of a real bathroom. Redesign it photorealistically by putting in these products, each shown in the reference image after it in order:\n' +
      refs.map((r, i) => `- ${r.label} (reference image ${i + 2})`).join('\n') +
      '\nKeep the exact same camera angle, room shape, window, door, light and everything not listed. ' +
      'Tiles cover the floor or walls fully; each product replaces the existing one in its place, matching the reference in shape, colour and finish at realistic scale. ' +
      'No text, no watermark, no people. Output one photo.',
  })
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${IMAGE_MODEL()}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': imageKey() },
    body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { responseModalities: ['IMAGE'] } }),
  })
  const data = await r.json().catch(() => ({})) as { error?: { message?: string }; candidates?: { content?: { parts?: { inlineData?: { mimeType: string; data: string } }[] } }[] }
  if (!r.ok) {
    console.error('Gemini image error', r.status, JSON.stringify(data).slice(0, 400))
    if (r.status === 429 && /limit: 0/.test(data.error?.message ?? '')) throw new HttpError(402, 'AI photo editing needs billing turned on for the Gemini key')
    if (r.status === 429) throw new HttpError(429, 'AI photo editing is busy, try again in a minute')
    if (r.status === 401 || r.status === 403) throw new HttpError(503, 'Gemini key rejected')
    throw new HttpError(502, 'AI photo editing is unavailable right now')
  }
  const img = data.candidates?.[0]?.content?.parts?.find(p => p.inlineData)?.inlineData
  if (!img) throw new HttpError(502, 'The AI did not return a photo, please try again')
  return { image: Buffer.from(img.data, 'base64'), mime: img.mimeType || 'image/png' }
}

// Gemini Live (real-time voice): a short-lived, single-use token for the browser. The model, Aria's instructions,
// voice and tools are locked into the token on the server, so the browser can't change them or see the API key.
const LIVE_MODEL = () => process.env.GEMINI_LIVE_MODEL || 'gemini-4-live'
// Live's schema is stricter: enum values must be strings (number choices become string choices of a string field)
const liveSchema = (x: unknown): unknown => {
  if (Array.isArray(x)) return x.map(liveSchema)
  if (!x || typeof x !== 'object') return x
  const o = Object.fromEntries(Object.entries(x).map(([k, v]) => [k, liveSchema(v)])) as Record<string, unknown>
  if (Array.isArray(o.enum) && o.enum.some(e => typeof e !== 'string')) { o.enum = o.enum.map(String); o.type = 'string' }
  // Gemini Live rejects an empty enum value: drop it and say in the description that empty is allowed
  if (Array.isArray(o.enum) && o.enum.includes('')) { o.enum = o.enum.filter(e => e !== ''); o.description = `${o.description ? `${o.description}. ` : ''}Or "" (empty) to leave it as it is.` }
  return o
}
export const liveFunctions = (tools: Anthropic.Tool[]) => toGemini(tools).map(({ type: _t, ...f }) => liveSchema(f) as typeof f)
export async function geminiLiveToken(system: string, tools: Anthropic.Tool[], languageCode?: string) {
  const now = Date.now()
  const setup = {
    model: `models/${LIVE_MODEL()}`,
    generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: VOICE() } }, ...(languageCode ? { languageCode } : {}) } },
    systemInstruction: { parts: [{ text: system }] },
    tools: [{ functionDeclarations: liveFunctions(tools) }],
    inputAudioTranscription: {}, outputAudioTranscription: {},
  }
  const r = await fetch('https://generativelanguage.googleapis.com/v1beta/auth_tokens', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': geminiKey() },
    body: JSON.stringify({ uses: 1, expireTime: new Date(now + 30 * 60_000).toISOString(), newSessionExpireTime: new Date(now + 60_000).toISOString(), bidiGenerateContentSetup: setup }),
  })
  const data = await r.json().catch(() => ({})) as { name?: string }
  if (!r.ok || !data.name) {
    console.error('Gemini live token error', r.status, JSON.stringify(data).slice(0, 500))
    if (r.status === 401 || r.status === 403) throw new HttpError(503, 'Gemini key rejected')
    if (r.status === 429) throw new HttpError(429, 'Aria is busy, try again in a moment')
    throw new HttpError(502, 'Live voice is unavailable right now')
  }
  return { token: data.name, setup }
}
