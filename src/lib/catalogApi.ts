import { SAMPLE_PAINTS } from '../house/paint'
import type { Paint } from '../house/paint'
// Plots for sale and contractors from the admin-managed catalogue (api/catalog). Falls back to the sample data offline.
import { SAMPLE_CONTRACTORS, SAMPLE_LISTINGS } from '../journey/journey'
import type { Contractor, Land } from '../journey/journey'
import { SAMPLE_CATEGORIES, SAMPLE_FURNITURE } from '../furniture/furniture'
import type { Furniture, FurnitureCategory } from '../furniture/furniture'
import { SAMPLE_PLAN_TEMPLATES } from '../house/house'
import type { PlanTemplate } from '../house/house'

export type CatalogType = 'plots' | 'contractors' | 'furniture' | 'categories' | 'plans' | 'paints'
type ItemOf<T extends CatalogType> = T extends 'plots' ? Land : T extends 'contractors' ? Contractor : T extends 'furniture' ? Furniture : T extends 'plans' ? PlanTemplate : T extends 'paints' ? Paint : FurnitureCategory
const SEED = { plots: SAMPLE_LISTINGS, contractors: SAMPLE_CONTRACTORS, furniture: SAMPLE_FURNITURE, categories: SAMPLE_CATEGORIES, plans: SAMPLE_PLAN_TEMPLATES, paints: SAMPLE_PAINTS }
const cache: Partial<Record<CatalogType, unknown[]>> = {}

export async function loadCatalog<T extends CatalogType>(type: T, fresh = false): Promise<ItemOf<T>[]> {
  if (!fresh && cache[type]) return cache[type] as ItemOf<T>[]
  try {
    const r = await fetch(`api/catalog?type=${type}`)
    if (!r.ok) throw new Error()
    const j = await r.json() as { items: ItemOf<T>[] }
    cache[type] = j.items
    return j.items
  } catch {
    return SEED[type] as ItemOf<T>[]
  }
}
export const cachedCatalog = <T extends CatalogType>(type: T): ItemOf<T>[] => (cache[type] as ItemOf<T>[]) ?? SEED[type] as ItemOf<T>[]

async function admin(method: 'POST' | 'DELETE', pin: string, body: object) {
  const r = await fetch('api/catalog', { method, headers: { 'content-type': 'application/json', 'x-admin-pin': pin }, body: JSON.stringify(body) })
  const j = await r.json().catch(() => ({})) as { items?: unknown[]; error?: string }
  if (!r.ok) throw new Error(j.error || 'Could not save')
  return j.items ?? []
}
export const saveItem = async (type: CatalogType, pin: string, item: Record<string, unknown>) => { const items = await admin('POST', pin, { type, item }); cache[type] = items; return items }
export const removeItem = async (type: CatalogType, pin: string, id: string) => { const items = await admin('DELETE', pin, { type, id }); cache[type] = items; return items }
