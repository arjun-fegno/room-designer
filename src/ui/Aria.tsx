import type React from 'react'
import { getCam } from '../house/view3d'
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import type Anthropic from '@anthropic-ai/sdk'
import { AudioLines, Loader2, Mic, MicOff, PhoneOff, Send, Sparkles, Video, Volume2, VolumeX, X, Hand, MessageSquare, Languages, Check, ChevronDown } from 'lucide-react'
import { LiveCall } from '../aria/live'
import type { LiveStatus } from '../aria/live'
import { HOUSE_TOOLS } from '../aria/houseTools'
import { ARIA_TOOLS } from '../aria/tools'
import { OfflineError, createExecutor, designState, offlineTalk, talk } from '../aria/agent'
import type { Execute } from '../aria/agent'
import type { Session } from '../session'

type Bubble = { who: 'you' | 'aria'; text: string; error?: boolean }
// auto: Aria answers in whatever language the customer speaks or types; the others force a language
const clock = (ms: number) => { const t = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}` }
function CallBtn({ label, hint, icon: I, on, disabled, onClick }: { label: string; hint?: string; icon: typeof Mic; on?: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <span className="flex flex-col items-center gap-1.5">
      <button onClick={onClick} disabled={disabled} aria-pressed={on} aria-label={label} className={`grid h-14 w-14 place-items-center rounded-full border shadow-sm transition disabled:opacity-35 ${on ? 'border-ink bg-ink text-white' : 'border-line bg-white text-ink hover:bg-cream'}`}><I size={20} /></button>
      <span className="text-xs text-ink-2">{label}{hint && <kbd className="ml-1 text-ink-3">{hint}</kbd>}</span>
    </span>
  )
}
const LANGS = [{ id: 'auto', label: 'Auto', name: '', full: 'Auto (follows how you talk)' }, { id: 'en-IN', label: 'EN', name: 'English', full: 'English' }, { id: 'hi-IN', label: 'हिं', name: 'Hindi (हिन्दी)', full: 'हिन्दी (Hindi)' }, { id: 'ml-IN', label: 'മല', name: 'Malayalam (മലയാളം)', full: 'മലയാളം (Malayalam)' }]
const SUGGEST = ['Small bathroom, 2 lakh, warm and natural', 'Make it more luxurious', 'No bathtub, it is for my parents', 'Gold taps please', 'Send it to my WhatsApp', 'Show it in my bathroom']

// Browser speech recognition (Chrome/Edge/Android); typing always works as a fallback.
type Rec = { lang: string; interimResults: boolean; continuous: boolean; start(): void; stop(): void; onresult: ((e: any) => void) | null; onend: (() => void) | null; onerror: ((e: any) => void) | null }
const RecCtor = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition as (new () => Rec) | undefined
// Live voice (Gemini Live): needs the mic and AudioWorklet (all current browsers, Safari included)
const CAN_TALK = !!navigator.mediaDevices?.getUserMedia && typeof AudioWorkletNode !== 'undefined'

// Another Aria (the whole-home planner) brings its own state, tools, offline brain and opening words.
export type Brain = { mode: 'house'; state: () => string; execute: Execute; offline: (q: string) => string; greeting: string; suggest: string[]; role: string; look: string; ml?: { greeting: string; suggest: string[] } }
// For now the project page is voice only: the text chat is hidden and a live call starts when the project opens.
// Set to false to bring the chat back.
export const VOICE_ONLY = true

// How Aria opens a call, like a person would: the time of day, and "welcome back" with where they left off
// when the customer has talked to her in this project before
function opener(chat: Bubble[]): string {
  const now = new Date(), hr = now.getHours()
  const part = hr < 12 ? 'morning' : hr < 17 ? 'afternoon' : 'evening'
  const name = localStorage.getItem('ird:name')
  const said = chat.filter(b => !b.error)
  const back = said.some(b => b.who === 'you')
  const recent = said.slice(-6).map(b => `${b.who === 'you' ? 'Customer' : 'Aria'}: ${b.text}`).join('\n')
  const extras = [
    `It is ${part} for them: say "good ${part}" (in the reply language).`,
    name ? `Their name is ${name}: use it in the greeting.` : 'You do not know their name yet: after the greeting, ask for their first name once, and save it with remember_name when they tell you.',
  ].filter(Boolean).join(' ')
  return back
    ? `The customer has come back to this project and started a live voice call. Do not introduce yourself or say "welcome to" again. ${extras} Say "welcome back", remind them in a few words where you left off, and ask if they want to carry on from there. Keep it to two short sentences. The last thing said was:\n${recent}`
    : `The customer just started their first live voice call in this project. ${extras} Say who you are in a few words, then ask about their plot. Keep it to two short sentences.`
}

type Props = { pending?: React.ReactNode; s?: Session; update?: (p: Partial<Session>) => void; openLead?: (summary: string, visit: boolean) => void; openAr?: () => void; open: boolean; setOpen: (o: boolean) => void; brain?: Brain; inline?: boolean; chat?: Bubble[]; onChat?: (b: Bubble[]) => void; attach?: React.ReactNode; attachKey?: string; say?: { current: ((text: string) => void) | null } }

export default function Aria({ s, update, openLead, openAr, open, setOpen, brain, inline = false, chat, onChat, attach, attachKey, say, pending }: Props) {
  const [lang, setLangState] = useState(() => localStorage.getItem('ird:lang') || 'auto') // Auto by default: follows the customer's language
  const greet = (l: string) => (l === 'ml-IN' && brain?.ml?.greeting) || brain?.greeting
  const [bubbles, setBubbles] = useState<Bubble[]>(() => chat?.filter(b => !b.error).length ? chat.filter(b => !b.error) : [{ who: 'aria', text: greet(lang) ?? "Hi, I'm Aria. Tell me about your bathroom: its size, your budget and the feel you'd love. You can talk to me or type." }])
  const onChatRef = useRef(onChat); onChatRef.current = onChat
  useEffect(() => { onChatRef.current?.(bubbles) }, [bubbles])
  const [status, setStatus] = useState<'idle' | 'listening' | 'thinking' | 'speaking'>('idle')
  const [interim, setInterim] = useState('')
  const [text, setText] = useState('')
  const setLang = (l: string) => {
    localStorage.setItem('ird:lang', l); setLangState(l)
    setBubbles(b => b.length === 1 && b[0].who === 'aria' && b[0].text === greet(lang) ? [{ who: 'aria', text: greet(l) ?? b[0].text }] : b) // untouched chat: greet again in the new language
  }
  const suggest = (lang === 'ml-IN' && brain?.ml?.suggest) || brain?.suggest
  const speechLang = lang === 'auto' ? (navigator.language?.startsWith('ml') ? 'ml-IN' : navigator.language?.startsWith('hi') ? 'hi-IN' : 'en-IN') : lang
  const [muted, setMuted] = useState(false)
  const [mode, setMode] = useState<'gemini' | 'claude' | 'offline' | null>(null)
  const voiceOk = useRef(true) // Gemini voice; switches to the browser voice after a failure
  const audio = useRef<HTMLAudioElement | null>(null)
  const sRef = useRef(s); sRef.current = s
  const history = useRef<Anthropic.Beta.BetaMessageParam[]>([])
  const rec = useRef<Rec | null>(null)
  const scroller = useRef<HTMLDivElement>(null)
  // Video call: the customer shows their bathroom through the camera; each question carries the current view.
  const [call, setCall] = useState(false)
  const callRef = useRef(false); callRef.current = call
  const video = useRef<HTMLVideoElement>(null)
  const stream = useRef<MediaStream | null>(null)
  const listenRef = useRef<() => void>(() => {})
  // Live voice: a real-time conversation with Gemini Live, like a phone call. Aria hears, answers and can be interrupted.
  const [live, setLive] = useState(false)
  const [ls, setLs] = useState<LiveStatus>('closed')
  const [level, setLevel] = useState(0)
  const call$ = useRef<LiveCall | null>(null)
  // the line each speaker is still saying: Aria's line keeps growing in place even when the customer talks over her
  const openBubble = useRef<{ you?: number; aria?: number }>({})
  const stream$ = (who: 'you' | 'aria', text: string, done: boolean) => {
    setBubbles(b => {
      const i = openBubble.current[who]
      const open = i !== undefined && b[i]?.who === who
      const next = open ? b.map((x, j) => (j === i ? { ...x, text } : x)) : [...b, { who, text }]
      openBubble.current = { ...openBubble.current, [who]: done ? undefined : open ? i : next.length - 1 }
      return next
    })
  }
  // live call controls
  const [micOff, setMicOff] = useState(false)
  const [spkOff, setSpkOff] = useState(false)
  const [showChat, setShowChat] = useState(false)
  const [since, setSince] = useState(0)
  const [now, setNow] = useState(0)
  const [typed, setTyped] = useState('')
  useEffect(() => { if (!live) return; const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t) }, [live])
  const toggleMic = () => setMicOff(m => { call$.current?.setMicMuted(!m); return !m })
  const toggleSpk = () => setSpkOff(m => { call$.current?.setSpeakerMuted(!m); return !m })
  useEffect(() => { // keyboard: M mutes the mic, Esc ends the call (not while typing)
    if (!live) return
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('input, textarea')) return
      if (e.key === 'm' || e.key === 'M') { e.preventDefault(); toggleMic() }
      if (e.key === 'Escape' && !getCam().max) endLive() // in full screen, Esc only closes full screen
    }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  }, [live]) // eslint-disable-line react-hooks/exhaustive-deps
  const startLive = () => {
    if (!CAN_TALK || call$.current) return
    stopVoice(); rec.current?.stop()
    setLive(true); setMicOff(false); setSpkOff(false); setShowChat(false); setSince(Date.now()); setNow(Date.now())
    const c = new LiveCall({
      status: st => { setLs(st); if (st === 'closed') { call$.current = null; setLive(false); setLevel(0) } },
      you: (t, d) => stream$('you', t, d),
      aria: (t, d) => stream$('aria', t, d),
      tool: (name, args) => execute(name, args),
      state: () => (brain ? brain.state() : `<design_state>\n${designState(sRef.current!)}\n</design_state>`),
      error: m => setBubbles(b => [...b.filter(x => !x.error), { who: 'aria', text: m, error: true }]), // only the latest problem shows, not a pile of 'call ended' lines
      level: setLevel,
    }, brain ? HOUSE_TOOLS : ARIA_TOOLS)
    call$.current = c
    c.start(brain ? 'house' : 'bath', lang, opener(bubbles))
  }
  const voice = inline && VOICE_ONLY && CAN_TALK
  const voiceScroll = useRef<HTMLDivElement>(null)
  useEffect(() => { voiceScroll.current?.scrollTo({ top: voiceScroll.current.scrollHeight, behavior: 'smooth' }) }, [bubbles.length])
  // cards (e.g. plots) stay where they first appeared in the conversation, not at the bottom after every new line
  const [attachAt, setAttachAt] = useState(Infinity)
  const bubblesLen = useRef(0); bubblesLen.current = bubbles.length
  useEffect(() => { setAttachAt(attachKey ? bubblesLen.current : Infinity) }, [attachKey])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (voice) startLive() }, [])
  // test hook: lets an automated tester type to Aria during a live call, as if spoken
  useEffect(() => { if (voice) (window as unknown as { __aria?: unknown }).__aria = { say: (t: string) => call$.current?.sendText(t), start: startLive } })
  const endLive = () => { call$.current?.stop(); call$.current = null; setLive(false) }
  const bathExecute = useMemo(() => createExecutor(() => sRef.current!, p => { sRef.current = { ...sRef.current!, ...p }; update?.(p) }, { openLead: openLead ?? (() => {}), openAr: openAr ?? (() => {}) }), [update, openLead, openAr])
  const base: Execute = brain?.execute ?? bathExecute
  // the customer's name is kept on this device for every project
  const execute: Execute = (name, args) => {
    if (name === 'remember_name') { const n = String((args as { name?: unknown }).name ?? '').trim().slice(0, 40); if (n) localStorage.setItem('ird:name', n); return { result: n ? `Saved: ${n}` : 'No name given' } }
    return base(name, args)
  }
  const offline = (q: string) => (brain ? brain.offline(q) : offlineTalk(q, sRef.current!, bathExecute))

  useEffect(() => { scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' }) }, [bubbles, interim, status])
  useEffect(() => () => { rec.current?.stop(); call$.current?.stop(); audio.current?.pause(); speechSynthesis?.cancel(); stream.current?.getTracks().forEach(t => t.stop()) }, [])

  // The current camera view as a small JPEG (Aria only needs to see the room, not every detail).
  const picture = () => {
    const v = video.current
    if (!callRef.current || !v || !v.videoWidth) return undefined
    const k = Math.min(1, 768 / Math.max(v.videoWidth, v.videoHeight))
    const c = document.createElement('canvas'); c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k)
    c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height)
    return c.toDataURL('image/jpeg', 0.8)
  }

  const endCall = () => {
    stream.current?.getTracks().forEach(t => t.stop()); stream.current = null
    rec.current?.stop(); stopVoice(); setCall(false)
  }

  const startCall = async () => {
    if (!navigator.mediaDevices?.getUserMedia) { setBubbles(b => [...b, { who: 'aria', text: "This browser can't share the camera. Try Chrome on your phone.", error: true }]); return }
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false })
    } catch {
      setBubbles(b => [...b, { who: 'aria', text: 'I need camera permission to see your bathroom. Allow the camera and try again.', error: true }]); return
    }
    setCall(true); callRef.current = true
    // give the camera a moment to focus, then let Aria take her first look
    setTimeout(() => { if (callRef.current) askRef.current('Take a look at my bathroom. What do you notice, and how would you redesign it?') }, 1800)
  }
  // connect the camera once the call screen (and its video element) is on the page
  useEffect(() => { if (call && video.current && stream.current) { video.current.srcObject = stream.current; video.current.play().catch(() => {}) } }, [call])
  // a call is hands-free: when Aria finishes speaking, she listens again
  const afterSpeaking = () => { if (callRef.current && RecCtor) setTimeout(() => callRef.current && listenRef.current(), 300) }
  const askRef = useRef<(q: string) => void>(() => {})

  const stopVoice = () => { audio.current?.pause(); audio.current = null; speechSynthesis?.cancel() }

  // Aria's own voice (Gemini, natural, auto-detects Hindi/Malayalam); browser voice if it is unavailable.
  const speak = async (t: string) => {
    if (muted) return
    stopVoice()
    if (voiceOk.current) {
      try {
        const r = await fetch('api/speak', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: t.slice(0, 700) }) })
        if (!r.ok) throw new Error(String(r.status))
        const a = new Audio(URL.createObjectURL(await r.blob()))
        audio.current = a
        a.onended = () => { URL.revokeObjectURL(a.src); setStatus(st => (st === 'speaking' ? 'idle' : st)); afterSpeaking() }
        setStatus('speaking')
        await a.play()
        return
      } catch { voiceOk.current = false }
    }
    browserSpeak(t)
  }

  const browserSpeak = (t: string) => {
    if (!('speechSynthesis' in window)) return
    const u = new SpeechSynthesisUtterance(t)
    u.lang = speechLang; u.rate = 1.03
    const v = speechSynthesis.getVoices().find(v => v.lang.replace('_', '-').startsWith(lang.slice(0, 2)) && /female|zira|heera|google/i.test(v.name))
      ?? speechSynthesis.getVoices().find(v => v.lang.replace('_', '-').startsWith(lang.slice(0, 2)))
    if (v) u.voice = v
    u.onend = () => { setStatus(st => (st === 'speaking' ? 'idle' : st)); afterSpeaking() }
    setStatus('speaking')
    speechSynthesis.speak(u)
  }

  // Buttons outside the chat (e.g. "I like option 2") speak through here: into the live call if one is on, else as a typed message
  useEffect(() => { if (say) say.current = (t: string) => (call$.current ? call$.current.sendText(t) : ask(t)) })
  const ask = async (q: string) => {
    q = q.trim()
    if (!q || status === 'thinking') return
    setBubbles(b => [...b, { who: 'you', text: q }]); setText(''); setInterim(''); setStatus('thinking')
    let reply: string, error = false
    try {
      if (mode === 'offline') reply = offline(q)
      else reply = await talk(history.current, q, brain ? brain.state() : `<design_state>\n${designState(sRef.current!)}\n</design_state>`, execute, p => setMode(p === 'claude' ? 'claude' : 'gemini'), picture(), LANGS.find(l => l.id === lang)?.name || undefined, brain?.mode)
    } catch (e) {
      if (e instanceof OfflineError) { setMode('offline'); reply = offline(q) }
      else { reply = e instanceof Error ? e.message : 'Something went wrong. Please try again.'; error = true }
    }
    setBubbles(b => [...b, { who: 'aria', text: reply, error }])
    setStatus('idle')
    if (!error) speak(reply)
  }
  askRef.current = ask
  listenRef.current = () => listen()

  const listen = () => {
    if (!RecCtor) return
    if (status === 'listening') { rec.current?.stop(); return }
    stopVoice()
    const r = new RecCtor()
    r.lang = speechLang; r.interimResults = true; r.continuous = false
    let finalText = ''
    r.onresult = (e: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => {
      let live = ''
      for (const res of Array.from(e.results)) { if (res.isFinal) finalText = res[0].transcript; else live += res[0].transcript }
      setInterim(finalText || live)
    }
    r.onerror = (e: { error: string }) => { setStatus('idle'); if (e.error === 'not-allowed') setBubbles(b => [...b, { who: 'aria', text: 'I need microphone permission to hear you. You can also type below.', error: true }]) }
    r.onend = () => { rec.current = null; setStatus(st => (st === 'listening' ? 'idle' : st)); if (finalText) ask(finalText); else setInterim('') }
    rec.current = r
    setStatus('listening')
    r.start()
  }

  if (!open && !inline) return (
    <button onClick={() => setOpen(true)} className="no-print aria-fab fixed bottom-4 right-4 z-50 flex items-center gap-3 rounded-full bg-ink p-1.5 sm:bottom-5 sm:right-5 sm:py-2 sm:pl-2 sm:pr-5 text-white shadow-2xl" aria-label="Talk to Aria, the AI designer">
      <span className="aria-orb h-11 w-11" aria-hidden />
      <span className="hidden text-left leading-tight sm:block"><span className="block text-sm font-semibold">Talk to Aria</span><span className="block text-[11px] text-white/60">AI designer · voice</span></span>
    </button>
  )

  const last = [...bubbles].reverse().find(b => b.who === 'aria')
  if (call) return (
    <section aria-label="Video call with Aria" className="no-print fixed inset-0 z-[70] bg-black text-white">
      <video ref={video} playsInline muted className="absolute inset-0 h-full w-full object-cover" aria-label="Your camera" />
      <div className="absolute inset-x-0 top-0 flex items-center gap-3 bg-gradient-to-b from-black/70 to-transparent p-4">
        <span className={`aria-orb h-12 w-12 ${status !== 'idle' ? 'aria-orb-live' : ''}`} aria-hidden />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 font-semibold">Aria <span className="flex items-center gap-1 rounded-full bg-bad px-2 py-0.5 text-[10px] font-medium"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />LIVE</span></div>
          <div className="text-xs text-white/70" aria-live="polite">{{ idle: 'Point your camera at the bathroom', listening: 'Listening…', thinking: 'Looking at your bathroom…', speaking: 'Speaking…' }[status]}</div>
        </div>
        <LangPicker lang={lang} set={setLang} dark={true} />
        <button onClick={() => { setMuted(m => !m); stopVoice() }} className="rounded-full bg-white/15 p-2" aria-label={muted ? 'Unmute Aria' : 'Mute Aria'}>{muted ? <VolumeX size={18} /> : <Volume2 size={18} />}</button>
      </div>
      {status === 'thinking' && <div className="pointer-events-none absolute inset-8 animate-pulse rounded-3xl border-2 border-brass/70 shadow-[0_0_60px_rgba(176,141,87,.5)_inset]" aria-hidden />}
      <div className="absolute inset-x-0 bottom-0 space-y-3 bg-gradient-to-t from-black/85 via-black/50 to-transparent p-4 pb-8">
        {interim && <p className="ml-auto max-w-[85%] rounded-2xl bg-white/85 px-3.5 py-2 text-sm italic text-ink">{interim}</p>}
        {last && <p className={`mx-auto max-w-2xl rounded-2xl px-4 py-3 text-base leading-relaxed backdrop-blur ${last.error ? 'bg-bad/40' : 'bg-black/40'}`}>{last.text}</p>}
        <div className="flex items-center justify-center gap-4">
          <button onClick={() => ask('What about this part of the bathroom?')} disabled={status === 'thinking'} className="rounded-full bg-white/15 px-4 py-3 text-sm backdrop-blur disabled:opacity-40">Look at this</button>
          {RecCtor && (
            <button onClick={listen} disabled={status === 'thinking'} aria-label={status === 'listening' ? 'Stop listening' : 'Speak to Aria'}
              className={`grid h-16 w-16 place-items-center rounded-full ${status === 'listening' ? 'aria-mic-live bg-bad' : 'bg-brass'} disabled:opacity-50`}>
              {status === 'listening' ? <MicOff size={26} /> : <Mic size={26} />}
            </button>
          )}
          <button onClick={endCall} className="grid h-12 w-12 place-items-center rounded-full bg-bad" aria-label="End video call"><PhoneOff size={20} /></button>
        </div>
        {!RecCtor && (
          <form onSubmit={e => { e.preventDefault(); ask(text) }} className="mx-auto flex max-w-md gap-2">
            <input value={text} onChange={e => setText(e.target.value)} placeholder="Type to Aria…" className="min-w-0 flex-1 rounded-full bg-white/15 px-4 py-2.5 text-sm outline-none placeholder:text-white/50" />
            <button type="submit" disabled={!text.trim()} className="grid h-10 w-10 place-items-center rounded-full bg-white text-ink disabled:opacity-40" aria-label="Send"><Send size={16} /></button>
          </form>
        )}
        <p className="text-center text-[10px] text-white/50">Aria sees a still picture from your camera each time you speak. Point it at the room, not at people.</p>
      </div>
    </section>
  )

  // Inline: a full chat page (light, like a normal AI chat app): conversation in a centred column, composer at the bottom
  if (inline) return (
    <section aria-label="Aria, AI designer" className="no-print fade-up flex h-full min-h-0 flex-col">
      <header className="flex h-16 shrink-0 items-center gap-3 border-b border-line px-4 md:px-6">
        {voice ? <div className="flex-1" /> : <>
        <span className={`aria-orb h-8 w-8 ${status !== 'idle' ? 'aria-orb-live' : ''}`} aria-hidden />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 font-semibold">Aria {mode && <span className="rounded-full bg-sand px-2 py-0.5 text-[10px] font-medium text-ink-2">{{ gemini: 'Gemini AI', claude: 'Claude AI', offline: 'Offline demo brain' }[mode]}</span>}</div>
          <div className="text-[11px] text-ink-3">{{ idle: brain?.role ?? 'AI designer', listening: 'Listening…', thinking: 'Working…', speaking: 'Speaking…' }[status]}</div>
        </div>
        </>}
        <LangPicker lang={lang} set={setLang} dark={false} />
        {CAN_TALK && !voice && (live
          ? <span className="flex items-center gap-1">
              <button onClick={() => setShowChat(v => !v)} className="flex items-center gap-1.5 rounded-full bg-ink px-3 py-1.5 text-xs font-medium text-white"><span className="h-2 w-2 animate-pulse rounded-full bg-bad" />Live {clock(now - since)} · {showChat ? 'show call' : 'show chat'}</button>
              {showChat && <button onClick={toggleMic} className={`rounded-full p-1.5 ${micOff ? 'bg-bad text-white' : 'text-ink-2 hover:bg-cream'}`} aria-label={micOff ? 'Unmute my mic' : 'Mute my mic'}>{micOff ? <MicOff size={15} /> : <Mic size={15} />}</button>}
              {showChat && <button onClick={endLive} className="rounded-full bg-bad p-1.5 text-white" aria-label="End live call"><PhoneOff size={15} /></button>}
            </span>
          : <button onClick={startLive} className="flex items-center gap-1.5 rounded-full bg-forest px-3 py-1.5 text-xs font-medium text-white hover:bg-forest-2"><AudioLines size={14} />Talk live</button>)}
        {!voice && <button onClick={() => { setMuted(m => !m); stopVoice() }} className="rounded-full p-1.5 text-ink-3 hover:bg-cream" aria-label={muted ? 'Unmute Aria' : 'Mute Aria'}>{muted ? <VolumeX size={17} /> : <Volume2 size={17} />}</button>}
      </header>
      {voice && (() => {
        const speaking = ls === 'speaking'
        return (
          <div className="relative flex min-h-0 flex-1 flex-col bg-gradient-to-b from-paper to-sand/30">
            <div ref={voiceScroll} className="min-h-0 flex-1 overflow-y-auto" aria-live="polite">
              <div className="mx-auto max-w-3xl space-y-4 px-4 pb-32 pt-6 md:px-6">
                {bubbles.map((b, i) => <Fragment key={i}>
                  {i === attachAt && attach && <div className="fade-up pl-9">{attach}</div>}
                  {b.who === 'you'
                  ? <p className="ml-auto w-fit max-w-[80%] rounded-2xl bg-sand/70 px-4 py-2.5 leading-relaxed">{b.text}</p>
                  : <div className="flex gap-3"><span className="aria-orb mt-0.5 h-6 w-6 shrink-0" aria-hidden /><p className={`min-w-0 flex-1 leading-relaxed ${b.error ? 'text-bad' : 'text-ink'}`}>{b.text}</p></div>}
                </Fragment>)}
                {attach && attachAt >= bubbles.length && <div className="fade-up pl-9">{attach}</div>}
                {pending && <div className="fade-up pl-9">{pending}</div>}
              </div>
            </div>
            <div className="pointer-events-none absolute inset-x-0 bottom-5 flex justify-center px-4">
              <div className="pointer-events-auto flex items-center gap-3 rounded-full border border-line bg-white/95 py-2 pl-2 pr-2 shadow-xl backdrop-blur">
                <span aria-hidden className={`aria-orb h-12 w-12 shrink-0 transition-transform duration-150 ${live && (speaking || ls === 'connecting') ? 'aria-orb-live' : ''}`} style={{ transform: `scale(${live ? (speaking ? 1.06 : 1 + level * 0.18) : 1})` }} />
                <div className="min-w-[9rem] pr-2">
                  <p className="flex items-center gap-2 text-xs font-medium uppercase tracking-[.14em] text-ink-3">{live && ls === 'connecting' && <Loader2 size={13} className="animate-spin" />}{!live ? 'Call ended' : micOff && ls !== 'connecting' ? 'Your mic is muted' : { connecting: 'Connecting…', listening: 'Listening · just talk', speaking: 'Aria is speaking', closed: 'Call ended' }[ls]}</p>
                  {live && <span className="text-xs tabular-nums text-ink-3">{clock(now - since)}</span>}
                </div>
                {live ? <>
                  <button onClick={toggleMic} className={`grid h-11 w-11 place-items-center rounded-full ${micOff ? 'bg-bad text-white' : 'bg-white text-ink-2 shadow-sm hover:bg-cream'}`} aria-label={micOff ? 'Unmute my mic' : 'Mute my mic'}>{micOff ? <MicOff size={18} /> : <Mic size={18} />}</button>
                  <button onClick={toggleSpk} className={`grid h-11 w-11 place-items-center rounded-full ${spkOff ? 'bg-bad text-white' : 'bg-white text-ink-2 shadow-sm hover:bg-cream'}`} aria-label={spkOff ? 'Sound on' : 'Mute Aria'}>{spkOff ? <VolumeX size={18} /> : <Volume2 size={18} />}</button>
                  <button onClick={() => call$.current?.interrupt()} disabled={!speaking} className="grid h-11 w-11 place-items-center rounded-full bg-white text-ink-2 shadow-sm hover:bg-cream disabled:opacity-40" aria-label="Stop talking"><Hand size={18} /></button>
                  <button onClick={endLive} className="grid h-12 w-12 place-items-center rounded-full bg-bad text-white shadow-lg hover:brightness-110" aria-label="End live call"><PhoneOff size={20} /></button>
                </> : <button onClick={startLive} className="flex items-center gap-2 rounded-full bg-forest px-5 py-2.5 font-medium text-white shadow-lg hover:bg-forest-2"><AudioLines size={18} />Talk to Aria</button>}
              </div>
            </div>
          </div>
        )
      })()}
      {!voice && live && !showChat && (() => {
        const lastAria = [...bubbles].reverse().find(b => b.who === 'aria')
        const lastYou = [...bubbles].reverse().find(b => b.who === 'you')
        const speaking = ls === 'speaking'
        return (
          <div className="relative flex min-h-0 flex-1 flex-col items-center justify-center gap-6 overflow-y-auto bg-gradient-to-b from-paper to-sand/40 px-6 py-8 text-center" aria-live="polite">
            {!live ? <>
              <span aria-hidden className="aria-orb h-40 w-40 md:h-48 md:w-48" />
              <button onClick={startLive} className="flex items-center gap-2 rounded-full bg-forest px-6 py-3 font-medium text-white shadow-lg hover:bg-forest-2"><AudioLines size={18} />Talk to Aria</button>
            </> : <>
            <span aria-hidden className={`aria-orb h-40 w-40 transition-transform duration-150 md:h-48 md:w-48 ${speaking || ls === 'connecting' ? 'aria-orb-live' : ''}`} style={{ transform: `scale(${speaking ? 1.06 : 1 + level * 0.18})` }} />
            <p className="flex items-center gap-2 text-sm font-medium uppercase tracking-[.18em] text-ink-3">{ls === 'connecting' && <Loader2 size={14} className="animate-spin" />}{micOff && ls !== 'connecting' ? 'Your mic is muted · Aria can’t hear you' : { connecting: 'Connecting…', listening: 'Listening · just talk', speaking: 'Aria is speaking · talk any time to interrupt', closed: 'Call ended' }[ls]}</p>
            <span className="-mt-4 text-xs tabular-nums text-ink-3">{clock(now - since)}</span>
            <div className="max-w-xl space-y-3">
              {lastYou && !speaking && <p className="text-lg italic text-ink-2">“{lastYou.text}”</p>}
              {lastAria && <p className={`font-serif text-2xl leading-snug md:text-[1.7rem] ${lastAria.error ? 'text-bad' : 'text-ink'}`}>{lastAria.text}</p>}
            </div>
            <div className="mt-2 flex flex-wrap items-start justify-center gap-4">
              <CallBtn on={micOff} label={micOff ? 'Unmute' : 'Mute'} hint="M" onClick={toggleMic} icon={micOff ? MicOff : Mic} />
              <CallBtn on={spkOff} label={spkOff ? 'Sound on' : 'Mute Aria'} onClick={toggleSpk} icon={spkOff ? VolumeX : Volume2} />
              <CallBtn label="Stop talking" onClick={() => call$.current?.interrupt()} icon={Hand} disabled={!speaking} />
              {!voice && <CallBtn label="Show chat" onClick={() => setShowChat(true)} icon={MessageSquare} />}
              <span className="flex flex-col items-center gap-1.5"><button onClick={endLive} className="grid h-14 w-14 place-items-center rounded-full bg-bad text-white shadow-lg hover:brightness-110" aria-label="End live call"><PhoneOff size={22} /></button><span className="text-xs text-ink-2">End <kbd className="text-ink-3">Esc</kbd></span></span>
            </div>
            {!voice && <form onSubmit={e => { e.preventDefault(); call$.current?.sendText(typed); setTyped('') }} className="flex w-full max-w-md items-center gap-2 rounded-full border border-line bg-white px-4 py-1.5">
              <input value={typed} onChange={e => setTyped(e.target.value.slice(0, 1000))} placeholder="Type to Aria during the call…" aria-label="Type a message during the call" className="min-w-0 flex-1 bg-transparent py-1.5 text-sm outline-none" />
              <button disabled={!typed.trim()} className="rounded-full bg-forest p-2 text-white disabled:opacity-40" aria-label="Send"><Send size={14} /></button>
            </form>}
            {!voice && <p className="text-xs text-ink-3">Talk in any language. Everything said is kept in the chat.</p>}
            </>}
          </div>
        )
      })()}
      <div ref={scroller} className={`min-h-0 flex-1 overflow-y-auto ${live || voice ? 'hidden' : ''}`} aria-live="polite">
        <div className="mx-auto max-w-3xl space-y-5 px-4 py-6 md:px-6">
          {bubbles.map((b, i) => b.who === 'you'
            ? <p key={i} className="ml-auto w-fit max-w-[80%] rounded-2xl bg-sand/70 px-4 py-2.5 leading-relaxed">{b.text}</p>
            : <div key={i} className="flex gap-3"><span className="aria-orb mt-0.5 h-6 w-6" aria-hidden /><p className={`min-w-0 flex-1 leading-relaxed ${b.error ? 'text-bad' : 'text-ink'}`}>{b.text}</p></div>)}
          {interim && <p className="ml-auto w-fit max-w-[80%] rounded-2xl bg-sand/40 px-4 py-2.5 italic text-ink-2">{interim}</p>}
          {status === 'thinking' && <div className="flex items-center gap-3 text-ink-3"><span className="aria-orb aria-orb-live h-6 w-6" aria-hidden /><Loader2 size={14} className="animate-spin" />Working on your home…</div>}
          {bubbles.length <= 1 && status === 'idle' && CAN_TALK && (
            <button onClick={startLive} className="ml-9 flex items-center gap-3 rounded-full bg-ink py-2 pl-2 pr-5 text-white shadow-lg hover:bg-forest"><span className="aria-orb h-9 w-9" aria-hidden /><span className="text-left leading-tight"><b className="block text-sm">Talk to Aria live</b><span className="text-xs text-white/70">Hands-free voice, like a phone call</span></span></button>
          )}
          {bubbles.length <= 2 && status === 'idle' && (
            <div className="flex flex-wrap gap-2 pl-9">
              {(suggest ?? SUGGEST).map(q => <button key={q} onClick={() => ask(q)} className="rounded-full border border-line bg-white px-3.5 py-1.5 text-sm text-ink-2 hover:border-forest hover:text-ink">{q}</button>)}
            </div>
          )}
        </div>
      </div>
      <div className={`mx-auto w-full max-w-3xl px-4 pb-4 md:px-6 ${live || voice ? 'hidden' : ''}`}>
        <form onSubmit={e => { e.preventDefault(); ask(text) }} className="flex items-end gap-2 rounded-3xl border border-line bg-white p-2 shadow-sm focus-within:border-ink-3">
          <input id="aria-input" value={text} onChange={e => setText(e.target.value)} placeholder="Tell Aria about your plot, family and budget…" className="min-w-0 flex-1 bg-transparent px-3 py-2.5 outline-none placeholder:text-ink-3" />
          {CAN_TALK && <button type="button" onClick={startLive} aria-label="Talk live with Aria" className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-ink-2 hover:bg-cream"><AudioLines size={18} /></button>}
          <button type="submit" disabled={!text.trim() || status === 'thinking'} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-ink text-white disabled:opacity-30" aria-label="Send"><Send size={16} /></button>
        </form>
        <p className="mt-2 text-center text-[11px] text-ink-3">Speak or type in English, Hindi or Malayalam. Plans are concepts; prices are indicative.</p>
      </div>
    </section>
  )

  return (
    <section aria-label="Aria, AI designer" className={`no-print fade-up flex flex-col overflow-hidden rounded-3xl bg-ink text-white shadow-2xl ${inline ? 'h-[min(78vh,720px)] w-full' : 'fixed inset-x-3 bottom-3 z-50 max-h-[78vh] sm:inset-x-auto sm:right-5 sm:bottom-5 sm:w-[400px]'}`}>
      <header className="flex items-center gap-3 border-b border-white/10 px-4 py-3">
        <span className={`aria-orb h-9 w-9 ${status !== 'idle' ? 'aria-orb-live' : ''}`} aria-hidden />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 font-semibold">Aria {mode && <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${mode === 'offline' ? 'bg-white/10 text-white/70' : 'bg-brass/25 text-sand'}`}>{{ gemini: 'Gemini AI', claude: 'Claude AI', offline: 'Offline demo brain' }[mode]}</span>}</div>
          <div className="text-[11px] text-white/55">{{ idle: brain?.role ?? 'AI bathroom designer', listening: 'Listening…', thinking: 'Designing…', speaking: 'Speaking…' }[status]}</div>
        </div>
        <LangPicker lang={lang} set={setLang} dark={true} />
        <button onClick={startCall} disabled={status === 'thinking'} className="rounded-full p-1.5 text-white/70 hover:bg-white/10" aria-label="Video call: show Aria your bathroom"><Video size={17} /></button>
        <button onClick={() => { setMuted(m => !m); stopVoice() }} className="rounded-full p-1.5 text-white/70 hover:bg-white/10" aria-label={muted ? 'Unmute Aria' : 'Mute Aria'}>{muted ? <VolumeX size={17} /> : <Volume2 size={17} />}</button>
        {!inline && <button onClick={() => { setOpen(false); rec.current?.stop(); stopVoice() }} className="rounded-full p-1.5 text-white/70 hover:bg-white/10" aria-label="Close Aria"><X size={17} /></button>}
      </header>

      <div ref={scroller} className="flex-1 space-y-2.5 overflow-y-auto px-4 py-4 text-sm" aria-live="polite">
        {bubbles.map((b, i) => (
          <p key={i} className={`max-w-[85%] rounded-2xl px-3.5 py-2 leading-relaxed ${b.who === 'you' ? 'ml-auto rounded-br-md bg-white text-ink' : b.error ? 'rounded-bl-md bg-bad/30' : 'rounded-bl-md bg-white/10'}`}>{b.text}</p>
        ))}
        {interim && <p className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-white/70 px-3.5 py-2 text-ink italic">{interim}</p>}
        {status === 'thinking' && <p className="flex items-center gap-2 text-white/60"><Loader2 size={14} className="animate-spin" />Aria is redesigning your room…</p>}
        {bubbles.length <= 2 && status === 'idle' && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            <button onClick={startCall} className="flex items-center gap-1.5 rounded-full bg-brass px-3 py-1 text-xs font-medium text-white hover:bg-[#c29e66]"><Video size={13} />{brain?.look ?? 'Show Aria my bathroom'}</button>
            {(suggest ?? SUGGEST).map(q => <button key={q} onClick={() => ask(q)} className="rounded-full border border-white/20 px-3 py-1 text-xs text-white/80 hover:bg-white/10">{q}</button>)}
          </div>
        )}
      </div>

      <form onSubmit={e => { e.preventDefault(); ask(text) }} className="flex items-center gap-2 border-t border-white/10 p-3">
        {RecCtor && (
          <button type="button" onClick={listen} disabled={status === 'thinking'} aria-label={status === 'listening' ? 'Stop listening' : 'Speak to Aria'}
            className={`grid h-11 w-11 shrink-0 place-items-center rounded-full transition ${status === 'listening' ? 'aria-mic-live bg-bad' : 'bg-brass hover:bg-[#c29e66]'}`}>
            {status === 'listening' ? <MicOff size={19} /> : <Mic size={19} />}
          </button>
        )}
        <input id="aria-input" value={text} onChange={e => setText(e.target.value)} placeholder={RecCtor ? 'Or type to Aria…' : 'Type to Aria…'} className="min-w-0 flex-1 rounded-full bg-white/10 px-4 py-2.5 text-sm text-white outline-none placeholder:text-white/40 focus:bg-white/15" />
        <button type="submit" disabled={!text.trim() || status === 'thinking'} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white text-ink disabled:opacity-40" aria-label="Send"><Send size={16} /></button>
      </form>
      <p className="px-4 pb-2.5 text-[10px] text-white/40"><Sparkles size={10} className="mr-1 inline" />Prices come from the catalogue engine and are indicative.</p>
    </section>
  )
}

// Language: one button; a click opens a small list with each language's full name
function LangPicker({ lang, set, dark }: { lang: string; set: (l: string) => void; dark: boolean }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    addEventListener('mousedown', close); addEventListener('keydown', esc)
    return () => { removeEventListener('mousedown', close); removeEventListener('keydown', esc) }
  }, [open])
  const cur = LANGS.find(l => l.id === lang) ?? LANGS[0]
  return (
    <div ref={box} className="relative">
      <button onClick={() => setOpen(o => !o)} aria-haspopup="listbox" aria-expanded={open} aria-label={`Language: ${cur.full}`} className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs ${dark ? 'bg-white/15 text-white hover:bg-white/25' : 'bg-cream text-ink hover:bg-sand'}`}>
        <Languages size={14} />{cur.id === 'auto' ? 'Auto' : cur.full.split(' (')[0]}<ChevronDown size={13} />
      </button>
      {open && (
        <ul role="listbox" aria-label="Language" className="fade-up absolute right-0 top-full z-50 mt-1.5 w-56 rounded-xl border border-line bg-white p-1 text-sm text-ink shadow-lg">
          {LANGS.map(l => (
            <li key={l.id}><button role="option" aria-selected={lang === l.id} onClick={() => { set(l.id); setOpen(false) }} className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left hover:bg-cream ${lang === l.id ? 'font-medium' : ''}`}>
              {l.full}{lang === l.id && <Check size={15} className="text-forest" />}
            </button></li>
          ))}
        </ul>
      )}
    </div>
  )
}
