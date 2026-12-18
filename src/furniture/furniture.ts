// Furniture the showroom sells, in categories the admin manages. Customers pick pieces into their home.
import { PRODUCTS, fewByPrice } from '../lib/catalogue.ts'
import polyhaven from './polyhaven.json' with { type: 'json' }

// Main groups are rooms; each has its own categories (admin can add more); items sit in a category.
export type Room = 'living' | 'bedroom' | 'dining' | 'kitchen' | 'bathroom' | 'study' | 'pooja' | 'outdoor' | 'any'
export type FurnitureCategory = { id: string; name: string; room: Room }
// model: a glTF 3D model link (free Poly Haven models); credit: who made it
export type Furniture = { id: string; name: string; category: string; price: number; brand?: string; style?: string; size?: string; about?: string; photos?: string[]; rating?: number; stock?: number; model?: string; credit?: string; starter?: boolean }
export type Pick = { id: string; qty: number; room?: string; color?: string } // room: which room it goes in; color: its fabric/wood tint

export const ROOMS: { id: Room; name: string }[] = [
  { id: 'living', name: 'Living room' }, { id: 'bedroom', name: 'Bedroom' }, { id: 'dining', name: 'Dining' },
  { id: 'kitchen', name: 'Kitchen' }, { id: 'bathroom', name: 'Bathroom' }, { id: 'study', name: 'Study' },
  { id: 'pooja', name: 'Pooja room' }, { id: 'outdoor', name: 'Outdoor & garden' }, { id: 'any', name: 'Any room' },
]
const u = (id: string) => `https://images.unsplash.com/photo-${id}`

export const SAMPLE_CATEGORIES: FurnitureCategory[] = [
  { id: 'sofa', name: 'Sofas', room: 'living' }, { id: 'armchair', name: 'Armchairs', room: 'living' },
  { id: 'coffee', name: 'Coffee tables', room: 'living' }, { id: 'sidetable', name: 'Side tables', room: 'living' },
  { id: 'tv', name: 'TV units & consoles', room: 'living' }, { id: 'shelf', name: 'Shelves & cabinets', room: 'living' },
  { id: 'light', name: 'Lights & fans', room: 'living' }, { id: 'decor', name: 'Decor & mirrors', room: 'living' }, { id: 'plant', name: 'Indoor plants', room: 'living' },
  { id: 'bed', name: 'Beds', room: 'bedroom' }, { id: 'nightstand', name: 'Nightstands', room: 'bedroom' }, { id: 'wardrobe', name: 'Wardrobes & dressers', room: 'bedroom' },
  { id: 'diningtable', name: 'Dining tables & sets', room: 'dining' }, { id: 'diningchair', name: 'Dining chairs', room: 'dining' }, { id: 'crockery', name: 'Crockery & serveware', room: 'dining' },
  { id: 'kitchenTap', name: 'Kitchen taps & sinks', room: 'kitchen' }, { id: 'appliance', name: 'Appliances', room: 'kitchen' }, { id: 'cookware', name: 'Cookware', room: 'kitchen' },
  { id: 'stool', name: 'Bar stools', room: 'kitchen' }, { id: 'sinkunit', name: 'Kitchen sink units', room: 'kitchen' }, { id: 'hobunit', name: 'Hob & chimney units', room: 'kitchen' }, { id: 'fridge', name: 'Fridges', room: 'kitchen' }, { id: 'rack', name: 'Storage racks', room: 'kitchen' },
  { id: 'toilet', name: 'Toilets & WCs', room: 'bathroom' }, { id: 'basin', name: 'Wash basins', room: 'bathroom' }, 
  { id: 'shower', name: 'Showers', room: 'bathroom' }, { id: 'bathtub', name: 'Bathtubs', room: 'bathroom' }, { id: 'vanity', name: 'Vanities & cabinets', room: 'bathroom' },
  { id: 'bathAcc', name: 'Towel racks & mirrors', room: 'bathroom' },
  { id: 'desk', name: 'Desks', room: 'study' }, { id: 'deskchair', name: 'Study chairs', room: 'study' }, { id: 'lamp', name: 'Desk lamps', room: 'study' },
  { id: 'diya', name: 'Lamps & diyas', room: 'pooja' }, { id: 'brass', name: 'Brass ware', room: 'pooja' },
  { id: 'garden', name: 'Garden seating', room: 'outdoor' }, { id: 'planter', name: 'Planters', room: 'outdoor' }, { id: 'outlight', name: 'Outdoor lights', room: 'outdoor' },
]
// The showroom's real bathroom and kitchen products (tiles stay in the Tiles & fittings step)
const PRODUCT_CAT: Record<string, string> = { toilet: 'toilet', basin: 'basin', faucet: 'faucet', shower: 'shower', bathtub: 'bathtub', vanity: 'vanity', accessories: 'bathAcc', kitchenFaucet: 'kitchenTap' }
const SHOWROOM: Furniture[] = PRODUCTS.filter(p => PRODUCT_CAT[p.category]).map(p => ({
  id: `p-${p.id}`, name: p.name.trim(), category: PRODUCT_CAT[p.category], price: p.price, brand: p.brand, style: p.styles[0],
  about: p.specs.slice(0, 3).join(' · '), photos: [p.image], rating: Math.round((3.5 + p.quality / 7) * 10) / 10, stock: 3 + (p.looks % 7),
}))
// Sample pieces with free Unsplash photos, for the demo
const PHOTO_ITEMS: Furniture[] = [
  { id: 'f1', name: 'Kerala teak 3-seater', category: 'sofa', price: 48000, brand: 'Showroom', style: 'warm', size: '210 × 85 cm', rating: 4.6, stock: 6, photos: [u('1555041469-a586c61ea9bc')], about: 'Solid teak frame, green fabric cushions.' },
  { id: 'f2', name: 'Crimson fabric sofa', category: 'sofa', price: 36000, brand: 'Showroom', style: 'modern', size: '195 × 80 cm', rating: 4.3, stock: 4, photos: [u('1567016432779-094069958ea5')] },
  { id: 'f3', name: 'Leather 2-seater', category: 'sofa', price: 62000, brand: 'Showroom', style: 'luxe', size: '160 × 85 cm', rating: 4.8, stock: 2, photos: [u('1512212621149-107ffe572d2f')] },
  { id: 'f4', name: 'Lounge armchair', category: 'armchair', price: 14500, style: 'warm', rating: 4.5, stock: 8, photos: [u('1757969704802-4d0050f038d7')] },
  { id: 'f5', name: 'Round tub chair', category: 'armchair', price: 18500, style: 'modern', rating: 4.4, stock: 5, photos: [u('1759722667456-71e7bfd118b2')] },
  { id: 'f6', name: 'Modern coffee table', category: 'coffee', price: 9500, style: 'modern', rating: 4.2, stock: 10, photos: [u('1758565811033-84d1365000c6')] },
  { id: 'f7', name: 'Rustic wood coffee table', category: 'coffee', price: 12500, style: 'warm', rating: 4.6, stock: 7, photos: [u('1777513538143-8525eb3943f6')] },
  { id: 'f8', name: 'Oak wall TV unit', category: 'tv', price: 27000, style: 'modern', size: '180 cm', rating: 4.4, stock: 5, photos: [u('1781032392300-ed3bdf78ef4c')] },
  { id: 'f9', name: 'Low TV rack', category: 'tv', price: 11000, style: 'warm', size: '150 cm', rating: 4.1, stock: 9, photos: [u('1621431968395-aa88d785ef9a')] },
  { id: 'f10', name: 'Queen bed, storage', category: 'bed', price: 42000, style: 'modern', size: '5 × 6.5 ft', rating: 4.5, stock: 6, photos: [u('1635594202056-9ea3b497e5c0')] },
  { id: 'f11', name: 'Tufted king bed', category: 'bed', price: 68000, style: 'luxe', size: '6 × 6.5 ft', rating: 4.7, stock: 3, photos: [u('1505693416388-ac5ce068fe85')] },
  { id: 'f12', name: 'Two-door wooden wardrobe', category: 'wardrobe', price: 32000, style: 'warm', size: '120 × 210 cm', rating: 4.3, stock: 5, photos: [u('1558997519-83ea9252edf8')] },
  { id: 'f13', name: '6-seater wooden dining', category: 'diningtable', price: 54000, style: 'warm', rating: 4.6, stock: 4, photos: [u('1758977404039-6e834be8eca8')] },
  { id: 'f14', name: '4-seater dining set', category: 'diningtable', price: 29000, style: 'modern', rating: 4.2, stock: 6, photos: [u('1604578762246-41134e37f9cc')] },
  { id: 'f15', name: 'Black dining set', category: 'diningtable', price: 46000, style: 'luxe', rating: 4.4, stock: 3, photos: [u('1615066390971-03e4e1c36ddf')] },
  { id: 'f16', name: 'Study desk with shelves', category: 'desk', price: 21000, style: 'modern', rating: 4.5, stock: 6, photos: [u('1772475385529-92037713a057')] },
]

// Free CC0 3D models (Kenney Furniture Kit, served from /models/kenney) for pieces that had only a photo.
// Every piece the shop sells must have a 3D model, so it can be placed in the 3D home.
const K = (n: string) => `/models/kenney/${n}.glb`
const BY_ID: Record<string, string> = {
  f1: 'loungeSofaLong', f2: 'loungeSofa', f3: 'loungeDesignSofa', f4: 'loungeChair', f5: 'loungeChairRelax',
  f6: 'tableCoffeeGlass', f7: 'tableCoffee', f8: 'cabinetTelevisionDoors', f9: 'cabinetTelevision',
  f10: 'bedDouble', f11: 'bedDouble', f12: 'bookcaseClosedDoors', f13: 'tableCloth', f14: 'table', f15: 'tableGlass', f16: 'desk',
}
const BY_CAT: Record<string, string[]> = {
  toilet: ['toilet', 'toiletSquare'], basin: ['bathroomSink', 'bathroomSinkSquare'], shower: ['shower', 'showerRound'],
  bathtub: ['bathtub'], vanity: ['bathroomCabinet', 'bathroomCabinetDrawer'], bathAcc: ['bathroomMirror'], kitchenTap: ['kitchenSink'],
}
// Kenney's blocky models look like placeholders next to the real scans, whose photo is the model itself:
// a piece with only a photo is shown only where there is no real scan of its kind (then with a Kenney model)
const REAL = new Map<string, string[]>()
for (const f of polyhaven as Furniture[]) if (f.model) REAL.set(f.category, [...(REAL.get(f.category) ?? []), f.model])
const withModel = (f: Furniture, i: number): Furniture => {
  if (f.model) return f
  // a borrowed model never matches the photo (a tufted bed showed as an iron frame): when real scans of this kind exist, the photo-only piece is left out
  if (REAL.get(f.category)?.length) return { ...f, model: undefined }
  const m = BY_ID[f.id] ?? BY_CAT[f.category]?.[i % (BY_CAT[f.category]?.length || 1)]
  return m ? { ...f, model: K(m), credit: f.credit ?? 'Kenney (CC0)' } : f
}
// Modern flat TVs (real sizes, 16:9 panels) on their own TV unit: Poly Haven has only old box TVs
const TVS: Furniture[] = [
  { id: 'tv-32', name: '32" Smart LED TV with teak unit', category: 'tv', price: 16990, brand: 'Interio', size: '32 inch · unit 180 cm', model: '/models/tv/tv32.glb', rating: 4.2, stock: 14 },
  { id: 'tv-43', name: '43" 4K Smart TV with oak unit', category: 'tv', price: 29990, brand: 'Interio', size: '43 inch · unit 180 cm', model: '/models/tv/tv43.glb', rating: 4.4, stock: 11 },
  { id: 'tv-55', name: '55" 4K QLED TV with white unit', category: 'tv', price: 49990, brand: 'Interio', size: '55 inch · unit 180 cm', model: '/models/tv/tv55.glb', rating: 4.5, stock: 7 },
  { id: 'tv-65', name: '65" 4K OLED TV with walnut unit', category: 'tv', price: 1_14_990, brand: 'Interio', size: '65 inch · unit 180 cm', model: '/models/tv/tv65.glb', rating: 4.7, stock: 4 },
]
// Modular kitchen pieces: each one is its own item with a price, so the customer can move, turn or swap it
const KITCHEN: Furniture[] = [
  { id: 'mk-sink-lam', name: 'Sink unit 180 cm, green laminate, with wall cabinets', category: 'sinkunit', price: 42000, brand: 'Interio', size: '180 × 60 cm', model: '/models/kitchen/sink-lam.glb', rating: 4.3, stock: 9 },
  { id: 'mk-sink-acr', name: 'Sink unit 180 cm, white acrylic, black quartz top', category: 'sinkunit', price: 78000, brand: 'Interio', size: '180 × 60 cm', model: '/models/kitchen/sink-acr.glb', rating: 4.6, stock: 5 },
  { id: 'mk-hob', name: 'Hob unit 120 cm with 4-burner glass hob and chimney', category: 'hobunit', price: 48000, brand: 'Interio', size: '120 × 60 cm', model: '/models/kitchen/hob-basic.glb', rating: 4.3, stock: 8 },
  { id: 'mk-hob-oven', name: 'Hob unit 120 cm with built-in oven and chimney', category: 'hobunit', price: 96000, brand: 'Interio', size: '120 × 60 cm', model: '/models/kitchen/hob-oven.glb', rating: 4.7, stock: 4 },
  { id: 'fr-340', name: 'Double-door fridge 340 L, silver', category: 'fridge', price: 32990, brand: 'Interio', size: '70 × 68 × 175 cm', model: '/models/kitchen/fridge-dd.glb', rating: 4.4, stock: 12 },
  { id: 'fr-650', name: 'Side-by-side fridge 650 L, black', category: 'fridge', price: 79990, brand: 'Interio', size: '92 × 68 × 180 cm', model: '/models/kitchen/fridge-sbs.glb', rating: 4.6, stock: 6 },
]
// Real scanned-quality pieces from Sketchfab (CC Attribution: credit shown with each)
const SKETCHFAB: Furniture[] = [
  { id: 'sf-sofa-modern', name: 'Modern 3-seater fabric sofa', category: 'sofa', price: 54990, brand: 'Interio', size: '220 × 95 cm', model: '/models/sf/sofa-modern.glb', rating: 4.6, stock: 8, credit: '"modern sofa" by AM ARCHITECTURE, CC BY (Sketchfab)', starter: true },
  { id: 'sf-coffee-noguchi', name: 'Noguchi glass coffee table', category: 'coffee', price: 18990, brand: 'Interio', size: '128 × 93 cm', model: '/models/sf/coffee-noguchi.glb', rating: 4.7, stock: 10, credit: '"Noguchi Coffee Table" by Deborah Kumagai, CC BY (Sketchfab)', starter: true },
  { id: 'sf-armchair-366', name: '366 lounge armchair', category: 'armchair', price: 24990, brand: 'Interio', size: '72 × 72 cm', model: '/models/sf/armchair-366.glb', rating: 4.5, stock: 9, credit: '"366 Armchair" by hectopod, CC BY (Sketchfab)', starter: true },
]
const ALL_FURNITURE: Furniture[] = [...PHOTO_ITEMS, ...SHOWROOM, ...(polyhaven as Furniture[]), ...TVS, ...KITCHEN, ...SKETCHFAB].map(withModel).filter(f => f.model)
// 5 per kind at different prices, real scans first
export const SAMPLE_FURNITURE: Furniture[] = [...new Set(ALL_FURNITURE.map(f => f.category))].flatMap(c => fewByPrice(ALL_FURNITURE.filter(f => f.category === c && (c !== 'tv' || f.model?.includes('/models/tv/'))), 5, f => (f.starter ? 3 : f.model?.includes('/models/tv/') ? 2 : f.model?.includes('/kenney') ? 0 : 1)))

export const furnitureTotal = (picks: Pick[] = [], items: Furniture[]) =>
  picks.reduce((s, p) => s + (items.find(f => f.id === p.id)?.price ?? 0) * p.qty, 0)
export function setPick(picks: Pick[] = [], id: string, qty: number): Pick[] {
  const q = Math.max(0, Math.min(20, Math.round(qty)))
  const rest = picks.filter(p => p.id !== id)
  return q ? [...rest, { id, qty: q }] : rest
}
// One piece in one room (its own colour too): replaces what that room had of the same item
export function setRoomPick(picks: Pick[] = [], id: string, qty: number, room: string, color?: string): Pick[] {
  const rest = picks.filter(p => !(p.id === id && p.room === room))
  const q = Math.max(0, Math.min(20, Math.round(qty)))
  return q ? [...rest, { id, qty: q, room, ...(color ? { color } : {}) }] : rest
}
