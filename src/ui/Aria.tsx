import { useEffect, useMemo, useRef, useState } from 'react'
import type Anthropic from '@anthropic-ai/sdk'
import { Loader2, Mic, MicOff, Send, Sparkles, Volume2, VolumeX, X } from 'lucide-react'
import { OfflineError, createExecutor, offlineTalk, talk } from '../aria/agent'
import type { Session } from '../App'

type Bubble = { who: 'you' | 'aria'; text: string; error?: boolean }
const LANGS = [{ id: 'en-IN', label: 'EN' }, { id: 'hi-IN', label: 'हिं' }, { id: 'ml-IN', label: 'മല' }]
const SUGGEST = ['Small bathroom, 2 lakh, warm and natural', 'Make it more luxurious', 'No bathtub, it is for my parents', 'Gold taps please', 'Send it to my WhatsApp', 'Show it in my bathroom']

// Browser speech recognition (Chrome/Edge/Android); typing always works as a fallback.
type Rec = { lang: string; interimResults: boolean; continuous: boolean; start(): void; stop(): void; onresult: ((e: any) => void) | null; onend: (() => void) | null; onerror: ((e: any) => void) | null }
const RecCtor = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition as (new () => Rec) | undefined

type Props = { s: Session; update: (p: Partial<Session>) => void; openLead: (summary: string, visit: boolean) => void; openAr: () => void; open: boolean; setOpen: (o: boolean) => void }

export default function Aria({ s, update, openLead, openAr, open, setOpen }: Props) {
  const [bubbles, setBubbles] = useState<Bubble[]>([{ who: 'aria', text: "Hi, I'm Aria. Tell me about your bathroom: its size, your budget and the feel you'd love. You can talk to me or type." }])
  const [status, setStatus] = useState<'idle' | 'listening' | 'thinking' | 'speaking'>('idle')
  const [interim, setInterim] = useState('')
  const [text, setText] = useState('')
  const [lang, setLang] = useState('en-IN')
  const [muted, setMuted] = useState(false)
  const [mode, setMode] = useState<'gemini' | 'claude' | 'offline' | null>(null)
  const voiceOk = useRef(true) // Gemini voice; switches to the browser voice after a failure
  const audio = useRef<HTMLAudioElement | null>(null)
  const sRef = useRef(s); sRef.current = s
  const history = useRef<Anthropic.Beta.BetaMessageParam[]>([])
  const rec = useRef<Rec | null>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const execute = useMemo(() => createExecutor(() => sRef.current, p => { sRef.current = { ...sRef.current, ...p }; update(p) }, { openLead, openAr }), [update, openLead, openAr])

  useEffect(() => { scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' }) }, [bubbles, interim, status])
  useEffect(() => () => { rec.current?.stop(); audio.current?.pause(); speechSynthesis?.cancel() }, [])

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
        a.onended = () => { URL.revokeObjectURL(a.src); setStatus(st => (st === 'speaking' ? 'idle' : st)) }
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
    u.lang = lang; u.rate = 1.03
    const v = speechSynthesis.getVoices().find(v => v.lang.replace('_', '-').startsWith(lang.slice(0, 2)) && /female|zira|heera|google/i.test(v.name))
      ?? speechSynthesis.getVoices().find(v => v.lang.replace('_', '-').startsWith(lang.slice(0, 2)))
    if (v) u.voice = v
    u.onend = () => setStatus(st => (st === 'speaking' ? 'idle' : st))
    setStatus('speaking')
    speechSynthesis.speak(u)
  }

  const ask = async (q: string) => {
    q = q.trim()
    if (!q || status === 'thinking') return
    setBubbles(b => [...b, { who: 'you', text: q }]); setText(''); setInterim(''); setStatus('thinking')
    let reply: string, error = false
    try {
      if (mode === 'offline') reply = offlineTalk(q, sRef.current, execute)
      else reply = await talk(history.current, q, sRef.current, execute, p => setMode(p === 'claude' ? 'claude' : 'gemini'))
    } catch (e) {
      if (e instanceof OfflineError) { setMode('offline'); reply = offlineTalk(q, sRef.current, execute) }
      else { reply = e instanceof Error ? e.message : 'Something went wrong. Please try again.'; error = true }
    }
    setBubbles(b => [...b, { who: 'aria', text: reply, error }])
    setStatus('idle')
    if (!error) speak(reply)
  }

  const listen = () => {
    if (!RecCtor) return
    if (status === 'listening') { rec.current?.stop(); return }
    stopVoice()
    const r = new RecCtor()
    r.lang = lang; r.interimResults = true; r.continuous = false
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

  if (!open) return (
    <button onClick={() => setOpen(true)} className="no-print aria-fab fixed bottom-4 right-4 z-50 flex items-center gap-3 rounded-full bg-ink p-1.5 sm:bottom-5 sm:right-5 sm:py-2 sm:pl-2 sm:pr-5 text-white shadow-2xl" aria-label="Talk to Aria, the AI designer">
      <span className="aria-orb h-11 w-11" aria-hidden />
      <span className="hidden text-left leading-tight sm:block"><span className="block text-sm font-semibold">Talk to Aria</span><span className="block text-[11px] text-white/60">AI designer · voice</span></span>
    </button>
  )

  return (
    <section aria-label="Aria, AI designer" className="no-print fade-up fixed inset-x-3 bottom-3 z-50 flex max-h-[78vh] flex-col overflow-hidden rounded-3xl bg-ink text-white shadow-2xl sm:inset-x-auto sm:right-5 sm:bottom-5 sm:w-[400px]">
      <header className="flex items-center gap-3 border-b border-white/10 px-4 py-3">
        <span className={`aria-orb h-9 w-9 ${status !== 'idle' ? 'aria-orb-live' : ''}`} aria-hidden />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 font-semibold">Aria {mode && <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${mode === 'offline' ? 'bg-white/10 text-white/70' : 'bg-brass/25 text-sand'}`}>{{ gemini: 'Gemini AI', claude: 'Claude AI', offline: 'Offline demo brain' }[mode]}</span>}</div>
          <div className="text-[11px] text-white/55">{{ idle: 'AI bathroom designer', listening: 'Listening…', thinking: 'Designing…', speaking: 'Speaking…' }[status]}</div>
        </div>
        <div className="flex rounded-full bg-white/10 p-0.5 text-xs" role="radiogroup" aria-label="Language">
          {LANGS.map(l => <button key={l.id} role="radio" aria-checked={lang === l.id} onClick={() => setLang(l.id)} className={`rounded-full px-2 py-1 ${lang === l.id ? 'bg-white text-ink' : 'text-white/70'}`}>{l.label}</button>)}
        </div>
        <button onClick={() => { setMuted(m => !m); stopVoice() }} className="rounded-full p-1.5 text-white/70 hover:bg-white/10" aria-label={muted ? 'Unmute Aria' : 'Mute Aria'}>{muted ? <VolumeX size={17} /> : <Volume2 size={17} />}</button>
        <button onClick={() => { setOpen(false); rec.current?.stop(); stopVoice() }} className="rounded-full p-1.5 text-white/70 hover:bg-white/10" aria-label="Close Aria"><X size={17} /></button>
      </header>

      <div ref={scroller} className="flex-1 space-y-2.5 overflow-y-auto px-4 py-4 text-sm" aria-live="polite">
        {bubbles.map((b, i) => (
          <p key={i} className={`max-w-[85%] rounded-2xl px-3.5 py-2 leading-relaxed ${b.who === 'you' ? 'ml-auto rounded-br-md bg-white text-ink' : b.error ? 'rounded-bl-md bg-bad/30' : 'rounded-bl-md bg-white/10'}`}>{b.text}</p>
        ))}
        {interim && <p className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-white/70 px-3.5 py-2 text-ink italic">{interim}</p>}
        {status === 'thinking' && <p className="flex items-center gap-2 text-white/60"><Loader2 size={14} className="animate-spin" />Aria is redesigning your room…</p>}
        {bubbles.length <= 2 && status === 'idle' && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {SUGGEST.map(q => <button key={q} onClick={() => ask(q)} className="rounded-full border border-white/20 px-3 py-1 text-xs text-white/80 hover:bg-white/10">{q}</button>)}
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
