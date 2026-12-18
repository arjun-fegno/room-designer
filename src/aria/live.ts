// Gemini Live in the browser: the mic streams up as 16 kHz PCM, Aria's voice streams back as 24 kHz PCM,
// and her tool calls run here on the live app state. The server only hands out a single-use token.
import type Anthropic from '@anthropic-ai/sdk'

export type LiveStatus = 'connecting' | 'listening' | 'speaking' | 'closed'
export type LiveHandlers = {
  status: (s: LiveStatus) => void
  you: (text: string, done: boolean) => void   // what the customer said (live transcript)
  aria: (text: string, done: boolean) => void  // what Aria said
  tool: (name: string, args: Record<string, unknown>) => { result: unknown; error?: boolean }
  state: () => string
  error: (message: string) => void
  level?: (v: number) => void                  // mic loudness 0..1, for the orb
}
type Setup = Record<string, unknown>

const WS = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained'

// Live only takes string choices: turn them back into numbers where the tool wanted numbers.
export function numericArgs(tools: Anthropic.Tool[], name: string, args: Record<string, unknown>) {
  const props = (tools.find(t => t.name === name)?.input_schema as { properties?: Record<string, { enum?: unknown[] }> } | undefined)?.properties ?? {}
  const out = { ...args }
  for (const [k, v] of Object.entries(out)) if (typeof v === 'string' && props[k]?.enum?.some(e => typeof e === 'number') && v.trim() !== '' && !isNaN(Number(v))) out[k] = Number(v)
  return out
}

const b64 = (buf: ArrayBuffer) => { let s = ''; const b = new Uint8Array(buf); for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s) }
const unb64 = (s: string) => { const bin = atob(s); const b = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i); return b.buffer }

// Mic -> 16-bit PCM at 16 kHz, in ~80 ms chunks (resampled here, since Safari ignores the requested rate)
const WORKLET = `class Mic extends AudioWorkletProcessor {
  constructor() { super(); this.buf = []; this.ratio = sampleRate / 16000; this.pos = 0 }
  process(inputs) {
    const ch = inputs[0][0]; if (!ch) return true
    let peak = 0
    for (; this.pos < ch.length; this.pos += this.ratio) { const v = ch[Math.floor(this.pos)]; this.buf.push(v); if (Math.abs(v) > peak) peak = Math.abs(v) }
    this.pos -= ch.length
    if (this.buf.length >= 1280) {
      const pcm = new Int16Array(this.buf.length)
      for (let i = 0; i < this.buf.length; i++) pcm[i] = Math.max(-1, Math.min(1, this.buf[i])) * 0x7fff
      this.port.postMessage({ pcm: pcm.buffer, peak }, [pcm.buffer]); this.buf = []
    }
    return true
  }
}
registerProcessor('mic', Mic)`

export class LiveCall {
  private ws: WebSocket | null = null
  private mic: MediaStream | null = null
  private inCtx: AudioContext | null = null
  private outCtx: AudioContext | null = null
  private playing: AudioBufferSourceNode[] = []
  private nextAt = 0
  private youText = ''
  private ariaText = ''
  private ended = false
  private micOff = false
  private hush = false // the customer pressed "stop talking": drop the rest of this answer
  private outGain: GainNode | null = null
  private h: LiveHandlers
  private tools: Anthropic.Tool[]
  constructor(h: LiveHandlers, tools: Anthropic.Tool[]) { this.h = h; this.tools = tools }

  // Call from a tap: browsers only allow sound and the mic after the user acts
  private opener = ''
  async start(mode: 'house' | 'bath', lang: string, opener = '') {
    this.opener = opener
    this.h.status('connecting')
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    this.outCtx = new Ctx({ sampleRate: 24000 }); this.outCtx.resume().catch(() => {})
    this.inCtx = new Ctx(); this.inCtx.resume().catch(() => {})
    try {
      this.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
    } catch { this.fail('I need microphone permission to hear you. Allow the mic and try again.'); return }
    if (this.ended) return this.stop()
    let token: string, setup: Setup
    try {
      const r = await fetch('api/live', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mode, lang }) })
      const j = await r.json().catch(() => ({})) as { token?: string; setup?: Setup; error?: string }
      if (!r.ok || !j.token) throw new Error(j.error || 'Live voice is unavailable right now')
      token = j.token; setup = j.setup!
    } catch (e) { this.fail(e instanceof Error ? e.message : 'Live voice is unavailable right now'); return }
    if (this.ended) return this.stop()

    const ws = new WebSocket(`${WS}?access_token=${encodeURIComponent(token)}`)
    ws.binaryType = 'arraybuffer'
    this.ws = ws
    ws.onopen = () => ws.send(JSON.stringify({ setup }))
    ws.onmessage = e => { try { this.onMessage(JSON.parse(typeof e.data === 'string' ? e.data : new TextDecoder().decode(e.data))) } catch { /* ignore a bad frame */ } }
    ws.onerror = () => this.fail('The live call dropped. Please try again.')
    ws.onclose = e => { if (!this.ended) this.fail(e.code === 1008 ? 'The live call ended (it was idle or the session expired).' : 'The live call ended.') }
  }

  private async startMic() {
    const ctx = this.inCtx!
    const url = URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }))
    await ctx.audioWorklet.addModule(url); URL.revokeObjectURL(url)
    const node = new AudioWorkletNode(ctx, 'mic')
    node.port.onmessage = (e: MessageEvent<{ pcm: ArrayBuffer; peak: number }>) => {
      if (!this.micOff) this.h.level?.(Math.min(1, e.data.peak * 3))
      if (this.micOff) { this.h.level?.(0); return }
      if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ realtimeInput: { audio: { data: b64(e.data.pcm), mimeType: 'audio/pcm;rate=16000' } } }))
    }
    ctx.createMediaStreamSource(this.mic!).connect(node)
    const sink = ctx.createGain(); sink.gain.value = 0; node.connect(sink).connect(ctx.destination) // keeps the worklet running
  }

  private onMessage(m: Record<string, any>) {
    if (m.setupComplete) {
      this.startMic().then(() => {
        this.h.status('listening')
        // Aria starts the call: she knows where the customer is in the app
        this.send({ clientContent: { turns: [{ role: 'user', parts: [{ text: `[state]\n${this.h.state()}\n[/state]\n${this.opener || 'The customer just started a live voice call. Greet them warmly in one short sentence and ask about their plot or what they want to change.'}` }] }], turnComplete: true } })
      }, () => this.fail('Could not start the microphone.'))
      return
    }
    if (m.toolCall) {
      const functionResponses = (m.toolCall.functionCalls ?? []).map((fc: { id: string; name: string; args?: Record<string, unknown> }) => {
        let out: { result: unknown; error?: boolean }
        try { out = this.h.tool(fc.name, numericArgs(this.tools, fc.name, fc.args ?? {})) } catch (e) { out = { result: e instanceof Error ? e.message : 'failed', error: true } }
        return { id: fc.id, name: fc.name, response: out.error ? { error: typeof out.result === 'string' ? out.result : JSON.stringify(out.result) } : { result: out.result, state: this.h.state() } }
      })
      this.send({ toolResponse: { functionResponses } })
      return
    }
    const sc = m.serverContent
    if (!sc) return
    if (sc.interrupted) { this.flush(); this.h.status('listening') }
    if (sc.inputTranscription?.text) { this.youText += sc.inputTranscription.text; this.h.you(this.youText, false) }
    if (sc.outputTranscription?.text) {
      if (this.youText) { this.h.you(this.youText, true); this.youText = '' }
      this.ariaText += sc.outputTranscription.text; this.h.aria(this.ariaText, false)
    }
    for (const p of sc.modelTurn?.parts ?? []) if (p.inlineData?.data) this.play(p.inlineData.data)
    if (sc.turnComplete) {
      this.hush = false
      if (this.youText) { this.h.you(this.youText, true); this.youText = '' }
      if (this.ariaText) { this.h.aria(this.ariaText, true); this.ariaText = '' }
      // back to listening once her last words have played
      const left = Math.max(0, (this.nextAt - (this.outCtx?.currentTime ?? 0)) * 1000)
      setTimeout(() => { if (!this.ended && !this.playing.length) this.h.status('listening') }, left + 50)
    }
  }

  private play(data: string) {
    const ctx = this.outCtx!
    const pcm = new Int16Array(unb64(data))
    const buf = ctx.createBuffer(1, pcm.length, 24000)
    const ch = buf.getChannelData(0)
    for (let i = 0; i < pcm.length; i++) ch[i] = pcm[i] / 0x8000
    if (this.hush) return
    if (!this.outGain) { this.outGain = ctx.createGain(); this.outGain.gain.value = this.speakerOff ? 0 : 1; this.outGain.connect(ctx.destination) }
    const src = ctx.createBufferSource(); src.buffer = buf; src.connect(this.outGain)
    this.nextAt = Math.max(this.nextAt, ctx.currentTime + 0.03)
    src.start(this.nextAt); this.nextAt += buf.duration
    this.playing.push(src)
    src.onended = () => { this.playing = this.playing.filter(x => x !== src); if (!this.playing.length && !this.ended) this.h.status('listening') }
    this.h.status('speaking')
  }

  // The customer talked over Aria: stop her voice at once
  private flush() { for (const s of this.playing) { try { s.stop() } catch { /* already stopped */ } } this.playing = []; this.nextAt = 0; if (this.ariaText) { this.h.aria(this.ariaText, true); this.ariaText = '' } }

  // Controls for the call screen
  // Mute my mic: Aria stops hearing you (the mic stays open, so unmuting is instant)
  setMicMuted(off: boolean) {
    this.micOff = off
    this.mic?.getAudioTracks().forEach(t => { t.enabled = !off })
    if (off) this.send({ realtimeInput: { audioStreamEnd: true } })
  }
  // Mute Aria's voice; her words still show as text
  setSpeakerMuted(off: boolean) { if (this.outGain) this.outGain.gain.value = off ? 0 : 1; this.speakerOff = off }
  private speakerOff = false
  // Stop Aria talking now, without hanging up
  interrupt() { this.hush = true; this.flush(); if (!this.ended) this.h.status('listening') }
  // Type a message during the call (for a number, a name, or a noisy room)
  sendText(text: string) {
    const t = text.trim().slice(0, 1000)
    if (!t) return
    this.flush(); this.hush = false // close Aria's cut-off line first, so it stays above the customer's words
    this.h.you(t, true)
    this.send({ clientContent: { turns: [{ role: 'user', parts: [{ text: `[state]\n${this.h.state()}\n[/state]\n${t}` }] }], turnComplete: true } })
  }

  private send(o: object) { if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(o)) }
  private fail(msg: string) { if (this.ended) return; this.h.error(msg); this.stop() }

  stop() {
    if (this.ended && !this.ws && !this.mic) return
    this.ended = true
    this.flush()
    try { this.ws?.close() } catch { /* closed */ }
    this.ws = null
    this.mic?.getTracks().forEach(t => t.stop()); this.mic = null
    this.inCtx?.close().catch(() => {}); this.outCtx?.close().catch(() => {}); this.inCtx = this.outCtx = null
    this.h.status('closed')
  }
}
