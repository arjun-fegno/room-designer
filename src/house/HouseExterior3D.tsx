import { useMemo } from 'react'
import { Canvas } from '@react-three/fiber'
import { Environment, Lightformer, OrbitControls, RoundedBox, SoftShadows } from '@react-three/drei'
import { EffectComposer, N8AO, SMAA, ToneMapping } from '@react-three/postprocessing'
import { ToneMappingMode } from 'postprocessing'
import * as THREE from 'three'
import { openings, setbacksFor } from './house'
import type { HousePlan, Opening, Plot } from './house'

// The finished house seen from outside, built from the same plan: walls with the plan's windows and doors,
// both floors, a Kerala-style sloped tiled roof, sunshades over windows, car porch, compound wall and garden.
const FT = 0.3048
const PL = 0.45 // plinth
const FH = 3.1 // floor to floor
const T = 0.2 // outer wall
const SILL = 0.9, LINTEL = 2.1
const WALL = '#f2ede3', ACCENT = '#c9b79c', TRIM = '#7a5a3c', GLASS = '#9fc0cf'

type Side = 'front' | 'back' | 'left' | 'right'
type Hole = { a: number; b: number; kind: 'window' | 'door' | 'open' | 'railing' | 'parapet' }

const Mat = ({ c, r = 0.85, m = 0 }: { c: string; r?: number; m?: number }) => <meshStandardMaterial color={c} roughness={r} metalness={m} />

function Block({ p, s, c, r, m }: { p: [number, number, number]; s: [number, number, number]; c: string; r?: number; m?: number }) {
  return <mesh position={p} castShadow receiveShadow><boxGeometry args={s} /><Mat c={c} r={r} m={m} /></mesh>
}

// Holes in one outside wall of one floor: windows and doors from the plan, open fronts for sit-out, porch and balcony.
function holesFor(plan: HousePlan, ops: Opening[], floor: 0 | 1, side: Side): Hole[] {
  const along = side === 'front' || side === 'back' ? 'x' : 'y'
  const line = side === 'front' ? 0 : side === 'back' ? plan.depth : side === 'left' ? 0 : plan.width
  const on = (o: Opening) => o.floor === floor && o.axis === along && Math.abs((along === 'x' ? o.y : o.x) - line) < 0.06
  const holes: Hole[] = []
  for (const o of ops.filter(on)) {
    const c = along === 'x' ? o.x : o.y
    if (o.kind === 'window') holes.push({ a: c - o.width / 2, b: c + o.width / 2, kind: 'window' })
    if (o.kind === 'door' || o.kind === 'entrance') holes.push({ a: c - o.width / 2, b: c + o.width / 2, kind: 'door' })
  }
  if (side === 'front') for (const r of plan.rooms.filter(r => r.floor === floor && r.y < 0.06)) {
    if (r.type === 'parking') holes.push({ a: r.x + 0.25, b: r.x + r.w - 0.25, kind: 'open' })
    if (r.type === 'sitout') holes.push({ a: r.x + 0.3, b: r.x + r.w - 0.3, kind: 'parapet' })
    if (r.type === 'balcony') holes.push({ a: r.x + 0.15, b: r.x + r.w - 0.15, kind: 'railing' })
  }
  // an open front replaces any window or door inside it
  const wide = holes.filter(h => h.kind === 'open' || h.kind === 'parapet' || h.kind === 'railing')
  return holes.filter(h => wide.includes(h) || !wide.some(w => h.a >= w.a - 0.01 && h.b <= w.b + 0.01)).sort((p, q) => p.a - q.a)
}

function Wall({ plan, ops, floor, side }: { plan: HousePlan; ops: Opening[]; floor: 0 | 1; side: Side }) {
  const along = side === 'front' || side === 'back'
  const len = along ? plan.width : plan.depth
  const holes = holesFor(plan, ops, floor, side)
  const y0 = PL + floor * FH
  // place a piece running from a to b along the wall, between heights h0 and h1
  const put = (a: number, b: number, h0: number, h1: number, key: string, c = WALL) => {
    if (b - a < 0.01 || h1 - h0 < 0.01) return null
    const mid = (a + b) / 2, l = b - a, h = h1 - h0
    const pos: [number, number, number] = along
      ? [mid - plan.width / 2, y0 + h0 + h / 2, side === 'front' ? plan.depth / 2 - T / 2 : -plan.depth / 2 + T / 2]
      : [side === 'left' ? -plan.width / 2 + T / 2 : plan.width / 2 - T / 2, y0 + h0 + h / 2, plan.depth / 2 - mid]
    return <Block key={key} p={pos} s={along ? [l, h, T] : [T, h, l]} c={c} />
  }
  const out: (React.ReactElement | null)[] = []
  let at = 0
  holes.forEach((h, i) => {
    out.push(put(at, h.a, 0, FH, `w${i}`))
    if (h.kind === 'window') { out.push(put(h.a, h.b, 0, SILL, `s${i}`), put(h.a, h.b, LINTEL, FH, `l${i}`)) }
    if (h.kind === 'door') out.push(put(h.a, h.b, LINTEL, FH, `l${i}`))
    if (h.kind === 'open' || h.kind === 'parapet' || h.kind === 'railing') out.push(put(h.a, h.b, 2.75, FH, `b${i}`, ACCENT))
    if (h.kind === 'parapet') out.push(put(h.a, h.b, 0, 0.5, `p${i}`, ACCENT))
    at = h.b
  })
  out.push(put(at, len, 0, FH, 'end'))
  return <group>{out}{holes.map((h, i) => <Fill key={i} h={h} plan={plan} side={side} y0={y0} />)}</group>
}

// What sits in each hole: glazed window with a sunshade, a wooden door, glass balcony railing.
function Fill({ h, plan, side, y0 }: { h: Hole; plan: HousePlan; side: Side; y0: number }) {
  const along = side === 'front' || side === 'back'
  const mid = (h.a + h.b) / 2, w = h.b - h.a
  const out = side === 'front' || side === 'right' ? 1 : -1 // outward direction
  const base: [number, number, number] = along
    ? [mid - plan.width / 2, 0, (side === 'front' ? plan.depth / 2 : -plan.depth / 2) - out * T * 0.4]
    : [(side === 'left' ? -plan.width / 2 : plan.width / 2) - out * T * 0.4, 0, plan.depth / 2 - mid]
  const rot = along ? 0 : Math.PI / 2
  const sOut = out * (along ? 1 : 1)
  return (
    <group position={[base[0], y0, base[2]]} rotation-y={rot}>
      {h.kind === 'window' && <>
        <mesh position={[0, (SILL + LINTEL) / 2, 0]}><planeGeometry args={[w - 0.08, LINTEL - SILL - 0.08]} /><meshPhysicalMaterial color={GLASS} roughness={0.08} metalness={0.2} transparent opacity={0.55} side={THREE.DoubleSide} /></mesh>
        {[-w / 2 + 0.03, 0, w / 2 - 0.03].map(x => <Block key={x} p={[x, (SILL + LINTEL) / 2, 0]} s={[0.05, LINTEL - SILL, 0.08]} c={TRIM} r={0.5} />)}
        {[SILL + 0.02, LINTEL - 0.02].map(y => <Block key={y} p={[0, y, 0]} s={[w, 0.05, 0.08]} c={TRIM} r={0.5} />)}
        <Block p={[0, LINTEL + 0.12, sOut * 0.28]} s={[w + 0.4, 0.07, 0.6]} c={ACCENT} />
      </>}
      {h.kind === 'door' && <Block p={[0, LINTEL / 2, 0]} s={[w - 0.04, LINTEL, 0.06]} c={TRIM} r={0.55} />}
      {h.kind === 'railing' && <>
        <mesh position={[0, 0.55, sOut * 0.05]}><planeGeometry args={[w, 1]} /><meshPhysicalMaterial color="#cfe0e6" roughness={0.05} transparent opacity={0.35} side={THREE.DoubleSide} /></mesh>
        <Block p={[0, 1.07, sOut * 0.05]} s={[w, 0.05, 0.06]} c="#a9aeb2" m={0.8} r={0.3} />
      </>}
    </group>
  )
}

// Kerala-style hip roof with tiles, wide eaves all round.
function Roof({ w, d, y }: { w: number; d: number; y: number }) {
  const geo = useMemo(() => {
    const o = 0.75, W = w / 2 + o, D = d / 2 + o, h = Math.min(w, d) * 0.3, r = Math.max(0, (Math.max(w, d) - Math.min(w, d)) / 2)
    const ridge = w >= d ? [[-r, h, 0], [r, h, 0]] : [[0, h, -r], [0, h, r]]
    const [a, b, c, e] = [[-W, 0, D], [W, 0, D], [W, 0, -D], [-W, 0, -D]]
    const [r1, r2] = ridge
    const tris = w >= d
      ? [a, b, r2, a, r2, r1, c, e, r1, c, r1, r2, b, c, r2, e, a, r1]
      : [b, c, r1, b, r1, r2, e, a, r2, e, r2, r1, a, b, r2, c, e, r1]
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(tris.flat(), 3))
    g.computeVertexNormals()
    return g
  }, [w, d])
  return (
    <group position={[0, y, 0]}>
      <mesh geometry={geo} castShadow receiveShadow><meshStandardMaterial color="#9b4a32" roughness={0.75} side={THREE.DoubleSide} flatShading /></mesh>
      <Block p={[0, -0.08, 0]} s={[w + 1.5, 0.16, d + 1.5]} c="#efe9de" />
    </group>
  )
}

function Tree({ p, s = 1 }: { p: [number, number, number]; s?: number }) {
  return (
    <group position={p} scale={s}>
      <mesh position={[0, 1.4, 0]} castShadow><cylinderGeometry args={[0.12, 0.16, 2.8, 10]} /><Mat c="#6b4f36" /></mesh>
      <mesh position={[0, 3.3, 0]} castShadow><sphereGeometry args={[1.3, 18, 14]} /><Mat c="#4f7a3a" /></mesh>
      <mesh position={[0.6, 2.9, 0.3]} castShadow><sphereGeometry args={[0.9, 16, 12]} /><Mat c="#5b8a42" /></mesh>
    </group>
  )
}

export default function HouseExterior3D({ plan, plot }: { plan: HousePlan; plot: Plot }) {
  const ops = useMemo(() => openings(plan), [plan])
  const sb = setbacksFor(plot)
  const pw = plot.widthFt * FT, pd = plot.depthFt * FT
  // the plot around the house: the house sits behind the front setback, centred across the plot
  const front = plan.depth / 2 + sb.front, back = front - pd
  const top = PL + plan.floors * FH
  const parking = plan.rooms.find(r => r.type === 'parking')
  const gateX = parking ? parking.x + parking.w / 2 - plan.width / 2 : -pw / 4
  const span = Math.max(pw, pd, top * 2)
  return (
    <Canvas shadows="soft" flat dpr={[1, 1.75]} gl={{ antialias: false }} camera={{ position: [-span * 0.75, top * 1.1 + 2, front + span * 0.9], fov: 40 }}>
      <color attach="background" args={['#cfe2ec']} />
      <fog attach="fog" args={['#cfe2ec', span * 2.5, span * 6]} />
      <SoftShadows size={20} samples={12} focus={0.7} />
      <hemisphereLight args={['#e8f3ff', '#7d8a5c', 0.55]} />
      <directionalLight position={[-span * 0.8, span * 1.4, span]} intensity={2.2} color="#fff3dd" castShadow shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-span} shadow-camera-right={span} shadow-camera-top={span} shadow-camera-bottom={-span} shadow-camera-far={span * 5} />
      <Environment resolution={128} frames={1} environmentIntensity={0.6}>
        <Lightformer form="rect" intensity={1.2} color="#eaf4ff" position={[0, 8, 0]} rotation-x={Math.PI / 2} scale={[20, 20, 1]} />
        <Lightformer form="rect" intensity={0.8} color="#fff1d8" position={[-8, 4, 6]} rotation-y={-Math.PI / 4} scale={[8, 5, 1]} />
      </Environment>

      {/* ground: lawn, the plot, driveway and the path to the sit-out */}
      <mesh rotation-x={-Math.PI / 2} position-y={-0.02} receiveShadow><planeGeometry args={[span * 8, span * 8]} /><Mat c="#86a05f" r={1} /></mesh>
      <mesh rotation-x={-Math.PI / 2} position={[gateX, 0.005, (front + plan.depth / 2) / 2]} receiveShadow><planeGeometry args={[parking ? Math.min(3, parking.w) : 2, sb.front + 0.1]} /><Mat c="#b9b3a8" r={0.9} /></mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.004, front + 4]} receiveShadow><planeGeometry args={[span * 3, 6]} /><Mat c="#4a4d50" r={0.95} /></mesh>

      {/* compound wall with a gate opening at the driveway */}
      {[[pw / 2, back, pw / 2, front], [-pw / 2, back, -pw / 2, front], [-pw / 2, back, pw / 2, back]].map(([x1, z1, x2, z2], i) => (
        <Block key={i} p={[(x1 + x2) / 2, 0.6, (z1 + z2) / 2]} s={[Math.abs(x2 - x1) + 0.2, 1.2, Math.abs(z2 - z1) + 0.2]} c="#e6dfd2" />
      ))}
      {[[-pw / 2, gateX - 1.8], [gateX + 1.8, pw / 2]].map(([a, b], i) => b - a > 0.1 && <Block key={i} p={[(a + b) / 2, 0.6, front]} s={[b - a, 1.2, 0.2]} c="#e6dfd2" />)}
      {[gateX - 1.8, gateX + 1.8].map(x => <Block key={x} p={[x, 0.75, front]} s={[0.35, 1.5, 0.35]} c={ACCENT} />)}

      {/* the house */}
      <group position={[0, 0, 0]}>
        <Block p={[0, PL / 2, 0]} s={[plan.width + 0.3, PL, plan.depth + 0.3]} c="#9c958a" />
        {([0, 1] as const).slice(0, plan.floors).map(f => (
          <group key={f}>
            {(['front', 'back', 'left', 'right'] as Side[]).map(s => <Wall key={s} plan={plan} ops={ops} floor={f} side={s} />)}
            <Block p={[0, PL + f * FH + 0.02, 0]} s={[plan.width - 0.05, 0.04, plan.depth - 0.05]} c="#3c3a37" />
            {f === 1 && <Block p={[0, PL + FH, 0]} s={[plan.width + 0.5, 0.18, plan.depth + 0.5]} c={WALL} />}
          </group>
        ))}
        {parking && <group position={[parking.x + parking.w / 2 - plan.width / 2, PL, plan.depth / 2 - parking.d / 2 - 0.3]}>
          <RoundedBox args={[Math.min(1.8, parking.w * 0.7), 0.65, Math.min(4.1, parking.d * 0.8)]} radius={0.18} position={[0, 0.5, 0]} castShadow><Mat c="#8c1d18" r={0.3} m={0.4} /></RoundedBox>
          <RoundedBox args={[Math.min(1.6, parking.w * 0.62), 0.5, Math.min(2.2, parking.d * 0.45)]} radius={0.15} position={[0, 1.05, -0.2]} castShadow><Mat c="#253038" r={0.15} m={0.5} /></RoundedBox>
        </group>}
        <Block p={[0, PL * 0.5, plan.depth / 2 + 0.35]} s={[1.4, PL * 0.5, 0.5]} c="#9c958a" />
        <Roof w={plan.width} d={plan.depth} y={top + 0.02} />
      </group>

      <Tree p={[pw / 2 - 1.5, 0, front - 1.2]} s={0.9} />
      <Tree p={[-pw / 2 + 1.3, 0, back + 1.5]} s={1.1} />
      <Tree p={[pw / 2 - 1.2, 0, back + 1.2]} s={0.8} />

      <OrbitControls makeDefault target={[0, top / 2, 0]} enablePan={false} minDistance={6} maxDistance={span * 3} maxPolarAngle={1.5} />
      <EffectComposer multisampling={0}>
        <N8AO aoRadius={0.8} intensity={1.6} distanceFalloff={0.8} halfRes />
        <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
        <SMAA />
      </EffectComposer>
    </Canvas>
  )
}
