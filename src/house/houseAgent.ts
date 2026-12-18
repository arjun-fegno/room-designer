import { getCam, setCam } from './view3d.ts'
// while the customer walks inside, a change shows right where they stand: Aria never pulls them out to another view
const walking = () => !!getCam().here
import { groupOf } from './house.ts'
// Aria on the whole-home planner: runs her tools on the planner (so the screen follows the conversation),
// describes what is on screen for her, and a keyword "offline brain" for when no AI key is set.
import { STYLES, byId, inCategory, inr } from '../lib/catalogue.ts'
import type { Category, Style } from '../lib/catalogue.ts'
import type { PlanKind } from '../lib/engine.ts'
import { demandOf, landPrice, topBid } from '../journey/journey.ts'
import { FINISHES, isCustom, paintById, paints, paintTotal } from './paint.ts'
import { furnitureTotal, setPick, setRoomPick } from '../furniture/furniture.ts'
import type { Furniture, FurnitureCategory, Pick } from '../furniture/furniture.ts'
import type { Land } from '../journey/journey.ts'
import { GROUPS, SAMPLE_PLAN_TEMPLATES, buildable, catName, layoutPlan, specToLayout, checkPlot, editPlan, houseLines, houseTotals, makeHousePlan, planFor, plansFor } from './house.ts'
import type { Bhk, Facing, Group, HouseDesign, HousePlan, LayoutSpec, PlanEdit, PlanTemplate, Plot, RoomType } from './house.ts'

// `told`: what the customer has actually said. The rest are starting values the engine needs, never shown or assumed as theirs.
export type Told = 'width' | 'depth' | 'floors' | 'bedrooms' | 'facing' | 'budget' | 'style'
export type LandPick = { id: string; place: string; cents: number; price: number }
// hasPlot: owns land (true), needs land (false), not asked yet (undefined). land: the listed plot they picked. plots: listings shown beside the chat.
export type HouseState = { plot: Plot; budget: number; style: Style; plan: HousePlan | null; design: HouseDesign; told?: Told[]; hasPlot?: boolean; land?: LandPick | null; plots?: string[]; furniture?: Pick[]; furnitureShown?: string[]; family?: Family; options?: PlanOption[]; optionsAt?: number; stage?: 'plan' | 'finish' | '3d'; paint?: Record<string, string>; done?: string[] }
export type Family = { members: { who: string; room: 'own' | 'shared' | 'none'; floor: 'ground' | 'first' | 'any'; needs?: string | null }[]; floors?: number | null; extra_rooms: string[] }
export type PlanOption = { name: string; why: string; plan: HousePlan }
// the steps after the plan, in order (the same as the screen's SECTIONS)
const STEPS3 = [{ id: 'paint', name: 'Wall paint' }, { id: 'tiles', name: 'Tiles' }, { id: 'fittings', name: 'Fittings' }, { id: 'furniture', name: 'Furniture' }]
export type HouseView = 'outside' | 'walk' | '3d' | 'plan' | 'furniture' | 'paint' | 'top'
export type HouseUI = { go: (step: 'plot' | 'plans' | 'design' | 'quote') => void; view: (v: HouseView) => void; contact: (summary: string, visit: boolean) => void; journey?: (action: string, value: string) => Out }
export type Out = { result: unknown; error?: boolean }

const VIEWS: Record<string, HouseView> = { outside: 'outside', walkthrough: 'walk', inside: '3d', plan: 'plan', furniture: 'furniture', paint: 'paint', top: 'top' }

function summary(h: HouseState) {
  if (!h.plan) return null
  const t = houseTotals(h.plan, h.design, h.budget)
  return {
    plan: h.plan.name, built_up_sqft: h.plan.builtUpSqft, total: inr(t.total), budget: inr(h.budget),
    [t.over ? 'over_budget_by' : 'remaining']: inr(Math.abs(t.remaining)),
    products: GROUPS.map(g => ({ area: g.name, items: houseLines(h.plan!, h.design).filter(l => l.group === g.id).map(l => `${catName(l.category)}: ${l.product.name.trim()} (${inr(l.cost)})`) })).filter(g => g.items.length),
  }
}

export function createHouseExecutor(get: () => HouseState, set: (h: HouseState) => void, ui: HouseUI, listings: () => Land[] = () => [], shop: () => { items: Furniture[]; cats: FurnitureCategory[] } = () => ({ items: [], cats: [] }), templates: () => PlanTemplate[] = () => SAMPLE_PLAN_TEMPLATES) {
  let planTries = 0 // failed plan attempts in a row: after two, Aria asks the customer instead of retrying
  return function execute(name: string, input: Record<string, unknown>): Out {
    let h = get()
    // a chosen listed plot already gives size and facing (older projects saved only the size)
    const picked = h.land && listings().find(x => x.id === h.land!.id)
    if (picked && picked.facing && !(h.told ?? []).includes('facing')) {
      h = { ...h, plot: { ...h.plot, widthFt: picked.widthFt, depthFt: picked.depthFt, facing: picked.facing as Plot['facing'] }, told: [...new Set([...(h.told ?? []), 'width', 'depth', 'facing'] as Told[])] }
      set(h)
    }
    if (name === 'set_plot') {
      const plot: Plot = { ...h.plot }
      if (typeof input.width_ft === 'number') plot.widthFt = Math.round(input.width_ft)
      if (typeof input.depth_ft === 'number') plot.depthFt = Math.round(input.depth_ft)
      if (input.floors === 1 || input.floors === 2) plot.floors = input.floors
      if ([2, 3, 4].includes(input.bedrooms as number)) plot.bedrooms = input.bedrooms as Bhk
      if (['North', 'East', 'South', 'West'].includes(input.facing as string)) plot.facing = input.facing as Facing
      const bad = checkPlot(plot)
      if (bad) return { result: bad, error: true }
      let budget = h.budget
      if (typeof input.budget === 'number') {
        if (input.budget < 50000) return { result: 'The budget for products should be at least ₹50,000', error: true }
        budget = Math.min(Math.round(input.budget), 100_000_000)
      }
      const style = STYLES.find(s => s.id === input.style)?.id ?? h.style
      const told = new Set(h.told ?? [])
      for (const [k, t] of [['width_ft', 'width'], ['depth_ft', 'depth'], ['floors', 'floors'], ['bedrooms', 'bedrooms'], ['facing', 'facing'], ['budget', 'budget'], ['style', 'style']] as const) if (input[k] !== null && input[k] !== undefined) told.add(t)
      const sizeChanged = plot.widthFt !== h.plot.widthFt || plot.depthFt !== h.plot.depthFt || plot.floors !== h.plot.floors
      set({ ...h, plot, budget, style, told: [...told], ...(typeof input.has_plot === 'boolean' ? { hasPlot: input.has_plot } : {}), ...(sizeChanged ? { plan: null, design: {} } : {}) })
      if (sizeChanged && h.plan) ui.go('plot')
      return { result: {
        plot: `${plot.widthFt}×${plot.depthFt} ft, ${plot.floors === 2 ? 'two floors (G+1)' : 'single floor'}, ${plot.facing} facing`, budget: inr(budget), style,
        plans: plansFor(plot).map(r => (r.plan ? { bedrooms: r.bhk, fits: true, built_up_sqft: r.plan.builtUpSqft } : { bedrooms: r.bhk, fits: false, why: r.reason })),
      } }
    }
    if (name === 'find_plots') {
      if (h.land && !input.change) return { result: `The customer already chose ${h.land.place} (${h.land.cents} cents). Do not search again or ask about the plot; move on to the family and rooms. Only if they clearly ask for a different plot, call find_plots with change: true.` }
      const place = typeof input.place === 'string' ? input.place.trim().toLowerCase() : ''
      const all = listings()
      const match = (l: Land, byPlace: boolean) => (!byPlace || !place || l.place.toLowerCase().includes(place)) &&
        (typeof input.max_price !== 'number' || landPrice(l) <= input.max_price) && (typeof input.min_cents !== 'number' || l.cents >= input.min_cents)
      let found = all.filter(l => match(l, true)), widened = false
      if (!found.length && place) { found = all.filter(l => match(l, false)); widened = true } // nothing there: show the nearest other places
      const bhk = (h.told ?? []).includes('bedrooms') ? h.plot.bedrooms : 2
      const fits = (l: Land) => !!planFor({ ...h.plot, widthFt: l.widthFt, depthFt: l.depthFt }, bhk).plan || !!planFor({ ...h.plot, widthFt: l.widthFt, depthFt: l.depthFt, floors: 2 }, bhk).plan
      found = found.sort((a, b) => Number(fits(b)) - Number(fits(a)) || landPrice(a) - landPrice(b)).slice(0, 5)
      set({ ...h, hasPlot: false, plots: found.map(l => l.id) })
      if (!found.length) return { result: 'No listed plot matches. Ask if they can stretch the budget, take a smaller plot or look in another area.' }
      return { result: { ...(widened ? { note: `Nothing listed in ${input.place}; these are in other places` } : {}), plots: found.map(l => ({ id: l.id, place: l.place, cents: l.cents, size_ft: `${l.widthFt} x ${l.depthFt}`, price: inr(landPrice(l)), road: l.road || undefined, note: l.note, facing: l.facing, area_rating: l.rating, demand: demandOf(l), bids: l.bids?.length ?? 0, top_bid: topBid(l) ? inr(topBid(l)) : undefined, nearby: l.nearby, house_fits: fits(l) })) } }
    }
    if (name === 'note_family') {
      const members = (Array.isArray(input.members) ? input.members : []).slice(0, 15) as Family['members']
      const family: Family = { members, floors: typeof input.floors === 'number' ? input.floors : null, extra_rooms: (Array.isArray(input.extra_rooms) ? input.extra_rooms : []).map(String).slice(0, 10) }
      const own = members.filter(m => m.room === 'own').length
      set({ ...h, family, ...(family.floors === 1 || family.floors === 2 ? { plot: { ...h.plot, floors: family.floors as 1 | 2 } } : {}) })
      return { result: { noted: `${members.length} people, ${own} need their own bedroom`, next: 'If anything is unclear (floors, who is upstairs, extra rooms), ask one question. When you have a clear picture, call propose_plans with three options.' } }
    }
    if (name === 'propose_plans') {
      // a plan is already chosen: do not redraw unless the customer clearly wants to change it
      if (h.plan && !input.change) return { result: { already_chosen: h.plan.name, next: 'The customer already chose this plan. Do not draw new plans. Move on to paint, then tiles, then fittings, then furniture. Only if they clearly ask to change the plan, call propose_plans again with change: true.' } }
      planTries++
      const opts = (Array.isArray(input.options) ? input.options : []).slice(0, 3) as { name: string; why: string; template_id: string | null; layout: LayoutSpec | null }[]
      if (!opts.length) return { result: 'Give one to three options', error: true }
      const good: PlanOption[] = [], bad: string[] = []
      opts.forEach((o, i) => {
        const t = o.template_id ? templates().find(x => x.id === o.template_id) : null
        if (o.template_id && !t) { bad.push(`Option ${i + 1}: no template ${o.template_id}`); return }
        const spec = t ? t.spec : o.layout
        if (!spec) { bad.push(`Option ${i + 1}: give a layout or a template_id`); return }
        const l = specToLayout(spec)
        const r = l.layout ? layoutPlan(h.plot, l.layout, String(o.name).slice(0, 40)) : { error: l.error }
        const sig = r.plan && r.plan.rooms.map(x => `${x.type}${x.floor}${Math.round(x.x)}${Math.round(x.w)}${Math.round(x.d)}`).sort().join()
        const misfit = r.plan ? familyMisfit(r.plan, h.family) : null
        if (!r.plan) bad.push(`Option ${i + 1} (${o.name}): ${r.error}`)
        else if (misfit) bad.push(`Option ${i + 1} (${o.name}): ${misfit}`)
        else if (good.some(g => g.plan.rooms.map(x => `${x.type}${x.floor}${Math.round(x.x)}${Math.round(x.w)}${Math.round(x.d)}`).sort().join() === sig)) bad.push(`Option ${i + 1} (${o.name}) is the same as another option; make each option really different (rooms, floors or arrangement)`)
        else good.push({ name: String(o.name).slice(0, 40), why: String(o.why).slice(0, 200), plan: r.plan })
      })
      // fewer than three working options: add the app's own family plans so the customer always has real choices
      const sigOf = (p: HousePlan) => p.rooms.map(x => `${x.type}${x.floor}${Math.round(x.x)}${Math.round(x.w)}${Math.round(x.d)}`).sort().join()
      if (good.length < 3) for (const a of autoOptions(h)) if (good.length < 3 && !good.some(g => sigOf(g.plan) === sigOf(a.plan))) good.push(a)
      // nothing fits the whole family on this plot (e.g. six own bedrooms on 5 cents): offer the most bedrooms that do fit, and say so
      let tooBig = ''
      if (!good.length && h.family?.members.length) {
        const own = h.family.members.filter(m => m.room === 'own')
        for (let k = own.length - 1; k >= 2 && good.length < 3; k--) {
          const keep = new Set([...own.filter(m => m.floor === 'ground'), ...own.filter(m => m.floor !== 'ground')].slice(0, k))
          const fam = { ...h.family, members: h.family.members.map(m => (m.room === 'own' && !keep.has(m) ? { ...m, room: 'none' as const } : m)) }
          for (const a of autoOptions({ ...h, family: fam })) if (good.length < 3 && !good.some(g => sigOf(g.plan) === sigOf(a.plan))) good.push(a)
          if (good.length && !tooBig) tooBig = `This plot (${h.plot.widthFt} × ${h.plot.depthFt} ft) fits at most ${k} bedrooms, not ${own.length + (h.family.members.some(m => m.room === 'shared') ? 1 : 0)}. Say this kindly first, then suggest who could share a room (for example the brothers), or a bigger plot.`
        }
      }
      if (good.length) { planTries = 0; set({ ...h, options: good, optionsAt: Date.now() }); ui.view('plan') } // a new time moves the cards to the bottom of the chat
      return { result: {
        shown: good.map((o, i) => ({ option: i + 1, name: o.name, built_up_sqft: o.plan.builtUpSqft, ...(o.plan.floors === 2
          ? { ground_floor: o.plan.rooms.filter(r => r.floor === 0 && r.type !== 'passage').map(r => r.name).join(', '), first_floor: o.plan.rooms.filter(r => r.floor === 1 && r.type !== 'passage').map(r => r.name).join(', ') }
          : { rooms: o.plan.rooms.filter(r => r.type !== 'passage').map(r => r.name).join(', ') }) })),
        ...(tooBig ? { important: tooBig } : {}),
        say: `${bad.length && good.length ? `Your own layouts did NOT work and are NOT shown (${bad.join('; ')}). Do not mention them. ` : ''}Exactly ${good.length} option${good.length === 1 ? ' is' : 's are'} on screen now. Say that number, never more. Describe only what is really in each option (use the floors listed here).`,
        ...(bad.length && !good.length ? { failed: bad, fix: planTries >= 2 ? 'Nothing is shown yet, and it has failed twice. Stop retrying. Tell the customer simply what does not fit (from the reasons above) and ask them what to change, for example fewer bedrooms, rooms upstairs, or sharing a room.' : 'Nothing is shown yet. Do not describe any plan to the customer. Fix every option and call propose_plans again once.' } : { next: 'Describe each option in one short sentence and ask which they like. Draw nothing until they pick and confirm.' }),
      }, ...(good.length ? {} : { error: true }) }
    }
    if (name === 'choose_option') {
      const o = h.options?.[Number(input.option) - 1]
      if (!o) return { result: 'No such option. Call propose_plans first.', error: true }
      const bhk = Math.min(4, Math.max(2, o.plan.bhk)) as Bhk
      const next = { ...h, plan: o.plan, design: {}, plot: { ...h.plot, bedrooms: bhk, floors: o.plan.floors } }
      set(next); ui.go('design'); ui.view('plan')
      return { result: { drawn: o.name, built_up_sqft: o.plan.builtUpSqft, rooms: roomList(o.plan), next: 'Ask how it looks and whether they want any change (bigger room, add or move a room), or to see it from outside.' } }
    }
    if (name === 'edit_plan') {
      if (!h.plan) return { result: 'There is no floor plan yet. Draw one with choose_plan first.', error: true }
      // plans saved before editing existed have no layout: rebuild the same plan with one
      const base = h.plan.layout ? h.plan : planFor({ ...h.plot, floors: h.plan.floors }, h.plan.bhk).plan
      if (!base) return { result: 'Could not edit this plan; draw it again.', error: true }
      const op = String(input.op), room = input.room as string, num = (v: unknown) => (typeof v === 'number' && v > 0 ? v : undefined)
      const e: PlanEdit | null =
        op === 'resize' ? { op, room, width_ft: num(input.width_ft), depth_ft: num(input.depth_ft), bigger: typeof input.bigger === 'boolean' ? input.bigger : undefined }
        : op === 'add' ? (input.room_type ? { op, type: input.room_type as RoomType, near: room, name: (input.name as string) || undefined } : null)
        : op === 'remove' ? { op, room }
        : op === 'swap' ? { op, room, with: input.other_room as string }
        : op === 'change' ? { op, room, type: (input.room_type as RoomType) || undefined, name: (input.name as string) || undefined }
        : op === 'house' ? { op, width_ft: num(input.width_ft), depth_ft: num(input.depth_ft) } : null
      if (!e) return { result: 'Say what kind of room to add (room_type).', error: true }
      if (e.op === 'resize' && !e.width_ft && !e.depth_ft && e.bigger === undefined) return { result: 'Ask how big, or whether bigger or smaller.', error: true }
      const { W, D } = buildable(h.plot)
      const r = editPlan(base, e, W, D)
      if (!r.plan) {
        // Not possible as asked: say why in plain words, and offer changes that DO work on this plan (tried live)
        const why = r.error ?? 'That change did not work'
        const alts = editAlternatives(base, e, W, D)
        return { result: { done: false, asked: describeEdit(base, e), why_not: why, rule: ruleOf(why), ...(alts.length ? { options_that_work: alts } : { options_that_work: 'none found automatically; suggest removing or shrinking a nearby room first, or a different place' }),
          say: 'Do not just say it cannot be done. Explain kindly, like an architect: what they asked, which rule stops it and why that rule protects them (one sentence), then offer the options_that_work in plain words and ask which they prefer. Change nothing until they choose.' } }
      }
      set({ ...h, plan: r.plan }); ui.view('plan')
      return { result: { done: r.did, plan: r.plan.name, built_up_sqft: r.plan.builtUpSqft, rooms: roomList(r.plan),
        ...(r.warnings?.length ? { heads_up: r.warnings.map(x => `${x}. ${ruleOf(x)}`), say: 'The change is made. Tell them what changed, then mention each heads_up kindly in one plain sentence (why it matters) and offer to fix it or keep it their way. Their choice.' } : {}) } }
    }
    if (name === 'find_furniture') {
      const { items, cats } = shop()
      const c = typeof input.category === 'string' ? input.category.toLowerCase() : ''
      const catIds = cats.filter(k => !c || k.id === c || k.name.toLowerCase().includes(c) || k.room === c).map(k => k.id)
      const found = items.filter(f => catIds.includes(f.category) && (typeof input.max_price !== 'number' || f.price <= input.max_price) && (typeof input.style !== 'string' || !f.style || f.style === input.style))
        .sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0)).slice(0, 6)
      set({ ...h, furnitureShown: found.map(f => f.id) }); (walking() || (h.stage === '3d' ? getCam().max || ui.view('furniture') : ui.view('furniture')))
      if (!found.length) return { result: `Nothing matches. Categories we have: ${cats.map(k => `${k.id} (${k.name})`).join(', ')}` }
      return { result: { shown_beside_chat: found.map(f => ({ id: f.id, name: f.name, category: cats.find(k => k.id === f.category)?.name, price: inr(f.price), style: f.style, size: f.size, rating: f.rating, in_stock: f.stock })) } }
    }
    if (name === 'set_paint') {
      const col = String(input.colour ?? '').trim(), fin = String(input.finish ?? '')
      const c = isCustom(col) ? paintById(col.toLowerCase()) : paints().find(p => p.id === col || p.name.toLowerCase() === col.toLowerCase())
      if (!h.plan) return { result: 'Draw the floor plan first', error: true }
      if (fin && !(fin in FINISHES)) return { result: 'Finish must be matte, satin or gloss', error: true }
      if (!c && !(col === '' && fin)) return { result: `Unknown colour. Colours: ${paints().map(p => `${p.id} (${p.name}, ₹${p.rate}/sq.ft)`).join(', ')}`, error: true }
      const room = String(input.room)
      if (room !== 'all' && room !== 'outside' && !h.plan.rooms.some(r => r.id === room)) return { result: `Unknown room. Rooms: all, ${h.plan.rooms.map(r => `${r.id} (${r.name})`).join(', ')}`, error: true }
      const wall = ['front', 'back', 'left', 'right'].includes(String(input.wall)) ? String(input.wall) : ''
      if (wall && (room === 'all' || room === 'outside')) return { result: 'One wall is for one room: give the room id', error: true }
      const paint = { ...h.paint, ...(c ? { [wall ? `wall:${room}:${wall}` : room]: c.id } : {}), ...(fin ? { [`finish:${room}`]: fin } : {}) }
      set({ ...h, stage: h.stage === '3d' ? '3d' : 'finish', paint }); if (!walking()) ui.view('paint')
      return { result: { painted: room === 'all' ? 'every room inside' : room === 'outside' ? 'the outside walls' : h.plan.rooms.find(r => r.id === room)!.name, ...(wall ? { wall } : {}), ...(c ? { colour: c.name, brand: c.brand } : {}), ...(fin ? { finish: fin } : {}), paint_total: inr(paintTotal(h.plan, paint).total) } }
    }
    if (name === 'next_stage') {
      if (!h.plan) return { result: 'Draw the floor plan first', error: true }
      // after the plan come three steps, one at a time, like pressing "Done, next" on screen: paint, tiles, fittings, furniture; then 3D
      if (h.stage === 'finish') {
        const left = STEPS3.filter(x => !(h.done ?? []).includes(x.id))
        const done = [...new Set([...(h.done ?? []), left[0]?.id ?? 'furniture'])]
        if (left.length > 1) { set({ ...h, done }); ui.view('top'); return { result: `${left[0].name} done. ${left[1].name} is open now: the choices are in the chat and the 3D view on the right. ${left[1].id === 'tiles' ? 'Suggest floor tiles first; use look_up to show options.' : left[1].id === 'fittings' ? 'Suggest taps, toilets, basins and showers; use look_up to show options.' : 'Suggest furniture room by room; use find_furniture.'}` } }
        set({ ...h, done, stage: '3d' }); ui.view('outside')
        return { result: 'Furniture done. The 3D outside view and walkthrough are open now.' }
      }
      set({ ...h, stage: 'finish' }); ui.view('top')
      return { result: 'Plan locked in. Wall paint is open now (then tiles, fittings, furniture); suggest wall colours first.' }
    }
    if (name === 'set_furniture') {
      const f = shop().items.find(x => x.id === input.furniture_id)
      if (!f) return { result: 'Unknown furniture id. Call find_furniture first.', error: true }
      const room = typeof input.room === 'string' && input.room ? h.plan?.rooms.find(r => r.id === input.room) : undefined
      if (input.room && !room) return { result: `No room "${input.room}". Rooms: ${h.plan?.rooms.map(r => `${r.id} (${r.name})`).join(', ')}`, error: true }
      const colour = typeof input.colour === 'string' && /^#[0-9a-f]{6}$/i.test(input.colour) ? input.colour : undefined
      const furniture = room ? setRoomPick(h.furniture, f.id, Number(input.qty), room.id, colour) : setPick(h.furniture, f.id, Number(input.qty))
      set({ ...h, furniture })
      // keep the 3D view on screen when they are looking at it, and show that room
      if (walking()) { /* stay inside */ } else if (h.stage === '3d' || h.stage === 'finish') { ui.view('top'); if (room) setCam({ focus: room.id, zoom: 1 }) } else ui.view('furniture')
      return { result: { [Number(input.qty) > 0 ? 'set' : 'removed']: `${f.name} x ${Number(input.qty)}`, furniture_total: inr(furnitureTotal(furniture, shop().items)) } }
    }
    if (name === 'choose_plot') {
      const l = listings().find(x => x.id === input.plot_id)
      if (!l) return { result: 'That plot is not in the list. Call find_plots again.', error: true }
      const plot: Plot = { ...h.plot, widthFt: l.widthFt, depthFt: l.depthFt, ...(l.facing ? { facing: l.facing as Plot['facing'] } : {}) }
      // a listed plot already has its size and facing: never ask the customer for them again
      const told = [...new Set([...(h.told ?? []), 'width', 'depth', ...(l.facing ? ['facing'] : [])] as Told[])]
      set({ ...h, plot, told, hasPlot: false, land: { id: l.id, place: l.place, cents: l.cents, price: landPrice(l) }, plots: [l.id], plan: null, design: {} })
      return { result: { chosen: `${l.place}, ${l.cents} cents, ${l.widthFt} x ${l.depthFt} ft, ${inr(landPrice(l))}`, fits: plansFor(plot).map(r => r.plan ? `${r.bhk} BHK fits` : `${r.bhk} BHK: ${r.reason}`) } }
    }
    if (name === 'choose_plan') {
      const bhk = input.bedrooms as Bhk
      if (![2, 3, 4].includes(bhk)) return { result: 'Choose 2, 3 or 4 bedrooms', error: true }
      const plot = { ...h.plot, bedrooms: bhk }
      const r = planFor(plot, bhk)
      if (!r.plan) return { result: r.reason, error: true }
      // the plan only: the customer chooses the products for each area with Aria, one by one
      const next = { ...h, plot, plan: r.plan, design: {} }
      set(next)
      ui.go('design'); ui.view('plan')
      return { result: { ...summary(next), rooms: r.plan.rooms.map(x => x.name), next: 'Ask the customer how it looks, and whether they want to see it from outside, walk through it, or start choosing tiles and fittings for an area.' } }
    }
    if (!h.plan) return { result: 'There is no floor plan yet. Learn the plot and the family, then call propose_plans.', error: true }
    if (name === 'design_home') {
      const kind = input.prefer as PlanKind
      if (!['budget', 'value', 'premium'].includes(kind)) return { result: 'prefer must be budget, value or premium', error: true }
      const p = makeHousePlan(kind, h.budget, h.style, h.plan)
      if (!p.fits) return { result: p.note ?? 'That does not fit the budget', error: true }
      const next = { ...h, design: p.design }
      set(next)
      return { result: summary(next) }
    }
    if (name === 'move_furniture') {
      const ask = () => { const d: { room: string; piece: string; where: string; turn: string; result?: string } = { room: String(input.room ?? ''), piece: String(input.piece ?? ''), where: String(input.where ?? ''), turn: String(input.turn ?? '') }; if (typeof window !== 'undefined') dispatchEvent(new CustomEvent('ird:movefurn', { detail: d })); return d.result }
      const r = ask()
      if (!r || r === 'not-open') { ui.view('top'); if (typeof window !== 'undefined') setTimeout(ask, 2500); return { result: `Opening the 3D top view and moving the ${input.piece} to the ${input.where}.` } }
      return { result: r, error: !/^(Moved|Turned)/.test(r) }
    }
    if (name === 'room_photo') {
      if (!h.plan) return { result: 'Draw the floor plan first', error: true }
      const q = String(input.room ?? '').toLowerCase().trim()
      const r = h.plan.rooms.find(x => x.id.toLowerCase() === q) ?? h.plan.rooms.find(x => x.name.toLowerCase() === q) ?? h.plan.rooms.find(x => x.name.toLowerCase().includes(q) || q.includes(x.name.toLowerCase()))
      if (!r) return { result: `No room called "${input.room}". Rooms: ${h.plan.rooms.map(x => `${x.name} (${x.id})`).join(', ')}`, error: true }
      ui.view('walk')
      // Walk inside needs a moment to open before it can move and shoot
      if (typeof window !== 'undefined') setTimeout(() => dispatchEvent(new CustomEvent('ird:roomphoto', { detail: { room: r.id, from: input.from } })), getCam().here !== undefined ? 50 : 2500)
      return { result: `Taking a photo of ${r.name} from the ${input.from}. It appears in the photo album on the left of the 3D view.` }
    }
    if (name === 'look_up') {
      if (!h.plan) return { result: 'Draw the floor plan first', error: true }
      const g = String(input.area) as Group, c = input.category as Category, grp = GROUPS.find(x => x.id === g)
      if (!grp) return { result: 'area must be living, kitchen or bath', error: true }
      if (!grp.cats.includes(c) && !(c === 'wallTile')) return { result: `${grp.name} have: ${grp.cats.map(catName).join(', ')}`, error: true }
      const room = input.room ? h.plan.rooms.find(r => r.id === input.room) : undefined
      if (input.room && !room) return { result: `No room "${input.room}". Rooms: ${h.plan.rooms.map(r => `${r.id} (${r.name})`).join(', ')}`, error: true }
      // what is there now: the room's own pick over the area's
      const nowId = (room ? h.design.byRoom?.[room.id]?.[c] : undefined) ?? h.design[g]?.[c]
      const now = nowId ? byId(nowId) : undefined
      const words = String(input.query ?? '').toLowerCase().split(/\s+/).filter(Boolean)
      const text = (p: NonNullable<typeof now>) => `${p.name} ${p.brand} ${p.collection} ${p.specs.join(' ')} ${p.styles.join(' ')}`.toLowerCase()
      const found = inCategory(c).map(p => ({ p, hit: words.filter(w => text(p).includes(w)).length })).filter(x => !words.length || x.hit > 0).sort((a, b) => b.hit - a.hit || a.p.price - b.p.price).slice(0, 6)
      // show it: the choices card scrolls to this row and the 3D view zooms into the room
      if (!walking()) { ui.view('top'); if (room) setCam({ focus: room.id, zoom: 1 }) }
      if (typeof window !== 'undefined') dispatchEvent(new CustomEvent('ird:fitpick', { detail: { g, c, room: room?.id } }))
      return { result: {
        showing: `${catName(c)} for ${room?.name ?? grp.name}`,
        chosen_now: now ? { id: now.id, name: now.name, brand: now.brand, price: `${inr(now.price)}${c === 'floorTile' || c === 'wallTile' ? '/sq.ft' : ''}`, details: now.specs.slice(0, 3).join(', ') } : 'nothing chosen yet',
        options: found.map(({ p }) => ({ id: p.id, name: p.name, brand: p.brand, price: `${inr(p.price)}${c === 'floorTile' || c === 'wallTile' ? '/sq.ft' : ''}`, details: p.specs.slice(0, 2).join(', ') })),
        next: 'Describe what is chosen or the options in a few words. To change it, call change_product with an id from options.',
      } }
    }
    if (name === 'tile_style') {
      if (!h.plan) return { result: 'Draw the floor plan first', error: true }
      const g = String(input.area) as Group
      if (!GROUPS.some(x => x.id === g)) return { result: 'area must be living, kitchen or bath', error: true }
      const room = input.room ? h.plan.rooms.find(r => r.id === input.room) : undefined
      if (input.room && !room) return { result: `No room "${input.room}". Rooms: ${h.plan.rooms.map(r => r.id).join(', ')}`, error: true }
      if (room && groupOf(room.type) !== g) return { result: `${room.name} is not in that area`, error: true }
      const k = room?.id ?? g, o = { ...h.design.opts }, done: string[] = []
      const GROUT: Record<string, string> = { white: '#f4f1ea', grey: '#9a9a96', black: '#2b2b2b' }
      if (input.pattern) { o[`pattern:${k}`] = String(input.pattern); done.push(`${input.pattern} floor`) }
      if (input.grout) { o[`grout:${k}`] = GROUT[String(input.grout)]; done.push(`${input.grout} grout`) }
      if (g !== 'living' && input.wall_tiles) { o[`height:${k}`] = String(input.wall_tiles); done.push(input.wall_tiles === 'dado' ? 'wall tiles up to 2.1 m' : 'wall tiles to the ceiling') }
      if (g !== 'living' && input.tap) { o[`tap:${k}`] = String(input.tap); done.push(`${input.tap} taps`) }
      if (input.wall) {
        if (!room) return { result: 'A wall tile for one wall needs the room id', error: true }
        const p = byId(String(input.wall_tile_id))
        if (!p || p.category !== 'wallTile') return { result: 'wall_tile_id must be a wall tile product id', error: true }
        o[`wall:${room.id}:${input.wall}`] = p.id; done.push(`${p.name} on the ${input.wall} wall`)
      }
      const skipped = g === 'living' && (input.wall_tiles || input.tap) ? ' (wall-tile height and tap finish are only for kitchen and bathrooms)' : ''
      if (!done.length) return { result: `Nothing to change${skipped}`, error: true }
      set({ ...h, design: { ...h.design, opts: o } }); if (!walking()) ui.view('top')
      return { result: { changed: done, ...(skipped ? { note: skipped.trim() } : {}), for: room?.name ?? g, tiles_total: inr(houseTotals(h.plan, { ...h.design, opts: o }, h.budget).total) } }
    }
    if (name === 'change_product') {
      const g = GROUPS.find(x => x.id === input.area)
      const c = input.category as Category
      if (!g) return { result: 'area must be living, kitchen or bath', error: true }
      if (!g.cats.includes(c)) return { result: `${g.name} take only: ${g.cats.map(catName).join(', ')}`, error: true }
      const p = typeof input.product_id === 'string' ? byId(input.product_id) : undefined
      if (!p || p.category !== c) return { result: `No ${catName(c).toLowerCase()} with that id in the catalogue`, error: true }
      const room = typeof input.room === 'string' && input.room ? h.plan?.rooms.find(r => r.id === input.room) : undefined
      if (input.room && !room) return { result: `No room "${input.room}". Rooms: ${h.plan?.rooms.map(r => r.id).join(', ')}`, error: true }
      if (room && groupOf(room.type) !== g.id) return { result: `${room.name} is not in ${g.name}`, error: true }
      const next = room ? { ...h, design: { ...h.design, byRoom: { ...h.design.byRoom, [room.id]: { ...h.design.byRoom?.[room.id], [c]: p.id } } } }
        : { ...h, design: { ...h.design, [g.id]: { ...h.design[g.id as Group], [c]: p.id } } }
      set(next)
      // show it: the tiles or fittings card opens on this area/room and highlights the row
      if (typeof window !== 'undefined') dispatchEvent(new CustomEvent('ird:fitpick', { detail: { g: g.id, c, room: room?.id } }))
      return { result: summary(next) }
    }
    if (name === 'journey') {
      if (h.stage !== '3d') return { result: 'These steps come after the plan, paint, tiles and furniture are done.', error: true }
      return ui.journey ? ui.journey(String(input.action), String(input.value ?? '')) : { result: 'Not available here', error: true }
    }
    if (name === 'camera') {
      if (h.stage !== '3d' && h.stage !== 'finish') return { result: 'The 3D view opens after the plan is confirmed (next_stage).', error: true }
      const cur = getCam(), q = String(input.room ?? '').toLowerCase().trim(), rooms = h.plan?.rooms ?? []
      // a room id or its name ("kitchen", "Ola's room", "master bedroom") both work
      const hit = !q || q === 'same' ? undefined : rooms.find(x => x.id.toLowerCase() === q) ?? rooms.find(x => x.name.toLowerCase() === q) ?? rooms.find(x => x.name.toLowerCase().includes(q) || q.includes(x.name.toLowerCase()))
      const r = q === 'same' ? 'same' : hit?.id ?? (q ? input.room : '')
      if (typeof r === 'string' && r && r !== 'same' && !h.plan?.rooms.some(x => x.id === r)) return { result: `No room "${r}". Rooms: ${rooms.map(x => `${x.name} (${x.id})`).join(', ')}`, error: true }
      const focus: string | null = r === 'same' ? cur.focus : (typeof r === 'string' && r ? r : null)
      const zoom = input.zoom === 'in' ? cur.zoom * 1.6 : input.zoom === 'out' ? cur.zoom / 1.6 : input.zoom === 'reset' ? 1 : focus !== cur.focus ? 1 : cur.zoom
      setCam({ focus, zoom: Math.min(6, Math.max(0.3, zoom)), max: input.fullscreen === 'on' ? true : input.fullscreen === 'off' && focus === cur.focus ? false : cur.max })
      ui.view('top')
      return { result: `Camera on ${focus ? h.plan?.rooms.find(x => x.id === focus)?.name : 'the whole house'}${input.fullscreen === 'on' ? ', full screen' : ''}` }
    }
    if (name === 'show') {
      const v = VIEWS[input.view as string]
      if (!v) return { result: 'view must be outside, walkthrough, inside or plan', error: true }
      if ((v === 'outside' || v === 'walk' || v === '3d' || v === 'top') && h.stage !== '3d') return { result: 'The 3D view opens after paint, tiles, fittings and furniture. Finish those, then call next_stage.', error: true }
      if ((v === 'paint' || v === 'furniture') && !h.stage) return { result: 'Paint, tiles and furniture open after the plan. When the customer is happy with the plan, call next_stage. To show tiles or fittings, use look_up.', error: true }
      ui.go('design'); ui.view(v)
      return { result: `Showing the ${input.view}` }
    }
    if (name === 'request_contact') {
      ui.go('quote'); ui.contact(String(input.summary ?? '').slice(0, 500), input.wants_showroom_visit === true)
      return { result: 'The quote and WhatsApp form are open; the customer fills in their number.' }
    }
    return { result: `Unknown tool ${name}`, error: true }
  }
}

// What is on screen, sent with every message so Aria never works from stale turns.
const roomList = (p: HousePlan) => p.rooms.filter(r => r.type !== 'passage').map(r => `${r.id}: ${r.name}${p.floors === 2 ? (r.floor ? ' (first floor)' : ' (ground)') : ''}, ${Math.round(r.w / 0.3048)}x${Math.round(r.d / 0.3048)}`)

// Plans the app designs itself from the family, used when Aria's own layouts fail the checks (so there are always options).
type C = [number, [RoomType, number, string?][]]
const spec = (floors: C[][]): LayoutSpec => ({ floors: floors.map(cols => ({ columns: cols.map(([width, rooms]) => ({ width, rooms: rooms.map(([type, depth, name]) => ({ type, depth, name: name ?? null })) })) })) })
export function autoOptions(h: HouseState): PlanOption[] {
  const f = h.family
  const people = f?.members.filter(m => m.room !== 'none') ?? []
  const need = Math.max(2, people.filter(m => m.room === 'own').length + (people.some(m => m.room === 'shared') ? 1 : 0)) || h.plot.bedrooms
  const downWho = people.filter(m => m.floor === 'ground').map(m => m.who)
  const roomName = (who?: string) => !who ? undefined : /^(me|us|we|myself|me and|my wife and|husband and|couple)/i.test(who) ? 'Master bedroom' : /kids|children|son|daughter/i.test(who) && /two|kids|children/i.test(who) ? "Kids' room" : `${who.replace(/^(my|our)\s+/i, '').replace(/^./, c => c.toUpperCase())}'s room`.slice(0, 30)
  const order = [...people.filter(m => m.floor === 'ground'), ...people.filter(m => m.floor !== 'ground')]
  const nameOf = (i: number, down: boolean) => roomName((down ? people.filter(m => m.floor === 'ground') : people.filter(m => m.floor !== 'ground'))[i]?.who)
  const nameAll = (i: number) => roomName(order[i]?.who)
  const cands: { name: string; why: string; s: LayoutSpec }[] = []
  const twoOk = f?.floors !== 1, oneOk = f?.floors !== 2
  if (twoOk) {
    for (const parking of [false, true]) {
      const gBed = parking ? (downWho.length ? 1 : 0) : Math.min(2, downWho.length), up = Math.max(1, need - gBed)
      // ground floor; `before` = depth share in front of the staircase, repeated upstairs so the stairs line up
      const ground: C[] = parking
        ? [[0.58, gBed ? [['sitout', 0.14], ['living', 0.34], ['dining', 0.26], ['bedroom', 0.26, nameOf(0, true)]] : [['sitout', 0.14], ['living', 0.34], ['dining', 0.38], ['pooja', 0.14]]], [0.42, gBed ? [['parking', 0.26], ['stairs', 0.26], ['kitchen', 0.3], ['bath', 0.18]] : [['parking', 0.26], ['stairs', 0.26], ['bath', 0.14], ['kitchen', 0.34]]]]
        : gBed === 2 ? [[0.58, [['sitout', 0.14], ['living', 0.34], ['dining', 0.30], ['bedroom', 0.22, nameOf(1, true)]]], [0.42, [['bedroom', 0.26, nameOf(0, true)], ['bath', 0.12], ['stairs', 0.22], ['kitchen', 0.40]]]]
        : [[0.58, [['sitout', 0.14], ['living', 0.38], ['dining', 0.32], ['pooja', 0.16]]], [0.42, gBed ? [['bedroom', 0.34, nameOf(0, true)], ['bath', 0.14], ['stairs', 0.24], ['kitchen', 0.28]] : [['study', 0.28], ['bath', 0.16], ['stairs', 0.24], ['kitchen', 0.32]]]]
      const before = parking ? 0.26 : gBed === 2 ? 0.38 : gBed ? 0.48 : 0.44, st = parking ? 0.26 : gBed === 2 ? 0.22 : 0.24
      const upLeft: [RoomType, number, string?][] = up >= 3 ? [['bedroom', 0.34, nameOf(0, false)], ['bath', 0.16], ['bedroom', 0.25, nameOf(1, false)], ['bedroom', 0.25, nameOf(2, false)]]
        : up === 2 ? [['bedroom', 0.44, nameOf(0, false)], ['bath', 0.14], ['bedroom', 0.42, nameOf(1, false)]] : [['bedroom', 0.55, nameOf(0, false)], ['bath', 0.15], ['upper', 0.3]]
      // a fourth bedroom upstairs takes the family lounge beside the stairs
      const last: [RoomType, number, string?] = up >= 4 ? ['bedroom', 1 - before - st, nameOf(3, false)] : ['upper', 1 - before - st]
      const first: C[] = [[0.52, upLeft], [0.08, [['passage', 1]]], [0.4, parking ? [['balcony', before], ['stairs', st], ['bath', 0.18], ['upper', 1 - before - st - 0.18]] : [['balcony', before - 0.16], ['bath', 0.16], ['stairs', st], last]]]
      cands.push({ name: `${Math.min(need, gBed + Math.min(up, parking ? 3 : 4))} BHK duplex${parking ? ' with car parking' : gBed === 2 ? ', two rooms downstairs' : ' with pooja room'}`, why: `${gBed ? `${downWho.join(' and ')}'s room downstairs by a bathroom, ` : ''}${up} bedroom${up > 1 ? 's' : ''} upstairs${parking ? ', car parking at the front' : gBed === 2 ? '' : ', pooja room off the living'}`, s: spec([ground, first]) })
    }
  }
  if (oneOk) {
    const b = Math.min(4, Math.max(2, need))
    const one: C[] = b === 2 ? [[0.45, [['bedroom', 0.38, nameAll(0)], ['bath', 0.14], ['bedroom', 0.33, nameAll(1)], ['work', 0.15]]], [0.55, [['sitout', 0.15], ['living', 0.45], ['dining', 0.2], ['kitchen', 0.2]]]]
      : [[0.32, [['bedroom', 0.4, nameAll(0)], ['bath', 0.15], ['bedroom', 0.45, nameAll(1)]]], [0.36, [['sitout', 0.16], ['living', 0.36], ['dining', 0.38], ['pooja', 0.1]]], [0.32, b === 4 ? [['bedroom', 0.3, nameAll(2)], ['bedroom', 0.28, nameAll(3)], ['bath', 0.12], ['kitchen', 0.3]] : [['bedroom', 0.38, nameAll(2)], ['bath', 0.14], ['kitchen', 0.3], ['work', 0.18]]]]
    cands.push({ name: `${b} BHK on one floor`, why: 'Everyone on one level: no stairs for elders, easy to keep an eye on the kids', s: spec([one]) })
  }
  // the same plan mirrored is a real second choice (kitchen and stairs on the other side), so there are always options to compare
  for (const c of [...cands]) cands.push({ name: `${c.name}, mirrored`, why: `${c.why}; mirrored, with the kitchen and stairs on the other side`, s: { ...c.s, floors: c.s.floors.map(f => ({ ...f, columns: [...f.columns].reverse() })) } })
  const out: PlanOption[] = []
  for (const c of cands) {
    const l = specToLayout(c.s); const r = l.layout && layoutPlan(h.plot, l.layout, c.name)
    if (r?.plan && !familyMisfit(r.plan, f)) out.push({ name: c.name, why: c.why, plan: r.plan })
  }
  return out
}

// Does a plan suit the family? Enough bedrooms, someone who must be downstairs has a ground-floor bedroom, and the floors they asked for.
function familyMisfit(p: HousePlan, f?: Family): string | null {
  if (!f?.members.length) return null
  const beds = p.rooms.filter(r => r.type === 'bedroom')
  const own = f.members.filter(m => m.room === 'own').length, shared = f.members.some(m => m.room === 'shared') ? 1 : 0
  if (beds.length < own + shared) return `the family needs ${own + shared} bedrooms (${f.members.filter(m => m.room !== 'none').map(m => m.who).join(', ')}) but it has ${beds.length}`
  const down = f.members.filter(m => m.floor === 'ground' && m.room !== 'none')
  if (down.length && beds.filter(b => b.floor === 0).length < down.length) return `${down.map(m => m.who).join(' and ')} must have a bedroom on the ground floor; put a bedroom (with a bathroom next to it) downstairs`
  if (f.floors && p.floors !== f.floors) return `they asked for ${f.floors} floor${f.floors > 1 ? 's' : ''}`
  return null
}

export function houseState(h: HouseState, step: string, view: HouseView, templates: PlanTemplate[] = SAMPLE_PLAN_TEMPLATES): string {
  const lines = [
    `step: ${step}${h.plan ? `, view: ${view}` : ''}`,
    ...toldLines(h),
  ]
  const s = summary(h)
  if (s) lines.push(`plan: ${s.plan}, ${s.built_up_sqft} sq.ft; total ${s.total}${'remaining' in s ? `, ${s.remaining} left` : `, ${s.over_budget_by} over budget`}`,
    ...s.products.map(g => `${g.area}: ${g.items.join('; ')}`))
  else lines.push('plan: none yet')
  if (h.family?.members.length) lines.push(`family: ${h.family.members.map(m => `${m.who} (${m.room} room, ${m.floor} floor${m.needs ? `, ${m.needs}` : ''})`).join('; ')}${h.family.floors ? `; ${h.family.floors} floor(s)` : ''}${h.family.extra_rooms.length ? `; also wants: ${h.family.extra_rooms.join(', ')}` : ''}`)
  else if (!h.plan) lines.push('family: not asked yet. Ask who will live there before proposing plans.')
  if (h.family?.members.length && !h.plan && !h.options?.length) lines.push('next: the family is known. If the customer asks for plans, call propose_plans now; do not ask about the family or plot again.')
  if (h.plan) lines.push(`plan chosen: ${h.plan.name}. It is locked: do not offer or draw other plans unless the customer asks to change it.`)
  if (h.options?.length && !h.plan) lines.push(`options shown: ${h.options.map((o, i) => `${i + 1}. ${o.name} (${o.plan.builtUpSqft} sq.ft)`).join('; ')}${h.plan ? '' : ' (none chosen yet)'}`)
  if (!h.plan) lines.push(`showroom plan templates: ${templates.map(t => `${t.id}: ${t.name}${t.about ? ` (${t.about})` : ''}`).join('; ')}`)
  if (h.plan) lines.push(`rooms (id: name, width x depth ft): ${roomList(h.plan).join('; ')}`)
  const here = h.plan && getCam().here ? h.plan.rooms.find(r => r.id === getCam().here) : undefined
  if (here) lines.push(`walking inside: the customer is standing in ${here.name} (room id ${here.id}, ${here.type}). "This", "here" or "this room" means this room: "change this sink" is this room's basin. Change it right here with look_up, change_product, set_paint, tile_style or set_furniture with room ${here.id}; the walk view updates as they look`)
  if (h.plan) lines.push(`stage: ${h.stage === '3d' ? '3D view open (paint, tiles, fittings and furniture done)' : h.stage === 'finish' ? `step open now: ${STEPS3.find(x => !(h.done ?? []).includes(x.id))?.name ?? 'Furniture'} (steps: ${STEPS3.map(x => `${x.name}${(h.done ?? []).includes(x.id) ? ' done' : ''}`).join(', ')}; next_stage moves to the next step, only when the customer says so)` : 'floor plan (when they are happy with it: paint, then tiles, fittings, furniture)'}`)
  if (h.plan && (h.design.opts || h.design.byRoom)) {
    const o = Object.entries(h.design.opts ?? {}).map(([k, v]) => `${k.replace(/^wall:(.+):(\w+)$/, '$2 wall tile of $1')}=${v}`)
    const own = Object.entries(h.design.byRoom ?? {}).flatMap(([r, d]) => Object.entries(d ?? {}).map(([c, id]) => `${r} ${c}=${id}`))
    if (o.length || own.length) lines.push(`tile choices: ${[...o, ...own].join(', ')}`)
  }
  if (h.plan) lines.push(`paint: ${h.paint && Object.keys(h.paint).length ? Object.entries(h.paint).map(([k, v]) => `${k === 'all' ? 'inside all rooms' : k.replace('accent:', 'back wall of ').replace(/^wall:(.+):(\w+)$/, '$2 wall of $1')}=${v}`).join(', ') : 'not chosen'} (colours: ${paints().map(p => `${p.id} ${p.name} ₹${p.rate}/sq.ft`).join(', ')}; or any shade as a hex, ₹22/sq.ft; finish matte, satin +10%, gloss +20%; each wall of a room can have its own colour)${h.paint && Object.keys(h.paint).length ? `; paint cost ${inr(paintTotal(h.plan, h.paint).total)}` : ''}`)
  if (h.furniture?.length) lines.push(`furniture chosen: ${h.furniture.map(f => `${f.id} x${f.qty}`).join(', ')}`)
  return `<home_state>\n${lines.join('\n')}\n</home_state>`
}

const words = (n: number) => inr(n)

// Only what the customer said; anything else is marked as still to ask (an older state without `told` counts as all told)
function toldLines(h: HouseState) {
  const t = new Set(h.told ?? ['width', 'depth', 'floors', 'bedrooms', 'facing', 'budget', 'style']), p = h.plot, ask = 'not told yet, ask'
  const fam = h.family?.members.length ? h.family : null
  const famBeds = fam ? fam.members.filter(m => m.room === 'own').length + (fam.members.some(m => m.room === 'shared') ? 1 : 0) : 0
  return [
    `has a plot: ${h.hasPlot === true ? 'yes, their own' : h.land ? `no, picked a listed plot: ${h.land.place}, ${h.land.cents} cents, ${inr(h.land.price)}` : h.hasPlot === false ? 'no, needs land' : 'not asked yet, ask this first'}`,
    `plot size: ${t.has('width') && t.has('depth') ? `${p.widthFt}×${p.depthFt} ft` : ask}`,
    `facing: ${t.has('facing') ? p.facing : ask}`,
    // once the family is known it decides bedrooms and floors: never ask for them again
    `bedrooms: ${fam ? `${famBeds} needed by the family (known, do not ask)` : t.has('bedrooms') ? p.bedrooms : ask}`,
    `floors: ${fam?.floors ? `${fam.floors} (family asked)` : fam ? 'your choice as the architect (do not ask)' : t.has('floors') ? (p.floors === 2 ? 'two floors' : 'single floor') : ask}`,
    `budget for products: ${t.has('budget') ? inr(h.budget) : h.plan ? ask : 'not yet, ask only after the floor plan is drawn'}`,
    `style: ${t.has('style') ? h.style : h.plan ? ask : 'not yet, ask only after the floor plan is drawn'}`,
  ]
}
// English keywords only: enough for the demo to work with no AI key.
export function houseOffline(text: string, h: HouseState, execute: ReturnType<typeof createHouseExecutor>): string {
  const t = text.toLowerCase()
  const input: Record<string, unknown> = { width_ft: null, depth_ft: null, floors: null, bedrooms: null, facing: null, budget: null, style: null }
  const dims = t.match(/(\d{2,3}(?:\.\d+)?)\s*(?:ft|feet|')?\s*(?:x|by|\*|×)\s*(\d{2,3}(?:\.\d+)?)/)
  if (dims) { input.width_ft = Number(dims[1]); input.depth_ft = Number(dims[2]) }
  const cents = t.match(/(\d+(?:\.\d+)?)\s*cents?\b/)
  if (!dims && cents) { const w = Math.sqrt((Number(cents[1]) * 435.6) / 1.5); input.width_ft = Math.round(w); input.depth_ft = Math.round(w * 1.5) }
  if (/two floors?|2 floors?|g\s*\+\s*1|double stor|duplex|first floor/.test(t)) input.floors = 2
  else if (/single floor|one floor|single stor/.test(t)) input.floors = 1
  const beds = t.match(/([234])\s*(?:bhk|bed)/) ?? t.match(/(two|three|four)\s*(?:bhk|bed)/)
  if (beds) input.bedrooms = ({ two: 2, three: 3, four: 4 } as Record<string, number>)[beds[1]] ?? Number(beds[1])
  const lakh = t.match(/(\d+(?:\.\d+)?)\s*(?:lakh|lakhs|lac|l)\b/)
  if (lakh) input.budget = Math.round(Number(lakh[1]) * 100000)
  if (/warm|natural|wood/.test(t)) input.style = 'warm'
  else if (/luxe|luxur|marble|classic/.test(t)) input.style = 'luxe'
  else if (/modern|minimal/.test(t)) input.style = 'modern'

  const said: string[] = []
  if (Object.values(input).some(v => v !== null)) {
    const r = execute('set_plot', input)
    if (r.error) return String(r.result)
  }
  if (input.width_ft !== null || input.bedrooms !== null || input.floors !== null) {
    const r = execute('choose_plan', { bedrooms: (input.bedrooms as number) ?? h.plot.bedrooms })
    if (r.error) return `${r.result}. Try two floors or fewer bedrooms.`
    const s = r.result as { plan: string; built_up_sqft: number }
    said.push(`Here's your ${s.plan} floor plan, ${s.built_up_sqft} sq.ft.`)
    said.push('Would you like to see it from outside, walk through it, or start choosing tiles for an area?')
    return said.join(' ')
  }
  if (/cheap|less|lower|save/.test(t)) return reply(execute('design_home', { prefer: 'budget' }), 'I picked the lowest-cost products for every room')
  if (/premium|luxur|best|rich/.test(t)) return reply(execute('design_home', { prefer: 'premium' }), 'I upgraded every room to the best look within your budget')
  if (/outside|exterior|front|elevation/.test(t)) return reply(execute('show', { view: 'outside' }), "Here's your home from the street")
  if (/walk|tour|inside|through/.test(t)) return reply(execute('show', { view: 'walkthrough' }), "Let's walk through your home, room by room")
  if (/plan|drawing|layout/.test(t)) return reply(execute('show', { view: 'plan' }), "Here's the floor plan")
  if (/quote|whatsapp|price|visit|call/.test(t)) return reply(execute('request_contact', { summary: text, wants_showroom_visit: /visit/.test(t) }), "Here's your whole-home quote. Add your number and I'll send it to your WhatsApp")
  if (input.budget !== null || input.style !== null) return `Noted: ${input.budget !== null ? `budget ${words(input.budget as number)}` : ''}${input.style ? ` ${input.style} style` : ''}. Tell me your plot size and bedrooms and I'll draw the plan.`
  return 'Tell me your plot size (for example 40 by 60 feet, or 5 cents), how many bedrooms, single or two floors, and your budget.'
}

function reply(r: Out, ok: string) {
  if (r.error) return String(r.result)
  const s = r.result as { total?: string }
  return s && typeof s === 'object' && s.total ? `${ok}: ${s.total} in all.` : `${ok}.`
}

// ---- Helping when a plan edit is not possible ----
const nm = (p: HousePlan, id?: string) => p.rooms.find(r => r.id === id)?.name ?? id ?? ''
function describeEdit(p: HousePlan, e: PlanEdit): string {
  switch (e.op) {
    case 'resize': return `${e.bigger === false ? 'make' : 'make'} the ${nm(p, e.room)} ${e.width_ft || e.depth_ft ? `${e.width_ft ? `${e.width_ft} ft wide` : ''}${e.depth_ft ? ` ${e.depth_ft} ft long` : ''}` : e.bigger ? 'bigger' : 'smaller'}`
    case 'add': return `add a ${e.type} next to the ${nm(p, e.near)}`
    case 'remove': return `remove the ${nm(p, e.room)}`
    case 'swap': return `swap the ${nm(p, e.room)} and the ${nm(p, e.with)}`
    case 'change': return `turn the ${nm(p, e.room)} into a ${e.type ?? e.name}`
    default: return 'change the house size'
  }
}
// The design rule behind an error, in words a homeowner understands
function ruleOf(err: string): string {
  if (/No way into|only be reached through/i.test(err)) return 'Every room needs its own door from the living, dining, a passage or the room it belongs to. Otherwise you would have to walk through someone else\'s room.'
  if (/too small|would be only|quite small/i.test(err)) return 'Rooms must stay big enough to use: about 6 ft on the short side, and bathrooms and pooja at least 4 ft deep.'
  if (/widths are tied/i.test(err)) return 'On a two-floor house the upstairs walls stand on the walls below, so a room cannot get wider on its own. It can get longer (front to back) instead.'
  if (/stairs must be/i.test(err)) return 'The staircase has to sit in the same spot on both floors so it connects them.'
  if (/staircase/i.test(err)) return 'The staircase size and place are fixed so it stays safe and connects both floors.'
  if (/must not share a wall|shares a wall|pooja/i.test(err)) return 'A pooja room should not share a wall with a bathroom (Vastu and hygiene).'
  if (/No free space|No space left/i.test(err)) return 'The plot has building setbacks; the house cannot grow past them, so space has to come from another room.'
  if (/two kitchens|two living/i.test(err)) return 'Usually a home has one; a second one takes space from other rooms.'
  if (/bathroom/i.test(err)) return 'Three or more bedrooms with one bathroom means a queue every morning.'
  if (/front|road side/i.test(err)) return 'The entrance, sit-out and parking work best at the road side.'
  if (/usually on the/i.test(err)) return 'This is where that room normally goes in a Kerala home.'
  return 'It breaks one of the basic layout rules we follow for every plan.'
}
// Try nearby versions of the change on this exact plan; keep the ones that pass every rule
function editAlternatives(p: HousePlan, e: PlanEdit, W: number, D: number): string[] {
  const out: string[] = [], seen = new Set<string>()
  const tryE = (x: PlanEdit, label: string) => { if (out.length >= 3 || seen.has(label)) return; seen.add(label); const r = editPlan(p, x, W, D); if (r.plan) out.push(r.did ? `${label} (${r.did})` : label) }
  const room = 'room' in e ? p.rooms.find(r => r.id === e.room) : undefined
  const FT2 = 0.3048
  if (e.op === 'resize' && room) {
    if (e.width_ft) { const extra = e.width_ft * FT2 - room.w; tryE({ op: 'resize', room: room.id, depth_ft: Math.round((room.d + Math.max(0.6, extra)) / FT2) }, `make the ${room.name} longer front-to-back instead`) }
    for (const k of [1.12, 1.06]) if (e.bigger || (e.depth_ft && e.depth_ft * FT2 > room.d)) tryE({ op: 'resize', room: room.id, depth_ft: Math.round(room.d * k / FT2) }, `make the ${room.name} a little bigger (${Math.round(room.d * k / FT2)} ft long)`)
    // free space from a neighbour first
    for (const o of p.rooms.filter(r => r.floor === room.floor && ['pooja', 'study', 'balcony', 'upper', 'work'].includes(r.type))) {
      if (out.length >= 3) break
      const r = editPlan(p, { op: 'remove', room: o.id }, W, D), n = r.plan?.rooms.find(x => x.id === room.id)
      if (n && n.w * n.d > room.w * room.d * 1.05) out.push(`remove the ${o.name}; the ${room.name} then becomes ${Math.round(n.w / FT2)} × ${Math.round(n.d / FT2)} ft`)
    }
  }
  if (e.op === 'add') for (const n of p.rooms.filter(r => ['living', 'dining', 'passage', 'upper', 'bedroom', 'kitchen'].includes(r.type) && r.id !== e.near)) tryE({ ...e, near: n.id }, `put the ${e.type} next to the ${n.name} instead`)
  if (e.op === 'add') for (const o of p.rooms.filter(r => ['study', 'balcony', 'upper', 'pooja', 'work'].includes(r.type) && r.type !== e.type)) tryE({ op: 'change', room: o.id, type: e.type }, `turn the ${o.name} into the ${e.type}`)
  if (e.op === 'change' && room) for (const o of p.rooms.filter(r => r.id !== room.id && ['study', 'balcony', 'upper', 'pooja', 'work'].includes(r.type))) tryE({ ...e, room: o.id }, `turn the ${o.name} into the ${e.type ?? e.name} instead`)
  if (e.op === 'swap' && room) for (const o of p.rooms.filter(r => r.floor === room.floor && r.id !== room.id && r.id !== e.with && !['stairs', 'passage'].includes(r.type))) tryE({ ...e, with: o.id }, `swap the ${room.name} with the ${o.name} instead`)
  return out
}
