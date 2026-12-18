// Wall paint: colours and prices come from the admin catalogue (api/catalog?type=paints); these are the defaults.
import type { HousePlan, HouseRoom } from './house.ts'

export type Paint = { id: string; name: string; hex: string; mood: string; brand: string; rate: number } // rate: ₹ per sq.ft of wall, 2 coats with primer and labour
export const SAMPLE_PAINTS: Paint[] = [
  { id: 'ivory', name: 'Soft ivory', hex: '#F3EEDF', mood: 'bright, goes with everything', brand: 'Asian Paints Tractor Emulsion', rate: 14 },
  { id: 'white', name: 'Pure white', hex: '#FAFAF7', mood: 'clean, makes rooms look bigger', brand: 'Berger Bison', rate: 12 },
  { id: 'sand', name: 'Warm sand', hex: '#E4D3B4', mood: 'warm, Kerala classic', brand: 'Asian Paints Apcolite', rate: 18 },
  { id: 'peach', name: 'Peach blush', hex: '#F2C9B0', mood: 'cosy, good for bedrooms', brand: 'Nerolac Beauty', rate: 18 },
  { id: 'sage', name: 'Sage green', hex: '#BFCBB0', mood: 'calm, natural', brand: 'Asian Paints Royale', rate: 26 },
  { id: 'mint', name: 'Mint', hex: '#CFE6D8', mood: 'fresh, for kids and kitchens', brand: 'Berger Silk', rate: 24 },
  { id: 'sky', name: 'Sky blue', hex: '#C9DDEA', mood: 'cool, airy', brand: 'Nerolac Impressions', rate: 24 },
  { id: 'lavender', name: 'Lavender', hex: '#D9D0E6', mood: 'soft, bedrooms', brand: 'Asian Paints Royale', rate: 26 },
  { id: 'grey', name: 'Pearl grey', hex: '#D7D7D2', mood: 'modern, neutral', brand: 'Dulux Velvet Touch', rate: 28 },
  { id: 'terracotta', name: 'Terracotta', hex: '#C98A6B', mood: 'earthy feature wall', brand: 'Asian Paints Royale Luxury', rate: 34 },
  { id: 'teal', name: 'Deep teal', hex: '#3F6F6E', mood: 'bold feature wall', brand: 'Dulux Velvet Touch', rate: 34 },
  { id: 'mustard', name: 'Mustard', hex: '#D9AE4E', mood: 'lively accent', brand: 'Berger Silk Glamor', rate: 30 },
]
let list = SAMPLE_PAINTS
export const paints = () => list
export const setPaints = (l: Paint[]) => { if (l.length) list = l }

// Customising: any shade (its id is the hex, e.g. "#A1B2C3", mixed by the dealer to match), a finish per room, and one feature (accent) wall per room.
// They live in the same paint map: "finish:<room|all|outside>" = matte | satin | gloss, "accent:<room>" = a colour id.
export const CUSTOM_RATE = 22
export const FINISHES = { matte: { name: 'Matte', note: 'soft, hides marks', x: 1 }, satin: { name: 'Satin', note: 'light sheen, easy to wipe', x: 1.1 }, gloss: { name: 'Gloss', note: 'shiny, for doors and kitchens', x: 1.2 } } as const
export type Finish = keyof typeof FINISHES
export const isCustom = (id?: string) => !!id && /^#[0-9a-f]{6}$/i.test(id)
export const paintById = (id?: string): Paint | undefined => !id ? undefined : isCustom(id) ? { id, name: `Custom shade ${id.toUpperCase()}`, hex: id, mood: 'your own shade', brand: 'Mixed to match at the dealer', rate: CUSTOM_RATE } : list.find(p => p.id === id)
export const brandOf = (p: Paint) => (p.brand.match(/^(Asian Paints|Berger|Nerolac|Dulux|Indigo|Nippon|JSW)/i)?.[0] ?? p.brand.split(' ')[0])
export const finishOf = (paint: Record<string, string> | undefined, key: string): Finish => (paint?.[`finish:${key}`] ?? (key === 'outside' ? undefined : paint?.['finish:all']) ?? 'matte') as Finish
export const accentFor = (paint: Record<string, string> | undefined, roomId: string) => paintById(paint?.[`accent:${roomId}`])
// Each wall of a room can have its own colour: "wall:<room>:<front|back|left|right>". The old feature wall is the back wall.
export const EDGES = ['front', 'back', 'left', 'right'] as const
export type WallEdge = typeof EDGES[number]
export const wallPaint = (paint: Record<string, string> | undefined, roomId: string, e: WallEdge) => paintById(paint?.[`wall:${roomId}:${e}`] ?? (e === 'back' ? paint?.[`accent:${roomId}`] : undefined))

// Paintable wall area of a room: walls 3 m high, less ~15% for doors and windows. Bathrooms are tiled to 2.1 m, so only 0.9 m is painted.
const SQFT = 10.7639
const NO_PAINT = ['passage', 'stairs', 'parking', 'sitout', 'terrace', 'balcony']
export const paintable = (r: HouseRoom) => !NO_PAINT.includes(r.type)
export const paintSqft = (r: HouseRoom) => Math.round(2 * (r.w + r.d) * (r.type === 'bath' ? 0.9 : 3) * 0.85 * SQFT)
export const paintFor = (paint: Record<string, string> | undefined, roomId: string) => paintById(paint?.[roomId] ?? paint?.all)
// Outside walls: the house's perimeter, every floor, less ~20% for windows and doors; weather-proof paint costs ~25% more
export const outsideSqft = (plan: HousePlan) => Math.round(2 * (plan.width + plan.depth) * 3.1 * plan.floors * 0.8 * SQFT)
export function paintTotal(plan: HousePlan, paint: Record<string, string> | undefined) {
  // a feature wall is about a quarter of the room's wall area, at its own colour's rate; the finish scales the rate
  const rooms = plan.rooms.filter(paintable).map(r => {
    const p = paintFor(paint, r.id), a = accentFor(paint, r.id), sqft = paintSqft(r), x = FINISHES[finishOf(paint, r.id)].x
    // each wall's share of the area is its length over the room's perimeter, at its own colour's rate
    const rate = EDGES.reduce((s, e) => s + ((e === 'front' || e === 'back' ? r.w : r.d) / (2 * (r.w + r.d))) * ((wallPaint(paint, r.id, e) ?? p)?.rate ?? 0), 0)
    const cost = p ? Math.round(sqft * x * rate) : 0
    return { room: r, paint: p, accent: a, sqft, cost }
  })
  const out = paintById(paint?.outside)
  const outside = out ? Math.round(outsideSqft(plan) * out.rate * 1.25 * FINISHES[finishOf(paint, 'outside')].x) : 0
  return { rooms, outside, total: rooms.reduce((s, x) => s + x.cost, 0) + outside }
}

// The colour of the outside walls: their own colour if chosen, else the whole-house inside paint, or else the colour on the most wall area
export function mainPaint(plan: HousePlan, paint: Record<string, string> | undefined) {
  if (!paint || !Object.keys(paint).length) return undefined
  if (paint.outside) return paintById(paint.outside)
  if (paint.all) return paintById(paint.all)
  const area: Record<string, number> = {}
  for (const r of plan.rooms.filter(paintable)) { const id = paint[r.id]; if (id) area[id] = (area[id] ?? 0) + paintSqft(r) }
  const top = Object.entries(area).sort((a, b) => b[1] - a[1])[0]?.[0]
  return paintById(top)
}
