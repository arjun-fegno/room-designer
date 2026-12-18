import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Environment, Lightformer } from '@react-three/drei'
import { Bloom, EffectComposer, N8AO, SMAA, ToneMapping, Vignette } from '@react-three/postprocessing'
import { ToneMappingMode } from 'postprocessing'
import * as THREE from 'three'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Check, Footprints, MousePointerClick, Pause, Play, Route, X } from 'lucide-react'
import { byId, inCategory, inr } from '../lib/catalogue'
import type { Category, Visual } from '../lib/catalogue'
import { GROUPS, optFor, forRoom, canStand, catName, costOf, ftIn, groupOf, houseTotals, needs, openings, qtyOf, tour } from './house'
import type { Group, HouseDesign, HousePlan, HouseRoom, Opening } from './house'
import { Furniture, Pick, PickContext, Tiled } from './HouseView3D'
import { Skip, placeFurniture, useMoves, withMoves, withStarters } from './HouseTop3D'
import { setCam } from './view3d'
import { HdShot } from './HouseExterior3D'
import { EDGES, paintFor, wallPaint } from './paint'
import { FittedModel } from '../furniture/Model3D'
import type { Furniture as Piece, FurnitureCategory, Pick as Chosen } from '../furniture/furniture'
// rooms whose furniture the customer chooses (beds, sofas, tables): with picks, the chosen pieces stand there instead of the built-in shapes
const LOOSE = new Set(['bedroom', 'living', 'dining', 'sitout', 'work', 'upper', 'balcony', 'pooja', 'study'])

// Walk through the home at eye level: a guided tour through every room, or walk freely (doors only, never walls).
const H = 2.85 // ceiling
const T = 0.1
const EYE = 1.6
const SPEED = 1.45 // m/s, an easy walking pace
const PAINT: Partial<Record<HouseRoom['type'], string>> = { bedroom: '#ece6dc', living: '#f3eee5', dining: '#f1e9dc', upper: '#f3eee5', pooja: '#f4e3c4', stairs: '#efe9df', passage: '#efe9df' }
const OPEN = new Set(['balcony', 'terrace', 'parking'])

type Hole = { a: number; b: number; kind: Opening['kind'] | 'open' | 'parapet' | 'railing'; door?: Opening }
type Edge = 'front' | 'back' | 'left' | 'right'
const vis = (id?: string): Visual | undefined => (id ? byId(id)?.visual : undefined)

function holes(r: HouseRoom, edge: Edge, ops: Opening[]): Hole[] {
  const along = edge === 'front' || edge === 'back' ? 'x' : 'y'
  const line = edge === 'front' ? r.y : edge === 'back' ? r.y + r.d : edge === 'left' ? r.x : r.x + r.w
  const start = along === 'x' ? r.x : r.y, len = along === 'x' ? r.w : r.d
  const out: Hole[] = []
  for (const o of ops) {
    if (o.floor !== r.floor || o.axis !== along) continue
    const c = along === 'x' ? o.x : o.y, l = along === 'x' ? o.y : o.x
    if (Math.abs(l - line) > 0.06 || c < start || c > start + len) continue
    out.push({ a: c - o.width / 2 - start, b: c + o.width / 2 - start, kind: o.kind, door: o })
  }
  if (edge === 'front' && r.y < 0.06) { // open fronts
    if (r.type === 'parking') out.push({ a: 0.2, b: r.w - 0.2, kind: 'open' })
    if (r.type === 'sitout') out.push({ a: 0.3, b: r.w - 0.3, kind: 'parapet' })
    if (r.type === 'balcony') out.push({ a: 0.15, b: r.w - 0.15, kind: 'railing' })
  }
  const wide = out.filter(h => h.kind === 'open' || h.kind === 'parapet' || h.kind === 'railing')
  return out.filter(h => wide.includes(h) || !wide.some(w => h.a >= w.a - 0.01 && h.b <= w.b + 0.01)).sort((p, q) => p.a - q.a)
}

function RoomWalls({ r, ops, wallVis: tileAll, paint: base, walls, tiles, dado, grout, cut }: { r: HouseRoom; ops: Opening[]; wallVis?: Visual; paint: string; walls?: Partial<Record<Edge, string>>; tiles?: Partial<Record<Edge, Visual>>; dado?: boolean; grout?: string; cut?: number }) {
  const parts: React.ReactElement[] = []
  const top = cut ?? H // doll-house view: walls cut low so you can see into every room
  for (const edge of ['front', 'back', 'left', 'right'] as Edge[]) {
    const along = edge === 'front' || edge === 'back'
    const paint = walls?.[edge] ?? base // a wall with its own colour
    const wallVis = tiles?.[edge] ?? tileAll // and its own tile
    const len = along ? r.w : r.d
    // wall line in room-local coordinates (room centre at the origin, +z towards the road)
    const piece = (a: number, b: number, h0: number, h1i: number, key: string, color?: string) => {
      const h1 = Math.min(h1i, top)
      if (b - a < 0.01 || h1 - h0 < 0.01) return
      const mid = (a + b) / 2 - len / 2, l = b - a, h = h1 - h0
      const pos: [number, number, number] = along
        ? [mid, h0 + h / 2, edge === 'front' ? r.d / 2 - T / 2 : -r.d / 2 + T / 2]
        : [edge === 'left' ? -r.w / 2 + T / 2 : r.w / 2 - T / 2, h0 + h / 2, -mid]
      // clicking a wall picks it in the paint card (the click still reaches the room, which zooms in)
      const pick = (e: { delta: number }) => { if (e.delta < 4) dispatchEvent(new CustomEvent('ird:wallpick', { detail: { room: r.id, wall: edge } })) }
      // tiles only up to 2.1 m (dado): the wall above is painted
      if (!color && wallVis && dado && h0 < 2.1 && h1 > 2.1) { piece(a, b, h0, 2.1, `${key}t`); piece(a, b, 2.1, h1, `${key}u`, paint); return }
      parts.push(<mesh key={`${edge}${key}`} position={pos} castShadow receiveShadow onClick={pick}>
        <boxGeometry args={along ? [l, h, T] : [T, h, l]} />
        {color ? <meshStandardMaterial color={color} roughness={0.9} /> : <Tiled v={wallVis} w={l} h={h} fallback={paint} flat={cut !== undefined} grout={grout} />}
      </mesh>)
    }
    const fill = (h: Hole, key: string) => {
      const mid = (h.a + h.b) / 2 - len / 2, w = h.b - h.a
      const at: [number, number, number] = along ? [mid, 0, edge === 'front' ? r.d / 2 - T / 2 : -r.d / 2 + T / 2] : [edge === 'left' ? -r.w / 2 + T / 2 : r.w / 2 - T / 2, 0, -mid]
      const rot = along ? 0 : Math.PI / 2
      if (h.kind === 'window' && !cut) parts.push(<group key={`${edge}${key}f`} position={at} rotation-y={rot}>
        <mesh position={[0, 1.5, 0]}><planeGeometry args={[w, 1.2]} /><meshPhysicalMaterial color="#d6e8f0" roughness={0.04} transmission={0.6} transparent opacity={0.25} side={THREE.DoubleSide} /></mesh>
        {[-w / 2, 0, w / 2].map(x => <mesh key={x} position={[x, 1.5, 0]}><boxGeometry args={[0.05, 1.2, 0.08]} /><meshStandardMaterial color="#6b4b31" roughness={0.5} /></mesh>)}
        {[0.9, 2.1].map(y => <mesh key={y} position={[0, y, 0]}><boxGeometry args={[w, 0.05, 0.1]} /><meshStandardMaterial color="#6b4b31" roughness={0.5} /></mesh>)}
      </group>)
      if (!cut && (h.kind === 'door' || h.kind === 'entrance') && h.door && h.door.rooms[0] === r.id) {
        // the door leaf stands fully open, flat against the wall inside this room, clear of the walkway
        const leaf = w - 0.06
        const inner = along ? (edge === 'front' ? r.d / 2 - T - 0.03 : -r.d / 2 + T + 0.03) : (edge === 'left' ? -r.w / 2 + T + 0.03 : r.w / 2 - T - 0.03)
        const hingeAlong = mid - w / 2 + 0.03
        const hinge: [number, number, number] = along ? [hingeAlong, 1.03, inner] : [inner, 1.03, -hingeAlong]
        parts.push(<group key={`${edge}${key}d`} position={hinge} rotation-y={along ? Math.PI : -Math.PI / 2}>
          <mesh position={[leaf / 2, 0, 0]} castShadow><boxGeometry args={[leaf, 2.05, 0.04]} /><meshStandardMaterial color={h.kind === 'entrance' ? '#5a3a22' : '#8a6340'} roughness={0.55} /></mesh>
          <mesh position={[leaf - 0.08, 0, 0.04]}><sphereGeometry args={[0.03, 12, 8]} /><meshStandardMaterial color="#c9a55c" metalness={0.9} roughness={0.3} /></mesh>
        </group>)
      }
      if (h.kind === 'railing') parts.push(<group key={`${edge}${key}r`} position={at} rotation-y={rot}>
        <mesh position={[0, 0.55, 0]}><planeGeometry args={[w, 1]} /><meshPhysicalMaterial color="#cfe0e6" roughness={0.05} transparent opacity={0.3} side={THREE.DoubleSide} /></mesh>
        <mesh position={[0, 1.07, 0]}><boxGeometry args={[w, 0.05, 0.06]} /><meshStandardMaterial color="#a9aeb2" metalness={0.8} roughness={0.3} /></mesh>
      </group>)
    }
    let at = 0
    holes(r, edge, ops).forEach((h, i) => {
      piece(at, h.a, 0, H, `${i}a`)
      // top view (walls cut low): a window keeps the wall at the full cut height, so every wall top is level; a thin glass strip on top marks it
      if (h.kind === 'window' && cut) { piece(h.a, h.b, 0, cut - 0.03, `${i}s`); piece(h.a, h.b, cut - 0.03, cut, `${i}g`, '#9cc3d6') }
      else if (h.kind === 'window') { piece(h.a, h.b, 0, 0.9, `${i}s`); piece(h.a, h.b, 2.1, H, `${i}l`) }
      else if (h.kind === 'door' || h.kind === 'entrance') piece(h.a, h.b, 2.1, H, `${i}l`)
      else if (h.kind === 'parapet') piece(h.a, h.b, 0, 0.5, `${i}p`, '#c9b79c')
      if (h.kind === 'open' || h.kind === 'parapet' || h.kind === 'railing') piece(h.a, h.b, 2.6, H, `${i}b`, '#c9b79c')
      fill(h, String(i))
      at = h.b
    })
    piece(at, len, 0, OPEN.has(r.type) && edge === 'front' ? 0 : H, 'end')
  }
  return <>{parts}</>
}

export function WalkRoom({ r, plan, design: all, ops, paint, walls, open, floorMap, bare, chosen }: { chosen?: boolean; r: HouseRoom; plan: HousePlan; design: HouseDesign; ops: Opening[]; paint?: string; walls?: Partial<Record<Edge, string>>; open?: boolean; floorMap?: THREE.Texture; bare?: boolean }) {
  const design = forRoom(all, r)
  const g = groupOf(r.type)
  const floor = vis(design[g]?.floorTile)
  const wall = g === 'bath' || g === 'kitchen' ? vis(design[g]?.wallTile) : undefined
  const cx = r.x + r.w / 2 - plan.width / 2, cz = plan.depth / 2 - (r.y + r.d / 2)
  const roofed = !open && r.type !== 'terrace' && r.type !== 'balcony'
  const wallPaint = paint ?? PAINT[r.type] ?? '#f1ece3'
  // the customer's tile choices: laying pattern and grout, wall tiles only up to 2.1 m, and a different tile on any wall
  const pattern = optFor(all, 'pattern', r), grout = optFor(all, 'grout', r), dado = optFor(all, 'height', r) === 'dado'
  const tiles = Object.fromEntries((['front', 'back', 'left', 'right'] as Edge[]).map(e => [e, vis(all.opts?.[`wall:${r.id}:${e}`])]).filter(x => x[1])) as Partial<Record<Edge, Visual>> // any room can tile a wall
  return (
    <group position={[cx, 0, cz]}>
      <Pick g={g} c="floorTile"><mesh rotation-x={-Math.PI / 2} receiveShadow><planeGeometry args={[r.w, r.d]} />{!floor && floorMap ? <meshStandardMaterial map={floorMap} roughness={0.6} /> : <Tiled v={floor} w={r.w} h={r.d} fallback="#d9d3c7" pattern={pattern} grout={grout} />}</mesh></Pick>
      {roofed && <mesh rotation-x={Math.PI / 2} position-y={H}><planeGeometry args={[r.w, r.d]} /><meshStandardMaterial color="#f7f5f0" roughness={0.95} /></mesh>}
      {roofed && !open && <>
        <mesh position-y={H - 0.02} rotation-x={Math.PI / 2}><circleGeometry args={[0.16, 24]} /><meshStandardMaterial color="#fff4dc" emissive="#ffe6b8" emissiveIntensity={1.4} /></mesh>
        <pointLight position={[0, H - 1.1, 0]} intensity={Math.min(6, 1.5 + r.w * r.d * 0.25)} distance={Math.max(r.w, r.d) * 1.6} decay={1.6} color="#ffe2b8" />
      </>}
      {g === 'bath' || g === 'kitchen'
        ? <Pick g={g} c="wallTile"><RoomWalls r={r} ops={ops} wallVis={wall} paint={wallPaint} walls={walls} tiles={tiles} dado={dado} grout={grout} cut={open ? 1.15 : undefined} /></Pick>
        : <RoomWalls r={r} ops={ops} wallVis={wall} paint={wallPaint} walls={walls} tiles={tiles} dado={dado} grout={grout} cut={open ? 1.15 : undefined} />}
      {!bare && !(chosen && LOOSE.has(r.type)) && <Furniture r={r} design={design} />}
    </group>
  )
}

type Input = { fwd: number; turn: number; lookX: number; lookY: number }

// Where to stand for a room photo: inside the room at the asked spot, looking across it
type Spot = { x: number; y: number; floor: 0 | 1; heading: number; pitch: number }
function photoSpot(plan: HousePlan, ops: Opening[], id: string, from: string): Spot | null {
  const r = plan.rooms.find(x => x.id === id)
  if (!r) return null
  const m = Math.min(0.45, r.w / 4, r.d / 4), cx = r.x + r.w / 2, cy = r.y + r.d / 2
  let x = cx, y = cy
  if (from === 'front') y = r.y + m
  else if (from === 'back') y = r.y + r.d - m
  else if (from === 'left') x = r.x + m
  else if (from === 'right') x = r.x + r.w - m
  else if (from === 'corner') { x = r.x + m; y = r.y + m }
  else { // door: just inside its doorway
    const d = ops.filter(o => o.floor === r.floor && (o.kind === 'door' || o.kind === 'entrance') && o.rooms.includes(r.id))[0]
    if (d) { const k = 0; x = THREE.MathUtils.clamp(d.x + (cx - d.x) * k, r.x + m, r.x + r.w - m); y = THREE.MathUtils.clamp(d.y + (cy - d.y) * k, r.y + m, r.y + r.d - m) } else y = r.y + m
  }
  // look at the far side of the room
  const tx = from === 'corner' ? r.x + r.w : cx + (cx - x), ty = from === 'corner' ? r.y + r.d : cy + (cy - y)
  return { x, y, floor: r.floor, heading: Math.atan2(tx - x, ty - y) || 0, pitch: -0.12 }
}

// Moves the camera: along the tour, or by the customer's keys, buttons and drags.
function Walker({ plan, ops, mode, playing, floor, setFloor, onRoom, input, jump }: {
  plan: HousePlan; ops: Opening[]; mode: 'tour' | 'walk'; playing: boolean; floor: 0 | 1; setFloor: (f: 0 | 1) => void; onRoom: (id: string) => void; input: React.RefObject<Input>; jump: React.RefObject<Spot | null>
}) {
  const { camera } = useThree()
  const pts = useMemo(() => tour(plan, ops), [plan, ops])
  const st = useRef({ x: pts[0].x, y: pts[0].y, heading: 0, pitch: -0.05, i: 0, pause: 0, t: 0, room: '', floor: 0 as 0 | 1 })
  useEffect(() => { (camera as THREE.PerspectiveCamera).fov = 68; camera.updateProjectionMatrix() }, [camera])
  // a fresh tour starts at the gate
  useEffect(() => {
    const s = st.current
    if (mode === 'tour') Object.assign(s, { x: pts[0].x, y: pts[0].y, i: 0, pause: 0, floor: 0 })
    else if (!canStand(plan, s.floor, s.x, s.y, ops, 0.25)) Object.assign(s, { x: pts[1].x, y: pts[1].y, floor: pts[1].floor, heading: 0 }) // start walking in the sit-out
  }, [mode, pts, plan, ops])
  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05), s = st.current
    if (jump.current) { Object.assign(s, jump.current); jump.current = null } // Aria asked for a photo from a spot
    s.t += dt
    if (mode === 'tour') {
      if (playing) {
        if (s.pause > 0) { // look across the room, then a little to each side
          s.pause -= dt
          const at = pts[s.i].look
          if (at) { const want = Math.atan2(at.x - s.x, at.y - s.y) + Math.sin(s.t * 0.8) * 0.45; let turn = want - s.heading; turn = Math.atan2(Math.sin(turn), Math.cos(turn)); s.heading += turn * Math.min(1, dt * 2.5) }
          else s.heading += Math.sin(s.t * 0.9) * dt * 0.55
          s.pitch += (-0.2 - s.pitch) * Math.min(1, dt * 2) // glance down at counters and fittings
        }
        else if (s.i < pts.length - 1) {
          const n = pts[s.i + 1]
          if (n.floor !== s.floor) { s.floor = n.floor; s.x = n.x; s.y = n.y; s.i++ }
          else {
            const dx = n.x - s.x, dy = n.y - s.y, dist = Math.hypot(dx, dy)
            const want = Math.atan2(dx, dy)
            let turn = want - s.heading; turn = Math.atan2(Math.sin(turn), Math.cos(turn))
            s.heading += turn * Math.min(1, dt * 3)
            const step = SPEED * dt * (Math.abs(turn) > 1.2 ? 0.3 : 1)
            s.pitch += (-0.05 - s.pitch) * Math.min(1, dt * 2)
            if (dist <= step) { s.x = n.x; s.y = n.y; s.i++; if (n.stop) s.pause = 3.5 }
            else { s.x += (dx / dist) * step; s.y += (dy / dist) * step }
          }
        }
      }
    } else {
      const k = input.current!
      s.heading += k.turn * dt * 1.6 + k.lookX; k.lookX = 0
      s.pitch = THREE.MathUtils.clamp(s.pitch + k.lookY, -0.6, 0.5); k.lookY = 0
      if (k.fwd) {
        const nx = s.x + Math.sin(s.heading) * k.fwd * SPEED * 1.3 * dt, ny = s.y + Math.cos(s.heading) * k.fwd * SPEED * 1.3 * dt
        if (canStand(plan, s.floor, nx, ny, ops, 0.25)) { s.x = nx; s.y = ny }
        else if (canStand(plan, s.floor, nx, s.y, ops, 0.25)) s.x = nx // slide along the wall
        else if (canStand(plan, s.floor, s.x, ny, ops, 0.25)) s.y = ny
      }
      if (s.floor !== floor) { s.floor = floor } // the stairs button switched floors
    }
    if (s.floor !== floor && mode === 'tour') setFloor(s.floor)
    const here = plan.rooms.find(r => r.floor === s.floor && s.x >= r.x && s.x <= r.x + r.w && s.y >= r.y && s.y <= r.y + r.d)
    if (here && here.id !== s.room) { s.room = here.id; onRoom(here.id) }
    camera.position.set(s.x - plan.width / 2, EYE + Math.sin(s.t * 7) * 0.008 * (mode === 'tour' && playing && !s.pause ? 1 : 0), plan.depth / 2 - s.y)
    const dir = new THREE.Vector3(Math.sin(s.heading) * Math.cos(s.pitch), Math.sin(s.pitch), -Math.cos(s.heading) * Math.cos(s.pitch))
    camera.lookAt(camera.position.clone().add(dir))
  })
  return null
}

// Change a product from inside the room: the list for what was clicked, priced for this home.
function Picker({ plan, design, budget, g, c, onChange, close }: { plan: HousePlan; design: HouseDesign; budget: number; g: Group; c: Category; onChange: (g: Group, c: Category, id: string | null) => void; close: () => void }) {
  const n = needs(plan, g)
  const cur = design[g]?.[c]
  const t = houseTotals(plan, design, budget)
  const curCost = cur ? costOf(byId(cur)!, n) : 0
  const items = useMemo(() => [...inCategory(c)].sort((a, b) => a.price - b.price), [c])
  const group = GROUPS.find(x => x.id === g)!
  return (
    <div className="absolute inset-x-2 bottom-2 top-auto max-h-[62%] overflow-hidden rounded-2xl bg-white shadow-2xl sm:inset-x-auto sm:bottom-3 sm:right-3 sm:top-3 sm:max-h-none sm:w-[320px]" role="dialog" aria-label={`Change ${catName(c)}`}
      onPointerDown={e => e.stopPropagation()} onPointerMove={e => e.stopPropagation()}>
      <div className="flex items-start justify-between gap-2 border-b border-line p-3">
        <div><div className="font-serif text-lg leading-tight">{catName(c)}</div><div className="text-[11px] text-ink-3">For {group.name.toLowerCase()} · {t.over ? <span className="text-bad">{inr(t.total - budget)} over budget</span> : <span className="text-good">{inr(t.remaining)} left</span>}</div></div>
        <button onClick={close} className="rounded-full p-1 text-ink-3 hover:bg-cream" aria-label="Close"><X size={18} /></button>
      </div>
      <ul className="max-h-[calc(100%-64px)] divide-y divide-line overflow-y-auto">
        {items.map(p => {
          const sel = p.id === cur, cost = costOf(p, n), diff = cost - curCost
          return (
            <li key={p.id}>
              <button onClick={() => onChange(g, c, p.id)} className={`flex w-full items-center gap-3 p-2.5 text-left transition hover:bg-cream ${sel ? 'bg-sand/60' : ''}`}>
                <img src={p.image} alt="" className="h-14 w-14 shrink-0 rounded-lg bg-white object-contain p-0.5" loading="lazy" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[10px] font-semibold uppercase tracking-wider text-brass">{p.brand}</span>
                  <span className="line-clamp-2 block text-[13px] font-medium leading-snug">{p.name}</span>
                  <span className="block text-[11px] text-ink-3">{qtyOf(p, n)}{c.endsWith('Tile') ? ' sq.ft' : ' pcs'} = {inr(cost)}</span>
                </span>
                {sel ? <span className="flex items-center gap-1 text-xs font-medium text-good"><Check size={14} />In</span>
                  : <span className={`text-xs font-medium tabular-nums ${diff <= 0 ? 'text-good' : 'text-ink-2'}`}>{diff <= 0 ? '−' : '+'}{inr(Math.abs(diff))}</span>}
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

export default function HouseWalk3D({ plan, design, budget, onChange, picks = [], items = [], cats = [], paint }: { paint?: Record<string, string>; plan: HousePlan; design: HouseDesign; budget: number; onChange: (g: Group, c: Category, id: string | null) => void; picks?: Chosen[]; items?: Piece[]; cats?: FurnitureCategory[] }) {
  const moves = useMoves()
  const placed = useMemo(() => withMoves(placeFurniture(plan, picks, items, cats), moves), [plan, picks, items, cats, moves])
  const [picking, setPicking] = useState<{ g: Group; c: Category } | null>(null)
  const moved = useRef(0)
  const ops = useMemo(() => openings(plan), [plan])
  const [mode, setMode] = useState<'tour' | 'walk'>('tour')
  const [playing, setPlaying] = useState(true)
  const [floor, setFloor] = useState<0 | 1>(0)
  const [roomId, setRoomId] = useState<string>('')
  // tell Aria which room the customer is standing in; cleared when they leave the walk
  useEffect(() => { setCam({ here: roomId || undefined }) }, [roomId])
  useEffect(() => () => setCam({ here: undefined }), [])
  const input = useRef<Input>({ fwd: 0, turn: 0, lookX: 0, lookY: 0 })
  const drag = useRef<{ x: number; y: number } | null>(null)
  const room = plan.rooms.find(r => r.id === roomId)

  // keyboard: W/S or arrows to walk, A/D or arrows to turn
  useEffect(() => {
    if (mode !== 'walk') return
    const set = (e: KeyboardEvent, on: boolean) => {
      const k = e.key.toLowerCase()
      if (k === 'w' || k === 'arrowup') input.current.fwd = on ? 1 : 0
      else if (k === 's' || k === 'arrowdown') input.current.fwd = on ? -1 : 0
      else if (k === 'a' || k === 'arrowleft') input.current.turn = on ? -1 : 0
      else if (k === 'd' || k === 'arrowright') input.current.turn = on ? 1 : 0
      else return
      e.preventDefault()
    }
    const dn = (e: KeyboardEvent) => set(e, true), up = (e: KeyboardEvent) => set(e, false)
    addEventListener('keydown', dn); addEventListener('keyup', up)
    return () => { removeEventListener('keydown', dn); removeEventListener('keyup', up) }
  }, [mode])

  // HD photos of the rooms: as many angles per room as the customer wants (turn, then tap again)
  // Aria: "take a photo of the kitchen from the door"
  const jump = useRef<Spot | null>(null)
  useEffect(() => {
    const on = (e: Event) => {
      const { room: id, from } = (e as CustomEvent<{ room: string; from: string }>).detail
      const sp = photoSpot(plan, ops, id, from)
      if (!sp) return
      setMode('walk'); setPlaying(false); setFloor(sp.floor)
      setTimeout(() => { jump.current = sp }, 300) // after the walk mode has settled
      setTimeout(() => setShooting(true), 900)
    }
    addEventListener('ird:roomphoto', on)
    return () => removeEventListener('ird:roomphoto', on)
  }, [plan, ops])
  const [album, setAlbum] = useState<{ name: string; url: string }[]>([]), [shooting, setShooting] = useState(false), [big, setBig] = useState<string | null>(null)
  const g = room ? GROUPS.find(x => x.id === groupOf(room.type))! : null
  const products = room && g ? g.cats.map(c => ({ c, p: design[g.id]?.[c] ? byId(design[g.id]![c]!) : undefined })).filter(x => x.p) : []
  const hold = (k: keyof Input, v: number) => ({
    onPointerDown: () => { input.current[k] = v }, onPointerUp: () => { input.current[k] = 0 }, onPointerLeave: () => { input.current[k] = 0 },
  })
  return (
    <div className="relative h-full w-full select-none touch-none bg-[#bfd8e6]"
      onPointerDown={e => { moved.current = 0; if (mode === 'walk') drag.current = { x: e.clientX, y: e.clientY } }}
      onPointerMove={e => { if (!drag.current) return; moved.current += Math.abs(e.clientX - drag.current.x) + Math.abs(e.clientY - drag.current.y); input.current.lookX += (e.clientX - drag.current.x) * 0.004; input.current.lookY -= (e.clientY - drag.current.y) * 0.003; drag.current = { x: e.clientX, y: e.clientY } }}
      onPointerUp={() => { drag.current = null }}>
      <Canvas shadows="soft" flat dpr={[1, 1.5]} gl={{ antialias: false, preserveDrawingBuffer: true }} camera={{ position: [0, EYE, plan.depth], fov: 68, near: 0.05 }}>
        <color attach="background" args={['#bfd8e6']} />
        <hemisphereLight args={['#eaf4ff', '#8a7f6a', 0.35]} />
        <directionalLight position={[-12, 18, 14]} intensity={2.4} color="#fff1d6" castShadow shadow-mapSize={[2048, 2048]} shadow-camera-left={-15} shadow-camera-right={15} shadow-camera-top={15} shadow-camera-bottom={-15} />
        <Environment resolution={128} frames={1} environmentIntensity={0.45}>
          <Lightformer form="rect" intensity={1.2} color="#eaf4ff" position={[0, 8, 0]} rotation-x={Math.PI / 2} scale={[20, 20, 1]} />
          <Lightformer form="rect" intensity={0.7} color="#ffe9c8" position={[-8, 3, 5]} rotation-y={-Math.PI / 4} scale={[8, 4, 1]} />
        </Environment>
        <mesh rotation-x={-Math.PI / 2} position-y={-0.01} receiveShadow><planeGeometry args={[200, 200]} /><meshStandardMaterial color="#86a05f" roughness={1} /></mesh>
        {/* a click (not a drag) on a product opens its picker and pauses the tour */}
        <PickContext.Provider value={(g, c) => { if (moved.current > 6) return; setPicking({ g, c }); setPlaying(false) }}>
          {plan.rooms.filter(r => r.floor === floor).map(r => <WalkRoom key={r.id} r={r} plan={plan} design={design} ops={ops} chosen={placed.some(p => p.room.id === r.id)} paint={paintFor(paint, r.id)?.hex} walls={Object.fromEntries(EDGES.map(e => [e, wallPaint(paint, r.id, e)?.hex]).filter(x => x[1]))} />)}
          {placed.filter(p => p.room.floor === floor && p.item.model).map(p => (
            <group key={p.key} position={[p.x - plan.width / 2, 0.01, plan.depth / 2 - p.z]} rotation-y={p.rot ?? 0}>
              <Skip><Suspense fallback={null}><FittedModel url={p.item.model!} size={p.size} color={p.color} /></Suspense></Skip>
            </group>
          ))}
        </PickContext.Provider>
        <HdShot busy={shooting} fov={80} done={u => { setShooting(false); setAlbum(a => { const n = room?.name ?? 'Room', k = a.filter(x => x.name.startsWith(n + ' ·')).length + 1; return [{ name: `${n} · ${k}`, url: u }, ...a] }) }} />
        <Walker plan={plan} ops={ops} mode={mode} playing={playing} floor={floor} setFloor={setFloor} onRoom={setRoomId} input={input} jump={jump} />
        <EffectComposer multisampling={0}>
          <N8AO aoRadius={0.6} intensity={2.2} distanceFalloff={0.7} halfRes />
          <Bloom mipmapBlur luminanceThreshold={0.9} intensity={0.6} radius={0.6} />
          <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
          <Vignette offset={0.3} darkness={0.35} />
          <SMAA />
        </EffectComposer>
      </Canvas>

      {/* controls */}
      <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
        <div className="flex rounded-full bg-white/90 p-0.5 text-xs shadow backdrop-blur" role="radiogroup" aria-label="Walkthrough mode">
          <button role="radio" aria-checked={mode === 'tour'} onClick={() => { setMode('tour'); setPlaying(true); setFloor(0) }} className={`flex items-center gap-1 rounded-full px-3 py-1.5 ${mode === 'tour' ? 'bg-forest text-white' : 'text-ink-2'}`}><Route size={13} />Guided tour</button>
          <button role="radio" aria-checked={mode === 'walk'} onClick={() => setMode('walk')} className={`flex items-center gap-1 rounded-full px-3 py-1.5 ${mode === 'walk' ? 'bg-forest text-white' : 'text-ink-2'}`}><Footprints size={13} />Walk myself</button>
        </div>
        {mode === 'tour' && <button onClick={() => setPlaying(p => !p)} className="flex items-center gap-1 rounded-full bg-white/90 px-3 py-1.5 text-xs shadow backdrop-blur" aria-label={playing ? 'Pause the tour' : 'Play the tour'}>{playing ? <><Pause size={13} />Pause</> : <><Play size={13} />Play</>}</button>}
      </div>
      {/* take an HD photo of the room you stand in; the album collects one per room */}
      <div className="absolute left-3 top-14 flex flex-col items-start gap-1.5">
        <button onClick={() => { setPlaying(false); setShooting(true) }} disabled={shooting} className="flex items-center gap-1 rounded-full bg-white/90 px-3 py-1.5 text-xs font-medium shadow backdrop-blur">📷 {shooting ? 'Taking photo…' : `Photo of ${room?.name ?? 'this room'}`}</button>
        {album.length > 0 && <div className="flex max-w-[60vw] gap-1.5 overflow-x-auto rounded-xl bg-white/80 p-1.5 shadow backdrop-blur">
          {album.map(a => <button key={a.url.length + a.name} onClick={() => setBig(a.url)} className="shrink-0 text-left" title={a.name}><img src={a.url} alt={a.name} className="h-14 w-20 rounded-lg object-cover" /><span className="block w-20 truncate text-[10px] text-ink-2">{a.name}</span></button>)}
        </div>}
      </div>
      {big && <div className="absolute inset-0 z-20 grid place-items-center bg-black/75 p-4" onClick={() => setBig(null)}>
        <div onClick={e => e.stopPropagation()} className="text-center">
          <img src={big} alt={album.find(a => a.url === big)?.name} className="max-h-[60vh] rounded-xl shadow-2xl" />
          <div className="mt-3 flex justify-center gap-2"><a href={big} download={`${album.find(a => a.url === big)?.name ?? 'room'}.png`} className="btn-primary">Save photo</a><button onClick={() => setBig(null)} className="chip border-line bg-white">Close</button></div>
        </div>
      </div>}
      {room && (
        <div className="pointer-events-none absolute bottom-3 left-3 max-w-[min(26rem,calc(100%-9rem))] rounded-2xl bg-ink/80 p-3 text-white shadow-lg backdrop-blur">
          <div className="text-[10px] uppercase tracking-wider text-white/60">{plan.floors === 2 ? (room.floor === 0 ? 'Ground floor' : 'First floor') : plan.name}</div>
          <div className="font-serif text-xl leading-tight">{room.name}</div>
          <div className="text-xs text-white/70">{ftIn(room.w)} × {ftIn(room.d)} · {Math.round(room.w * room.d * 10.764)} sq.ft</div>
          {products.length > 0 && <ul className="mt-1.5 space-y-0.5 text-xs text-white/85">{products.map(({ c, p }) => <li key={c}><span className="text-white/55">{catName(c)}:</span> {p!.name}</li>)}</ul>}
        </div>
      )}
      {mode === 'walk' && (
        <div className="absolute bottom-3 right-3 grid grid-cols-3 gap-1" aria-label="Walk controls">
          <span />
          <button {...hold('fwd', 1)} className="grid h-11 w-11 place-items-center rounded-xl bg-white/90 shadow" aria-label="Walk forward"><ArrowUp size={18} /></button>
          <span />
          <button {...hold('turn', -1)} className="grid h-11 w-11 place-items-center rounded-xl bg-white/90 shadow" aria-label="Turn left"><ArrowLeft size={18} /></button>
          <button {...hold('fwd', -1)} className="grid h-11 w-11 place-items-center rounded-xl bg-white/90 shadow" aria-label="Walk back"><ArrowDown size={18} /></button>
          <button {...hold('turn', 1)} className="grid h-11 w-11 place-items-center rounded-xl bg-white/90 shadow" aria-label="Turn right"><ArrowRight size={18} /></button>
        </div>
      )}
      {mode === 'walk' && room?.type === 'stairs' && plan.floors === 2 && (
        <button onClick={() => setFloor(f => (f === 0 ? 1 : 0))} className="btn-primary absolute right-3 top-3 px-4 py-2 text-sm">{floor === 0 ? 'Go upstairs' : 'Go downstairs'}</button>
      )}
      {mode === 'walk' && !picking && <p className="pointer-events-none absolute right-3 top-14 hidden rounded-full bg-white/80 px-3 py-1 text-[11px] text-ink-2 md:block">W A S D or arrow keys · drag to look around</p>}
      {!picking && <p className="pointer-events-none absolute right-3 top-3 hidden max-w-[45%] items-center gap-1 rounded-full bg-ink/70 px-3 py-1 text-[11px] text-white xl:flex"><MousePointerClick size={12} className="shrink-0" />Click a fitting, floor or wall to change it</p>}
      {picking && <Picker plan={plan} design={design} budget={budget} g={picking.g} c={picking.c} onChange={onChange} close={() => setPicking(null)} />}
    </div>
  )
}
