import { Component, Suspense, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
// A model that fails to load shows nothing instead of breaking the scene
export class Skip extends Component<{ children: ReactNode }, { bad: boolean }> { state = { bad: false }; static getDerivedStateFromError() { return { bad: true } }; render() { return this.state.bad ? null : this.props.children } }
import { FittedModel } from '../furniture/Model3D'
import type { Furniture, FurnitureCategory, Pick, Room } from '../furniture/furniture'
import type { HouseRoom } from './house'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useRef } from 'react'
import { setCam, useCam } from './view3d'
import * as THREE from 'three'
import { useEffect } from 'react'
import { ChevronDown } from 'lucide-react'
import { PickContext } from './HouseView3D'
import { ContactShadows, Environment, OrbitControls, OrthographicCamera, SoftShadows, Text } from '@react-three/drei'
import { EffectComposer, N8AO, SMAA, ToneMapping } from '@react-three/postprocessing'
import { ToneMappingMode } from 'postprocessing'
import { tileFloor, woodFloor } from './floorTex'
import { openings } from './house'
import type { HouseDesign, HousePlan } from './house'
import { WalkRoom } from './HouseWalk3D'
import { EDGES, paintFor, wallPaint } from './paint'

// Which plan rooms each furniture room goes in
const GOES: Record<Room, HouseRoom['type'][]> = { living: ['living', 'upper'], bedroom: ['bedroom'], dining: ['dining'], kitchen: ['kitchen', 'work'], bathroom: ['bath'], study: ['study', 'upper', 'living'], pooja: ['pooja'], outdoor: ['sitout', 'balcony', 'terrace'], any: ['living', 'upper'] }
export type Placed = { key: string; room: HouseRoom; x: number; z: number; size: number; item: Furniture; color?: string; rot?: number }
// Where each kind of piece stands in its room, like a real home: [x, z] as a share of the room (0 = left / back wall), its size in metres, and its turn
const SPOT: Record<string, [number, number, number, number]> = {
  bed: [0.5, 0.3, 1.9, 0], nightstand: [0.13, 0.12, 0.5, 0], wardrobe: [0.9, 0.62, 1.5, -Math.PI / 2],
  sofa: [0.5, 0.15, 2.0, Math.PI], armchair: [0.15, 0.5, 0.85, Math.PI / 2], coffee: [0.5, 0.55, 0.9, 0], sidetable: [0.88, 0.15, 0.5, 0],
  tv: [0.5, 0.92, 1.6, 0], shelf: [0.9, 0.5, 1.0, -Math.PI / 2], plant: [0.1, 0.1, 0.6, 0], light: [0.88, 0.85, 0.5, 0], decor: [0.1, 0.9, 0.5, 0],
  diningtable: [0.5, 0.5, 1.6, 0], diningchair: [0.5, 0.2, 0.5, 0], crockery: [0.9, 0.5, 1.0, -Math.PI / 2],
  desk: [0.5, 0.12, 1.2, 0], deskchair: [0.5, 0.3, 0.6, Math.PI], lamp: [0.8, 0.1, 0.3, 0], diya: [0.5, 0.15, 0.4, 0], brass: [0.3, 0.15, 0.4, 0],
  stool: [0.5, 0.6, 0.45, 0], rack: [0.1, 0.5, 0.8, Math.PI / 2], appliance: [0.85, 0.15, 0.7, 0], cookware: [0.3, 0.12, 0.4, 0], garden: [0.5, 0.5, 1.4, 0],
  sinkunit: [0.38, 0.1, 1.8, Math.PI], hobunit: [0.75, 0.1, 1.2, Math.PI], fridge: [0.08, 0.1, 0.8, Math.PI],
}
// Spread every picked piece over the matching rooms (round robin), laid out on a small grid inside each room.
export function placeFurniture(plan: HousePlan, picks: Pick[], items: Furniture[], cats: FurnitureCategory[]): Placed[] {
  const inRoom = new Map<string, { item: Furniture; color?: string }[]>(), turn: Record<string, number> = {}
  for (const p of picks) {
    const item = items.find(i => i.id === p.id); if (!item) continue
    const kind = cats.find(c => c.id === item.category)?.room ?? 'any'
    const own = p.room ? plan.rooms.find(r => r.id === p.room) : undefined
    // a room that got its own piece of this kind (e.g. father's own bed) is skipped when spreading the general picks
    const taken = new Set(picks.filter(q => q.room && cats.find(c => c.id === items.find(i => i.id === q.id)?.category)?.room === kind).map(q => q.room))
    const fit = plan.rooms.filter(r => GOES[kind].includes(r.type)), free = fit.filter(r => !taken.has(r.id))
    const rooms = own ? [own] : free.length ? free : fit; if (!rooms.length) continue
    for (let n = 0; n < p.qty; n++) { const r = own ?? rooms[(turn[kind] = (turn[kind] ?? -1) + 1) % rooms.length]; inRoom.set(r.id, [...(inRoom.get(r.id) ?? []), { item, color: p.color }]) }
  }
  const out: Placed[] = []
  // pieces chosen for one room stand in their own places; the rest are spread on a grid as before
  for (const p of picks) {
    const item = items.find(i => i.id === p.id), r = p.room ? plan.rooms.find(x => x.id === p.room) : undefined, at = item && SPOT[item.category]
    if (!item || !r || !at) continue
    const list = inRoom.get(r.id); if (list) { const i = list.findIndex(x => x.item === item); if (i >= 0) list.splice(i, 1) }
    const size = Math.min(at[2], r.w * 0.8, r.d * 0.8), inset = 0.13 + size / 2
    const x = Math.min(r.w - inset, Math.max(inset, r.w * at[0])), z = Math.min(r.d - inset, Math.max(inset, r.d * at[1]))
    out.push({ key: `${r.id}-own-${item.id}`, room: r, item, color: p.color, size, rot: at[3], x: r.x + x, z: r.y + z })
  }
  for (const [id, list] of inRoom) {
    if (!list.length) continue
    const r = plan.rooms.find(x => x.id === id)!, cols = Math.ceil(Math.sqrt(list.length)), rows = Math.ceil(list.length / cols)
    const cw = r.w / cols, cd = r.d / rows, size = Math.min(1.8, cw * 0.7, cd * 0.7)
    list.forEach(({ item, color }, i) => out.push({ key: `${id}-${i}-${item.id}-${color ?? ''}`, room: r, item, color, size, x: r.x + cw * (i % cols + 0.5), z: r.y + cd * (Math.floor(i / cols) + 0.5) }))
  }
  return out
}

// Rooms the customer has not furnished yet get a real starter set (real scans, so the home never shows blocks);
// these pieces can be moved and turned like the chosen ones, and the customer's own picks replace them
const STARTER: Partial<Record<HouseRoom['type'], string[]>> = {
  living: ['sofa', 'coffee', 'tv', 'armchair', 'plant'], bedroom: ['bed', 'nightstand', 'wardrobe'], dining: ['diningtable', 'diningchair', 'crockery'],
  kitchen: ['sinkunit', 'hobunit', 'fridge', 'stool'], study: ['desk', 'deskchair', 'lamp'], sitout: ['garden'], pooja: ['diya'], upper: ['sofa', 'coffee'],
}
export function withStarters(plan: HousePlan, picks: Pick[], items: Furniture[]): Pick[] {
  const own = new Set(picks.filter(p => p.room).map(p => p.room))
  const pickOf = (cat: string) => (items.filter(i => i.category === cat && i.model && !i.model.includes('/kenney')).sort((a, b) => Number(!!b.starter) - Number(!!a.starter) || a.price - b.price)[0])?.id
  // kinds the customer bought for the whole house (no room) are spread over the rooms as before, so no starter of that kind
  const spread = new Set(picks.filter(p => !p.room).map(p => items.find(i => i.id === p.id)).filter(i => i?.model).map(i => i!.category))
  const extra = plan.rooms.filter(r => !own.has(r.id)).flatMap(r => (STARTER[r.type] ?? []).filter(c => !spread.has(c)).map(pickOf).filter(Boolean).map(id => ({ id: id!, qty: 1, room: r.id })))
  return [...picks, ...extra]
}

// Furniture the customer dragged to a new spot, kept per project: key -> [x, z] in plan metres
type Moves = Record<string, [number, number, number?]> // x, z, and its turn
const movesKey = () => `ird:moves:${(location.hash.match(/#\/p\/([\w-]+)/) ?? [])[1] ?? 'local'}`
export const loadMoves = (): Moves => { try { return JSON.parse(localStorage.getItem(movesKey()) ?? '{}') } catch { return {} } }
const saveMoves = (m: Moves) => { localStorage.setItem(movesKey(), JSON.stringify(m)); dispatchEvent(new Event('ird:moves')) }
export function useMoves(): Moves {
  const [m, setM] = useState(loadMoves)
  useEffect(() => { const on = () => setM(loadMoves()); addEventListener('ird:moves', on); addEventListener('hashchange', on); return () => { removeEventListener('ird:moves', on); removeEventListener('hashchange', on) } }, [])
  return m
}
export const withMoves = (placed: Placed[], m: Moves): Placed[] => placed.map(p => m[p.key] ? { ...p, x: m[p.key][0], z: m[p.key][1], rot: m[p.key][2] ?? p.rot } : p)

// A spot is fine when the piece stays inside its own room, keeps clear of the other pieces and does not block a doorway
function canPlace(p: Placed, x: number, z: number, all: Placed[], ops: ReturnType<typeof openings>): boolean {
  const r = p.room, h = p.size / 2 * 0.8
  if (x - h < r.x + 0.05 || x + h > r.x + r.w - 0.05 || z - h < r.y + 0.05 || z + h > r.y + r.d - 0.05) return false
  for (const o of all) if (o.key !== p.key && o.room.id === r.id && Math.hypot(o.x - x, o.z - z) < (o.size + p.size) / 2 * 0.6) return false
  for (const d of ops) if (d.floor === r.floor && (d.kind === 'door' || d.kind === 'entrance') && Math.hypot(d.x - x, d.y - z) < 0.55 + h) return false
  return true
}

// Aria: "move the sofa to the left side" - finds the piece, tries that side of its room, keeps the rule above
let live: { placed: Placed[]; ops: ReturnType<typeof openings> } | null = null
function moveByWords(room: string, piece: string, where: string, turn = ''): string {
  if (!live) return 'not-open'
  const q = piece.toLowerCase(), rq = room.toLowerCase()
  const list = live.placed.filter(p => !rq || p.room.id.toLowerCase() === rq || p.room.name.toLowerCase().includes(rq))
  const p = list.find(x => x.item.name.toLowerCase().includes(q) || x.item.category.toLowerCase().includes(q) || q.includes(x.item.category.toLowerCase()))
  if (!p) return `No ${piece} placed${room ? ` in ${room}` : ''}. Placed: ${live.placed.map(x => `${x.item.category} "${x.item.name}" in ${x.room.name}`).join('; ') || 'none (the customer has not chosen furniture yet)'}`
  const r = p.room, h = p.size / 2 + 0.1
  const rot = (p.rot ?? 0) + ({ left: Math.PI / 2, right: -Math.PI / 2, around: Math.PI } as Record<string, number>)[turn] || (p.rot ?? 0)
  if (!where || where === 'here') { saveMoves({ ...loadMoves(), [p.key]: [p.x, p.z, rot] }); setCam({ focus: r.id, zoom: 1 }); return `Turned ${p.item.name} ${turn} in ${r.name}.` }
  const xs: Record<string, number> = { left: r.x + h, right: r.x + r.w - h }, zs: Record<string, number> = { back: r.y + h, front: r.y + r.d - h }
  const w = where.toLowerCase(), x0 = Object.keys(xs).find(k => w.includes(k)), z0 = Object.keys(zs).find(k => w.includes(k))
  const tx = x0 ? xs[x0] : r.x + r.w / 2, tz = z0 ? zs[z0] : (w.includes('cent') || x0) ? r.y + r.d / 2 : p.z
  // slide toward the room centre until the spot is allowed
  for (let k = 0; k <= 10; k++) {
    const x = tx + (r.x + r.w / 2 - tx) * k / 10, z = tz + (r.y + r.d / 2 - tz) * k / 10
    if (canPlace(p, x, z, live.placed, live.ops)) { saveMoves({ ...loadMoves(), [p.key]: [x, z, rot] }); setCam({ focus: r.id, zoom: 1 }); return `Moved ${p.item.name} to the ${where} of ${r.name}.` }
  }
  return `${p.item.name} cannot go to the ${where} of ${r.name}: it would block a door or hit another piece. Suggest another side.`
}
type MoveAsk = { room: string; piece: string; where: string; turn?: string; result?: string }

// Drag a piece across the floor: it turns red where it cannot go and jumps back there on release
function Draggable({ p, all, ops, plan, oz, children }: { p: Placed; all: Placed[]; ops: ReturnType<typeof openings>; plan: HousePlan; oz: number; children: ReactNode }) {
  const { controls } = useThree() as unknown as { controls: { enabled: boolean } | null }
  const [drag, setDragS] = useState<{ x: number; z: number; ok: boolean } | null>(null)
  const cur = useRef<{ x: number; z: number; ok: boolean } | null>(null) // read by the handlers before React re-renders
  const setDrag = (v: { x: number; z: number; ok: boolean } | null) => { cur.current = v; setDragS(v) }
  const plane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), [])
  const at = drag ?? { x: p.x, z: p.z, ok: true }
  const toPlan = (e: { ray: THREE.Ray }) => { const v = new THREE.Vector3(); if (!e.ray.intersectPlane(plane, v)) return null; return { x: v.x + plan.width / 2, z: plan.depth / 2 - (v.z - oz) } }
  return (
    <group position={[at.x - plan.width / 2, 0.01, plan.depth / 2 - at.z]} rotation-y={p.rot ?? 0}
      onPointerDown={e => { e.stopPropagation(); (e.target as Element).setPointerCapture?.(e.pointerId); if (controls) controls.enabled = false; setDrag({ x: p.x, z: p.z, ok: true }); document.body.style.cursor = 'grabbing' }}
      onPointerMove={e => { if (!cur.current) return; e.stopPropagation(); const q = toPlan(e); if (q) setDrag({ ...q, ok: canPlace(p, q.x, q.z, all, ops) }) }}
      onPointerUp={e => {
        const drag = cur.current; if (!drag) return; e.stopPropagation(); if (controls) controls.enabled = true; document.body.style.cursor = ''
        const moved = Math.hypot(drag.x - p.x, drag.z - p.z) > 0.05
        if (moved && drag.ok) saveMoves({ ...loadMoves(), [p.key]: [drag.x, drag.z, p.rot ?? 0] })
        if (moved && !drag.ok) dispatchEvent(new CustomEvent('ird:toast', { detail: `${p.item.name} cannot go there: keep it inside the room, off the doorways and clear of other pieces` }))
        setDrag(null)
      }}
      onDoubleClick={e => { e.stopPropagation(); saveMoves({ ...loadMoves(), [p.key]: [p.x, p.z, (p.rot ?? 0) + Math.PI / 2] }) }}
      onPointerOver={e => { e.stopPropagation(); if (!drag) document.body.style.cursor = 'grab' }} onPointerOut={() => { if (!drag) document.body.style.cursor = '' }}>
      {children}
      {drag && <mesh rotation-x={-Math.PI / 2} position-y={0.02}><circleGeometry args={[p.size * 0.55, 32]} /><meshBasicMaterial color={drag.ok ? '#2f8f5b' : '#e0453a'} transparent opacity={0.45} depthWrite={false} /></mesh>}
    </group>
  )
}

// Top view of the finished home: every floor side by side with the roof off, so you see the rooms with their tiles, paint and fittings.
export default function HouseTop3D({ plan, design, paint, picks = [], items = [], cats = [] }: { plan: HousePlan; design: HouseDesign; paint?: Record<string, string>; picks?: Pick[]; items?: Furniture[]; cats?: FurnitureCategory[] }) {
  const ops = useMemo(() => openings(plan), [plan])
  const moves = useMoves()
  const placed = useMemo(() => withMoves(placeFurniture(plan, picks, items, cats), moves), [plan, picks, items, cats, moves])
  const [toast, setToast] = useState<string | null>(null)
  useEffect(() => { let t = 0; const on = (e: Event) => { setToast((e as CustomEvent<string>).detail); clearTimeout(t); t = window.setTimeout(() => setToast(null), 2600) }; addEventListener('ird:toast', on); return () => removeEventListener('ird:toast', on) }, [])
  live = { placed, ops }
  useEffect(() => {
    const on = (e: Event) => { const d = (e as CustomEvent<MoveAsk>).detail; d.result = moveByWords(d.room, d.piece, d.where, d.turn) }
    addEventListener('ird:movefurn', on)
    return () => { live = null; removeEventListener('ird:movefurn', on) }
  }, [])
  const furnished = useMemo(() => new Set(placed.map(p => p.room.id)), [placed])
  const gap = 2, floors = plan.floors === 2 ? [0, 1] : [0]
  const span = plan.depth * floors.length + gap * (floors.length - 1) // floors stacked: ground floor in front, first floor behind
  const dist = Math.max(span * 1.25, plan.width * 1.9)
  const floorMap = (t: HouseRoom['type']) => ['bath', 'kitchen', 'work'].includes(t) ? tileFloor('#ecebe6', 4) : ['sitout', 'parking', 'balcony', 'terrace'].includes(t) ? tileFloor('#cfc6b6', 3) : ['stairs', 'passage', 'pooja'].includes(t) ? tileFloor('#efe9dc', 3) : woodFloor()
  const zoom = 20
  const cam = useCam(), focus = cam.focus, setFocus = (id: string | null) => setCam({ focus: id, zoom: 1 })
  const wrap = useRef<HTMLDivElement>(null)
  const ozOf = (f: number) => floors.length === 1 ? 0 : (0.5 - floors.indexOf(f)) * (plan.depth + gap)
  const fr = plan.rooms.find(r => r.id === focus)
  const box = fr ? { x: fr.x + fr.w / 2 - plan.width / 2, z: ozOf(fr.floor) + plan.depth / 2 - (fr.y + fr.d / 2), w: fr.w, d: fr.d } : { x: 0, z: 0, w: plan.width, d: span }
  const pickable = plan.rooms.filter(r => !['passage'].includes(r.type))
  return (
    <div ref={wrap} className="relative h-full w-full">
    <PickContext.Provider value={(g, c, room) => { dispatchEvent(new CustomEvent('ird:fitpick', { detail: { g, c, room } })); if (room) setFocus(room) }}>
    <Canvas shadows dpr={Math.min(2.5, Math.max(2, window.devicePixelRatio))} gl={{ antialias: true, localClippingEnabled: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.05 }} onCreated={({ gl }) => { gl.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, -1, 0), CUT + 0.02)] }}>
      <OrthographicCamera makeDefault position={[dist * 0.55, dist, dist * 0.75]} zoom={zoom} near={-200} far={400} />
      <Rig box={box} extra={cam.zoom} tick={cam.tick} offset={[dist * 0.55, dist, dist * 0.75]} />
      <Keys wrap={wrap} />
      <color attach="background" args={['#efebe3']} />
      <SoftShadows size={18} samples={12} focus={0.6} />
      {/* late-morning sun from the side: low enough that the walls cast real shadows into the rooms; a soft cool sky fills the shade */}
      <hemisphereLight args={['#eef3ff', '#c9b79c', 0.55]} />
      <directionalLight position={[-14, 16, 9]} intensity={3.2} color="#ffe7c4" castShadow shadow-mapSize={[4096, 4096]} shadow-bias={-0.0004} shadow-normalBias={0.03}>
        <orthographicCamera attach="shadow-camera" args={[-30, 30, 30, -30, 1, 80]} />
      </directionalLight>
      <Environment preset="apartment" environmentIntensity={0.5} />
      <ContactShadows position-y={0.001} scale={Math.max(plan.width, span) * 2.4} blur={2.4} opacity={0.45} far={3} resolution={1024} color="#5a4a36" />
      <mesh rotation-x={-Math.PI / 2} position-y={-0.02} receiveShadow><planeGeometry args={[400, 400]} /><meshStandardMaterial color="#e6e0d4" roughness={1} /></mesh>
      {floors.map((f, i) => {
        const oz = floors.length === 1 ? 0 : (0.5 - i) * (plan.depth + gap)
        return (
          <group key={f} position={[0, 0, oz]}>
            <mesh position-y={-0.08} receiveShadow castShadow><boxGeometry args={[plan.width + 0.3, 0.14, plan.depth + 0.3]} /><meshStandardMaterial color="#d8d1c3" roughness={0.9} /></mesh>
            {plan.rooms.filter(r => r.floor === f).map(r => <group key={r.id} onClick={e => { e.stopPropagation(); if (e.delta < 4) setFocus(r.id) }} onPointerOver={e => { e.stopPropagation(); document.body.style.cursor = 'zoom-in' }} onPointerOut={() => { document.body.style.cursor = '' }}><WalkRoom r={r} plan={plan} design={design} ops={ops} paint={paintFor(paint, r.id)?.hex} walls={Object.fromEntries(EDGES.map(e => [e, wallPaint(paint, r.id, e)?.hex]).filter(x => x[1]))} floorMap={floorMap(r.type)} open bare={furnished.has(r.id)} /></group>)}
            {placed.filter(p => p.room.floor === f).map(p => (
              <Draggable key={p.key} p={p} all={placed} ops={ops} plan={plan} oz={oz}>
                {p.item.model ? <Skip><Suspense fallback={null}><FittedModel url={p.item.model} size={p.size} color={p.color} /></Suspense></Skip>
                  : <mesh position-y={0.25} castShadow><boxGeometry args={[p.size, 0.5, p.size * 0.6]} /><meshStandardMaterial color={p.color ?? '#a88f6e'} roughness={0.8} /></mesh>}
              </Draggable>
            ))}
            <Text position={[-plan.width / 2 - 0.9, 0.05, 0]} rotation={[-Math.PI / 2, 0, Math.PI / 2]} fontSize={0.7} color="#5b574f" letterSpacing={0.05}>{f === 0 ? 'GROUND FLOOR' : 'FIRST FLOOR'}</Text>
          </group>
        )
      })}
      <ContactShadows position={[0, 0.001, 0]} opacity={0.25} scale={span * 2} blur={2.5} far={3} />
      <EffectComposer multisampling={4}>
        <N8AO aoRadius={0.35} intensity={1.2} distanceFalloff={0.5} halfRes={false} quality="high" />
        <SMAA />
        <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      </EffectComposer>
      <OrbitControls makeDefault target={[0, 0, 0]} enableRotate maxPolarAngle={Math.PI / 2.4} minZoom={4} maxZoom={300} />
    </Canvas>
    </PickContext.Provider>
    {toast && <div role="alert" className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full bg-[#c23a30] px-4 py-2 text-sm text-white shadow-lg">{toast}</div>}
    {/* one tidy row: the room picker (and its way back) on the left, the hints on the right; every chip the same height */}
    <div className="pointer-events-none absolute inset-x-3 top-3 flex items-center justify-between gap-2">
      <div className="flex items-center gap-2">
        <span className="pointer-events-auto relative">
          <select value={focus ?? ''} onChange={e => setFocus(e.target.value || null)} aria-label="Focus on a room" className="field-sizing-content h-8 appearance-none rounded-full border border-line bg-white/95 pl-3.5 pr-8 text-sm text-ink shadow-sm outline-none">
            <option value="">Whole house</option>
            {pickable.map(r => <option key={r.id} value={r.id}>{r.name}{plan.floors === 2 ? (r.floor ? ' (up)' : ' (down)') : ''}</option>)}
          </select>
          <ChevronDown size={15} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-3" />
        </span>
        {focus && <button onClick={() => setFocus(null)} className="pointer-events-auto h-8 rounded-full bg-forest px-3.5 text-sm text-white shadow-sm">Show whole house</button>}
      </div>
      <span className="hidden h-8 items-center rounded-full bg-white/80 px-3.5 text-xs text-ink-3 xl:flex">{focus ? 'Drag furniture to move · double-click to turn' : 'Click a room to zoom in · Q E turn'}</span>
    </div>
    </div>
  )
}

// Moves the iso camera smoothly to frame a box (a room, or the whole house); refits when the panel is resized
function Rig({ box, offset, extra = 1, tick = 0 }: { box: { x: number; z: number; w: number; d: number }; offset: [number, number, number]; extra?: number; tick?: number }) {
  const { camera, size, controls } = useThree() as unknown as { camera: THREE.OrthographicCamera; size: { width: number; height: number }; controls: { target: THREE.Vector3; update: () => void } | null }
  const goal = useRef({ t: new THREE.Vector3(), zoom: 20, moving: true })
  useEffect(() => {
    const across = (box.w + box.d) * 0.72, tall = (box.w + box.d) * 0.5
    goal.current = { t: new THREE.Vector3(box.x, 0, box.z), zoom: Math.min(size.width / across, size.height / tall) * 0.9 * extra, moving: true }
  }, [box.x, box.z, box.w, box.d, size.width, size.height, extra, tick])
  useFrame(() => {
    const g = goal.current; if (!g.moving || !controls) return
    const off = camera.position.clone().sub(controls.target)
    if (off.lengthSq() < 1) off.set(...offset)
    controls.target.lerp(g.t, 0.14); camera.position.copy(controls.target).add(off)
    camera.zoom += (g.zoom - camera.zoom) * 0.14; camera.updateProjectionMatrix(); controls.update()
    if (controls.target.distanceTo(g.t) < 0.01 && Math.abs(camera.zoom - g.zoom) < 0.05) g.moving = false
  })
  return null
}

// Everything above this height is cut away (walls, wall cabinets, tall furniture), like a doll's house
const CUT = 1.15

// Keyboard: arrows / WASD move, + / - zoom, Q / E turn. Only while the mouse is over the 3D panel and not typing.
function Keys({ wrap }: { wrap: React.RefObject<HTMLDivElement | null> }) {
  const { camera, controls } = useThree() as unknown as { camera: THREE.OrthographicCamera; controls: { target: THREE.Vector3; update: () => void } | null }
  const down = useRef(new Set<string>())
  const since = useRef<Record<string, number>>({})
  useEffect(() => {
    const typing = (e: KeyboardEvent) => e.target instanceof HTMLElement && (e.target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName))
    const kd = (e: KeyboardEvent) => {
      if (!wrap.current?.matches(':hover') || typing(e)) return
      const k = e.key.toLowerCase()
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd', 'q', 'e', '+', '=', '-', '_'].includes(k)) { e.preventDefault(); if (!down.current.has(k)) since.current[k] = performance.now(); down.current.add(k) }
    }
    // a quick tap still moves a clear step: keep the key 'held' for at least 0.2 s
    const ku = (e: KeyboardEvent) => { const k = e.key.toLowerCase(); setTimeout(() => down.current.delete(k), Math.max(0, 200 - (performance.now() - (since.current[k] ?? 0)))) }
    addEventListener('keydown', kd); addEventListener('keyup', ku); addEventListener('blur', () => down.current.clear())
    return () => { removeEventListener('keydown', kd); removeEventListener('keyup', ku) }
  }, [wrap])
  useFrame((_, dt) => {
    const k = down.current; if (!k.size || !controls) return
    const fwd = camera.position.clone().sub(controls.target).setY(0).normalize().negate(), right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0))
    const step = (14 / camera.zoom) * 60 * dt * 0.5, move = new THREE.Vector3()
    if (k.has('arrowup') || k.has('w')) move.add(fwd); if (k.has('arrowdown') || k.has('s')) move.sub(fwd)
    if (k.has('arrowright') || k.has('d')) move.add(right); if (k.has('arrowleft') || k.has('a')) move.sub(right)
    if (move.lengthSq()) { move.normalize().multiplyScalar(step); controls.target.add(move); camera.position.add(move) }
    if (k.has('+') || k.has('=')) camera.zoom *= 1 + dt * 1.5
    if (k.has('-') || k.has('_')) camera.zoom /= 1 + dt * 1.5
    if (k.has('q') || k.has('e')) { const off = camera.position.clone().sub(controls.target); off.applyAxisAngle(new THREE.Vector3(0, 1, 0), (k.has('q') ? 1 : -1) * dt * 1.2); camera.position.copy(controls.target).add(off) }
    camera.zoom = Math.min(300, Math.max(4, camera.zoom)); camera.updateProjectionMatrix(); controls.update()
  })
  return null
}
