// Live voice with Aria (Gemini Live): hands the browser a single-use token, valid for one session started within a minute.
import { HOUSE_SYSTEM, SYSTEM } from './_lib/aria-prompt.ts'
import { ARIA_TOOLS } from '../src/aria/tools.ts'
import { HOUSE_TOOLS } from '../src/aria/houseTools.ts'
import { errorResponse, json, readJson } from './_lib/http.ts'
import { geminiKey, geminiLiveToken } from './_lib/gemini.ts'
import { limit } from './_lib/limit.ts'

const LANG: Record<string, string> = { 'en-IN': 'en-IN', 'hi-IN': 'hi-IN', 'ml-IN': 'ml-IN' }
const NAMES: Record<string, string> = { 'en-IN': 'English', 'hi-IN': 'Hindi (हिन्दी)', 'ml-IN': 'Malayalam (മലയാളം)' }
// The language picked in the app wins; only Auto follows the customer
const langRule = (l?: string) => l
  ? `Always speak ${NAMES[l]}, from your very first words, whatever language the customer uses. Keep product names and brands as they are.`
  : 'Always reply in the language the customer last spoke (Malayalam, Hindi, English or any other), and switch when they switch. Start in English only until they speak.'
const VOICE_RULES = `

You are on a live voice call. Speak naturally and briefly, like a friendly person on the phone: one or two short sentences, then let them talk. Never read out lists, prices digit by digit, or markdown. {LANGUAGE} The customer decides every step: ask, offer choices, and use a tool only after they choose. Say what you did in a few words. Messages that start with [state] are the app's current state, not the customer: never read them out. When the customer asks for something a tool does (plans, plots, changes), call the tool first and speak after it returns: never say you are preparing or that something is on screen unless the tool result shows it. Before plans are drawn, never say a number of options or what they will have: say only something like "Let me draw that for you", call propose_plans, then say the exact number the result gives.`

export async function POST(req: Request) {
  try {
    if (!geminiKey()) return json({ error: 'Live voice not configured' }, 503)
    await limit(req, 'live', 20, 600, 'Too many live calls. Please try again in a few minutes.')
    const body = (await readJson(req, 2000)) as { mode?: unknown; lang?: unknown }
    const [system, tools] = body.mode === 'house' ? [HOUSE_SYSTEM, HOUSE_TOOLS] : [SYSTEM, ARIA_TOOLS]
    const { token, setup } = await geminiLiveToken(system + VOICE_RULES.replace('{LANGUAGE}', langRule(LANG[String(body.lang)])), tools, LANG[String(body.lang)]) // no language: Gemini follows the language the customer speaks
    return json({ token, setup })
  } catch (e) {
    return errorResponse(e)
  }
}
