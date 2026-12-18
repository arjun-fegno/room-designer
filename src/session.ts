// The room-design session the chat panel works on (style, budget, chosen products)
import type { Room, Style } from './lib/catalogue'
import type { Design } from './lib/engine'

export type Source = { kind: 'demo' } | { kind: 'upload'; photos: string[] }
export type Session = { room: Room; source: Source; budget: number; style: Style; design: Design; picks: Design }
