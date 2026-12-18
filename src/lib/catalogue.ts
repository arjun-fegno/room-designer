// ABC Emporio catalogue (abcemporio.com). Prices are INR, GST inclusive, INDICATIVE —
// the website publishes no prices. Tiles are priced per sq.ft; everything else per piece.
import data from './abc-catalogue.json' with { type: 'json' }

export type Category =
  | 'floorTile' | 'wallTile' | 'toilet' | 'basin' | 'faucet'
  | 'shower' | 'bathtub' | 'vanity' | 'accessories' | 'kitchenFaucet'

export type Style = 'modern' | 'warm' | 'luxe'

export const STYLES: { id: Style; name: string; blurb: string }[] = [
  { id: 'modern', name: 'Modern Minimal', blurb: 'Matte black, white and concrete greys' },
  { id: 'warm', name: 'Warm Natural', blurb: 'Oak, terracotta and soft beige stone' },
  { id: 'luxe', name: 'Classic Luxe', blurb: 'Marble, brushed gold and deep greens' },
]

export const CATEGORIES: { id: Category; name: string; unit: 'sqft' | 'pc' }[] = [
  { id: 'floorTile', name: 'Floor Tiles', unit: 'sqft' },
  { id: 'wallTile', name: 'Wall Tiles', unit: 'sqft' },
  { id: 'toilet', name: 'Toilets & WCs', unit: 'pc' },
  { id: 'basin', name: 'Wash Basins', unit: 'pc' },
  { id: 'faucet', name: 'Faucets', unit: 'pc' },
  { id: 'shower', name: 'Showers', unit: 'pc' },
  { id: 'bathtub', name: 'Bathtubs', unit: 'pc' },
  { id: 'vanity', name: 'Cabinets & Furniture', unit: 'pc' },
  { id: 'accessories', name: 'Towel racks & Mirrors', unit: 'pc' },
  { id: 'kitchenFaucet', name: 'Kitchen taps', unit: 'pc' },
]

// Visual descriptor consumed by the 3D scene. Every product maps to exactly one look.
export type Visual = {
  kind: string        // shape variant, meaning depends on category
  color: string       // main body / tile colour (from the product photo or its finish)
  accent?: string     // finish, vein or grout colour
  size?: number       // tile size in metres (long edge) / fixture size
  size2?: number      // tile short edge in metres
  texture?: string    // tile photo used as the 3D texture
}

export type Product = {
  id: string
  sku: string         // ABC Emporio item number
  name: string
  category: Category
  brand: string
  collection: string
  price: number       // INDICATIVE, per unit (sq.ft for tiles) — abcemporio.com lists no prices
  quality: number     // 1..10 build quality / brand tier
  looks: number       // 1..10 visual appeal
  styles: Style[]
  specs: string[]
  visual: Visual
  image: string       // product photo from abcemporio.com (local copy)
  url: string         // product page on abcemporio.com
}

// Real ABC Emporio products, imported by scripts/import_abc.py from the public catalogue.
export const PRODUCTS: Product[] = (data as { products: Product[] }).products
export const PRICE_NOTE = 'Indicative price — final price quoted by the retailer'

export const byId = (id: string) => PRODUCTS.find(p => p.id === id)
// A short, clear choice: at most 5 per kind, spread from cheapest to dearest, no two at the same price
export function fewByPrice<T extends { price: number }>(list: T[], n = 5, better: (x: T) => number = () => 0): T[] {
  const one = new Map<number, T>()
  for (const x of [...list].sort((a, b) => better(b) - better(a))) if (!one.has(x.price)) one.set(x.price, x)
  const u = [...one.values()].sort((a, b) => a.price - b.price)
  if (u.length <= n) return u
  return Array.from({ length: n }, (_, i) => u[Math.round((i * (u.length - 1)) / (n - 1))])
}
export const inCategory = (c: Category) => fewByPrice(PRODUCTS.filter(p => p.category === c))

// Existing (pre-renovation) fixtures shown in "before" renders. Not for sale, never priced.
export const EXISTING: Record<Category, Visual | null> = {
  floorTile: { kind: 'plain', color: '#b9ac94', accent: '#8f8572', size: 0.3 },
  wallTile: { kind: 'plain', color: '#c7d6da', accent: '#a9b8bb', size: 0.2 },
  toilet: { kind: 'floor', color: '#eeeae0' },
  basin: { kind: 'pedestal', color: '#eeeae0' },
  faucet: { kind: 'pillar', color: '#b8bcc0' },
  shower: { kind: 'basic', color: '#b8bcc0' },
  bathtub: { kind: 'alcove', color: '#eeeae0', size: 1.5 }, // only drawn when room.existingTub
  vanity: null,
  accessories: { kind: 'rect', color: '#b8bcc0' },
  kitchenFaucet: null,
}

export type Room = {
  id: string
  name: string
  blurb: string
  width: number   // metres, back wall
  depth: number   // metres, side walls
  floorSqft: number
  wallSqft: number  // tiled wall area (full height in wet zones)
  hasTub: boolean   // tub fits / required in layout
  existingTub: boolean
}

export const ROOMS: Room[] = [
  { id: 'compact', name: 'Compact City Bathroom', blurb: '5′ × 8′ apartment bathroom, shower only', width: 2.4, depth: 1.6, floorSqft: 40, wallSqft: 210, hasTub: false, existingTub: false },
  { id: 'family', name: 'Family Bathroom', blurb: '7′ × 10′ with an old built-in tub', width: 3.0, depth: 2.2, floorSqft: 71, wallSqft: 270, hasTub: true, existingTub: true },
  { id: 'ensuite', name: 'Master Ensuite', blurb: '9′ × 11′ open plan, room for a freestanding tub', width: 3.4, depth: 2.7, floorSqft: 99, wallSqft: 330, hasTub: true, existingTub: false },
]

export const EXCLUSIONS = [
  'Installation labour, plumbing and electrical work',
  'Demolition, debris removal and waterproofing',
  'Tile adhesive, grout and trims',
  'Delivery charges',
  'Prices are indicative; final prices are quoted by the retailer',
  'Lighting, plants and décor shown in the render (styling only)',
]

export const inr = (n: number) => '₹' + Math.round(n).toLocaleString('en-IN')
