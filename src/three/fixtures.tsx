// Low-poly fixture models. Local coords: floor at y=0, wall-mounted items have their back at z=0
// and face +z. Every visual "kind" in the catalogue has a distinct look here.
import { useMemo } from 'react'
import * as THREE from 'three'
import { RoundedBox } from '@react-three/drei'
import type { Visual } from '../lib/catalogue'

const isDark = (c: string) => new THREE.Color(c).getHSL({ h: 0, s: 0, l: 0 }).l < 0.3

export const Ceramic = ({ color }: { color: string }) => (
  <meshPhysicalMaterial color={color} roughness={isDark(color) ? 0.55 : 0.22} clearcoat={isDark(color) ? 0.1 : 0.7} clearcoatRoughness={0.15} />
)
export const Metal = ({ color }: { color: string }) => (
  <meshStandardMaterial color={color} metalness={1} roughness={isDark(color) ? 0.45 : 0.18} />
)
const Matte = ({ color, rough = 0.7 }: { color: string; rough?: number }) => <meshStandardMaterial color={color} roughness={rough} />

/* ---------------- Lofted shapes ---------------- */
// Smooth organic solids: stacked superellipse cross-sections (x/z) joined into one closed surface.
// n = 2 is an ellipse; higher n gets squarer (modern "soft square" sanitaryware).
type Sec = { y: number; w: number; d: number; z: number; n?: number }
const loftCache = new Map<string, THREE.BufferGeometry>()
function loft(secs: Sec[], seg = 64) {
  const key = JSON.stringify(secs)
  const hit = loftCache.get(key)
  if (hit) return hit
  const pos: number[] = [], idx: number[] = []
  for (const s of secs) {
    const e = 2 / (s.n ?? 2.6)
    for (let i = 0; i < seg; i++) {
      const t = (i / seg) * Math.PI * 2, c = Math.cos(t), sn = Math.sin(t)
      pos.push((s.w / 2) * Math.sign(c) * Math.abs(c) ** e, s.y, s.z + (s.d / 2) * Math.sign(sn) * Math.abs(sn) ** e)
    }
  }
  for (let r = 0; r < secs.length - 1; r++) for (let i = 0; i < seg; i++) {
    const a = r * seg + i, b = r * seg + ((i + 1) % seg), c = a + seg, d = b + seg
    idx.push(a, c, b, b, c, d)
  }
  const bot = pos.length / 3; pos.push(0, secs[0].y, secs[0].z)
  const top = bot + 1, last = secs[secs.length - 1]; pos.push(0, last.y, last.z)
  const L = (secs.length - 1) * seg
  for (let i = 0; i < seg; i++) {
    idx.push(bot, i, (i + 1) % seg)
    idx.push(top, L + ((i + 1) % seg), L + i)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  loftCache.set(key, g)
  return g
}
const Loft = ({ secs, children }: { secs: Sec[]; children: React.ReactNode }) => <mesh geometry={loft(secs)}>{children}</mesh>

// Rounded slab (seat, lid, tank lid): a loft with small fillets top and bottom.
function slab(y0: number, y1: number, w: number, d: number, z: number, n = 3.2, r = 0.006): Sec[] {
  return [
    { y: y0, w: w - 2 * r, d: d - 2 * r, z, n }, { y: y0 + r * 0.4, w: w - r * 0.6, d: d - r * 0.6, z, n },
    { y: y0 + r, w, d, z, n }, { y: y1 - r, w, d, z, n },
    { y: y1 - r * 0.4, w: w - r * 0.6, d: d - r * 0.6, z, n }, { y: y1, w: w - 2 * r, d: d - 2 * r, z, n },
  ]
}

/* ---------------- Toilet ---------------- */
// Seat + lid with a visible shadow gap and chrome hinges, sitting on a bowl rim at height y.
function SeatLid({ y, z, w, d, color, n = 3.2 }: { y: number; z: number; w: number; d: number; color: string; n?: number }) {
  return (
    <group>
      <Loft secs={slab(y + 0.003, y + 0.016, w - 0.004, d - 0.01, z + 0.005, n, 0.005)}><Ceramic color={color} /></Loft>
      <Loft secs={slab(y + 0.019, y + 0.045, w - 0.012, d - 0.024, z + 0.01, n, 0.01)}><Ceramic color={color} /></Loft>
      {[-1, 1].map(sx => (
        <mesh key={sx} position={[sx * 0.09, y + 0.022, z - d / 2 + 0.04]} rotation-z={Math.PI / 2}><cylinderGeometry args={[0.011, 0.011, 0.04, 16]} /><Metal color="#c9ccd0" /></mesh>
      ))}
    </group>
  )
}

export function Toilet({ v }: { v: Visual }) {
  const c = v.color
  if (v.kind === 'wallhung') return (
    <group>
      {/* pod-shaped bowl: tapered underside, crisp soft-square rim, back flush to the wall */}
      <Loft secs={[
        { y: 0.2, w: 0.18, d: 0.26, z: 0.2, n: 2.4 }, { y: 0.215, w: 0.25, d: 0.38, z: 0.235, n: 2.6 },
        { y: 0.25, w: 0.31, d: 0.48, z: 0.262, n: 2.8 }, { y: 0.3, w: 0.345, d: 0.53, z: 0.272, n: 3 },
        { y: 0.36, w: 0.358, d: 0.544, z: 0.276, n: 3.2 }, { y: 0.392, w: 0.36, d: 0.546, z: 0.276, n: 3.3 },
        { y: 0.398, w: 0.35, d: 0.536, z: 0.276, n: 3.3 },
      ]}><Ceramic color={c} /></Loft>
      <SeatLid y={0.398} z={0.28} w={0.356} d={0.53} color={c} />
      {/* concealed-cistern flush plate */}
      <RoundedBox args={[0.25, 0.165, 0.012]} radius={0.004} position={[0, 1.0, 0.006]}><Metal color={v.accent ?? '#c0c3c7'} /></RoundedBox>
      {[-1, 1].map(sx => <RoundedBox key={sx} args={[0.105, 0.135, 0.006]} radius={0.003} position={[sx * 0.058, 1.0, 0.014]}><Metal color={v.accent ?? '#c0c3c7'} /></RoundedBox>)}
    </group>
  )
  const smart = v.kind === 'smart'
  const base: Sec[] = [
    { y: 0, w: 0.25, d: 0.44, z: 0.37, n: 2.8 }, { y: 0.02, w: 0.24, d: 0.43, z: 0.37, n: 2.8 },
    { y: 0.15, w: 0.25, d: 0.47, z: 0.385, n: 2.8 }, { y: 0.26, w: 0.31, d: 0.58, z: 0.39, n: 3 },
    { y: 0.34, w: 0.355, d: 0.64, z: 0.385, n: 3.1 }, { y: 0.392, w: 0.365, d: 0.66, z: 0.385, n: 3.2 },
    { y: 0.398, w: 0.355, d: 0.65, z: 0.385, n: 3.2 },
  ]
  if (v.kind === 'onepiece' || smart) return (
    <group>
      <Loft secs={base}><Ceramic color={c} /></Loft>
      {/* integrated low tank rising from the back of the bowl */}
      <Loft secs={[
        { y: 0.3, w: 0.34, d: 0.2, z: 0.12, n: 4 }, { y: 0.45, w: 0.36, d: 0.21, z: 0.115, n: 4.5 },
        { y: smart ? 0.5 : 0.62, w: 0.36, d: 0.2, z: 0.11, n: 4.5 },
        { y: (smart ? 0.5 : 0.62) + 0.02, w: 0.345, d: 0.185, z: 0.11, n: 4.5 }, { y: (smart ? 0.5 : 0.62) + 0.026, w: 0.32, d: 0.165, z: 0.11, n: 4.5 },
      ]}><Ceramic color={c} /></Loft>
      <SeatLid y={0.398} z={0.45} w={0.36} d={0.5} color={c} />
      {!smart && <mesh position={[0, 0.648, 0.11]}><cylinderGeometry args={[0.024, 0.024, 0.008, 24]} /><Metal color="#c9ccd0" /></mesh>}
      {smart && <RoundedBox args={[0.035, 0.05, 0.14]} radius={0.01} position={[0.2, 0.42, 0.25]}><meshPhysicalMaterial color="#2a2c2f" roughness={0.2} clearcoat={1} /></RoundedBox>}
      {smart && <mesh position={[0, 0.05, 0.6]}><boxGeometry args={[0.16, 0.006, 0.01]} /><meshStandardMaterial color="#9fd3ff" emissive="#9fd3ff" emissiveIntensity={3} toneMapped={false} /></mesh>}
    </group>
  )
  // classic close-coupled two-piece: bowl on a pedestal + separate cistern with lid and button
  return (
    <group>
      <Loft secs={base}><Ceramic color={c} /></Loft>
      <SeatLid y={0.398} z={0.45} w={0.36} d={0.5} color={c} />
      <Loft secs={slab(0.4, 0.76, 0.4, 0.17, 0.1, 5, 0.02)}><Ceramic color={c} /></Loft>
      <Loft secs={slab(0.762, 0.79, 0.42, 0.19, 0.1, 5, 0.008)}><Ceramic color={c} /></Loft>
      <mesh position={[0, 0.794, 0.1]}><cylinderGeometry args={[0.026, 0.026, 0.008, 24]} /><Metal color="#c9ccd0" /></mesh>
    </group>
  )
}

/* ---------------- Faucet ---------------- */
export function Faucet({ v }: { v: Visual }) {
  if (v.kind === 'pillar') return (
    <group>
      <mesh position={[0, 0.02, 0]}><cylinderGeometry args={[0.024, 0.028, 0.04, 20]} /><Metal color={v.color} /></mesh>
      <mesh position={[0, 0.08, 0]}><cylinderGeometry args={[0.014, 0.014, 0.1, 16]} /><Metal color={v.color} /></mesh>
      <mesh position={[0, 0.12, 0.05]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.009, 0.009, 0.1, 12]} /><Metal color={v.color} /></mesh>
      <mesh position={[0, 0.145, 0]}><boxGeometry args={[0.07, 0.012, 0.012]} /><Metal color={v.color} /></mesh>
    </group>
  )
  return (
    <group>
      <mesh position={[0, 0.15, 0]}><cylinderGeometry args={[0.018, 0.024, 0.3, 24]} /><Metal color={v.color} /></mesh>
      <mesh position={[0, 0.3, 0.06]} rotation={[0, Math.PI / 2, 0]}><torusGeometry args={[0.06, 0.011, 12, 24, Math.PI]} /><Metal color={v.color} /></mesh>
      <mesh position={[0, 0.27, 0.12]}><cylinderGeometry args={[0.013, 0.011, 0.06, 16]} /><Metal color={v.color} /></mesh>
      <mesh position={[0, 0.25, -0.03]} rotation={[-0.4, 0, 0]}><boxGeometry args={[0.012, 0.012, 0.07]} /><Metal color={v.color} /></mesh>
    </group>
  )
}

/* ---------------- Basin bowls ---------------- */
function bowlGeometry() {
  const pts = [[0, 0], [0.1, 0], [0.17, 0.03], [0.205, 0.09], [0.21, 0.14], [0.19, 0.14], [0.18, 0.08], [0.12, 0.03], [0, 0.025]]
  return new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 48)
}

export function Bowl({ v }: { v: Visual }) {
  const geo = useMemo(bowlGeometry, [])
  if (v.kind === 'vessel-rect') return (
    <group>
      {/* soft-square vessel: flared walls, thin rim, recessed basin */}
      <Loft secs={[
        { y: 0, w: 0.44, d: 0.28, z: 0, n: 3.5 }, { y: 0.012, w: 0.47, d: 0.3, z: 0, n: 3.8 },
        { y: 0.09, w: 0.55, d: 0.36, z: 0, n: 4.5 }, { y: 0.13, w: 0.575, d: 0.375, z: 0, n: 5 }, { y: 0.135, w: 0.565, d: 0.365, z: 0, n: 5 },
      ]}><Ceramic color={v.color} /></Loft>
      <Loft secs={[{ y: 0.07, w: 0.44, d: 0.26, z: 0, n: 4 }, { y: 0.1, w: 0.5, d: 0.31, z: 0, n: 4.5 }, { y: 0.137, w: 0.53, d: 0.335, z: 0, n: 5 }]}>
        <meshPhysicalMaterial color={new THREE.Color(v.color).multiplyScalar(0.9).getStyle()} roughness={0.3} clearcoat={0.4} />
      </Loft>
    </group>
  )
  return <mesh geometry={geo}><meshPhysicalMaterial color={v.color} side={THREE.DoubleSide} roughness={isDark(v.color) ? 0.55 : 0.25} clearcoat={0.5} /></mesh>
}

/* ---------------- Vanity ---------------- */
export const VANITY_TOP = 0.85
const Lacquer = ({ color }: { color: string }) => (
  <meshPhysicalMaterial color={color} roughness={0.38} clearcoat={0.45} clearcoatRoughness={0.3} />
)
const Stone = ({ color }: { color: string }) => (
  <meshPhysicalMaterial color={color} roughness={0.28} clearcoat={0.6} clearcoatRoughness={0.2} />
)

// Handle-less drawer front: lacquered panel with a recessed finger-pull along its top edge.
function DrawerFront({ x, y, w, h, color }: { x: number; y: number; w: number; h: number; color: string }) {
  return (
    <group position={[x, y, 0.48]}>
      <RoundedBox args={[w, h, 0.019]} radius={0.003} smoothness={2} position={[0, 0, 0.0095]}><Lacquer color={color} /></RoundedBox>
      <mesh position={[0, h / 2 - 0.012, 0.0195]}><boxGeometry args={[w - 0.004, 0.012, 0.002]} /><meshStandardMaterial color="#0d0d0d" roughness={0.9} /></mesh>
    </group>
  )
}

export function Vanity({ v, width }: { v: Visual; width: number }) {
  const w = width
  const carcass = new THREE.Color(v.color).multiplyScalar(0.45).getStyle()
  if (v.kind === 'shelf') return (
    <group>
      <RoundedBox args={[w, 0.04, 0.46]} radius={0.004} position={[0, 0.83, 0.23]}><Lacquer color={v.color} /></RoundedBox>
      <RoundedBox args={[w - 0.06, 0.025, 0.4]} radius={0.003} position={[0, 0.4, 0.21]}><Lacquer color={v.color} /></RoundedBox>
      {[-1, 1].map(s => <RoundedBox key={s} args={[0.025, 0.46, 0.46]} radius={0.003} position={[s * (w / 2 - 0.0125), 0.61, 0.23]}><Lacquer color={v.color} /></RoundedBox>)}
      <RoundedBox args={[0.26, 0.09, 0.2]} radius={0.03} position={[0, 0.457, 0.2]}><meshStandardMaterial color="#efe9df" roughness={1} /></RoundedBox>
    </group>
  )
  if (v.kind === 'fluted') {
    const n = Math.floor(w / 0.04)
    return (
      <group>
        <mesh position={[0, 0.52, 0.25]}><boxGeometry args={[w, 0.6, 0.5]} /><Lacquer color={v.color} /></mesh>
        {Array.from({ length: n }, (_, i) => (
          <mesh key={i} position={[-w / 2 + 0.02 + i * (w - 0.04) / (n - 1), 0.52, 0.5]}><cylinderGeometry args={[0.017, 0.017, 0.58, 12]} /><Lacquer color={v.color} /></mesh>
        ))}
        <mesh position={[0, 0.52, 0.52]}><boxGeometry args={[0.004, 0.58, 0.01]} /><Metal color="#c9a55c" /></mesh>
        <RoundedBox args={[w + 0.02, 0.04, 0.53]} radius={0.006} position={[0, 0.83, 0.26]}><Stone color={v.accent ?? '#eee'} /></RoundedBox>
        {[-1, 1].map(s => <mesh key={s} position={[s * (w / 2 - 0.05), 0.11, 0.42]}><cylinderGeometry args={[0.012, 0.012, 0.22, 12]} /><Metal color="#c9a55c" /></mesh>)}
      </group>
    )
  }
  // floating: dark carcass, drawer fronts with 3 mm shadow gaps (two columns when wide), thick stone top
  const cols = w > 1.3 ? 2 : 1, gap = 0.003, y0 = 0.42, y1 = 0.808
  const cw = (w - gap * (cols + 1)) / cols, dh = (y1 - y0 - gap * 3) / 2
  return (
    <group>
      <mesh position={[0, (y0 + y1) / 2, 0.24]}><boxGeometry args={[w, y1 - y0, 0.48]} /><meshStandardMaterial color={carcass} roughness={0.8} /></mesh>
      {Array.from({ length: cols }, (_, ci) => [0, 1].map(ri => (
        <DrawerFront key={`${ci}-${ri}`} x={-w / 2 + gap + cw / 2 + ci * (cw + gap)} y={y0 + gap + dh / 2 + ri * (dh + gap)} w={cw} h={dh} color={v.color} />
      )))}
      <RoundedBox args={[w + 0.01, 0.042, 0.505]} radius={0.006} smoothness={3} position={[0, 0.829, 0.2525]}><Stone color={v.accent ?? '#eee'} /></RoundedBox>
    </group>
  )
}

/* ---------------- Mirror + towel rail (accessory set) ---------------- */
const mirrorMat = <meshStandardMaterial color="#cfd9dc" metalness={0.55} roughness={0.08} envMapIntensity={1.4} />

function archShape(w: number, h: number) {
  const s = new THREE.Shape(), r = w / 2
  s.moveTo(-r, 0); s.lineTo(r, 0); s.lineTo(r, h - r)
  s.absarc(0, h - r, r, 0, Math.PI, false)
  s.lineTo(-r, 0)
  return s
}

export function Mirror({ v }: { v: Visual }) {
  const arch = useMemo(() => [archShape(0.6, 0.95), archShape(0.66, 1.0)], [])
  if (v.kind === 'round-led') return (
    <group>
      <mesh position={[0, 0, 0.01]}><torusGeometry args={[0.36, 0.02, 12, 64]} /><meshStandardMaterial color="#fff4dc" emissive="#ffe8b8" emissiveIntensity={2.2} /></mesh>
      <mesh position={[0, 0, 0.025]}><circleGeometry args={[0.35, 64]} />{mirrorMat}</mesh>
      <mesh position={[0, 0, 0.02]}><torusGeometry args={[0.355, 0.008, 8, 64]} /><Metal color={v.color} /></mesh>
    </group>
  )
  if (v.kind === 'arch') return (
    <group position={[0, -0.48, 0]}>
      <mesh position={[0, -0.025, 0.01]}><shapeGeometry args={[arch[1]]} /><Metal color={v.color} /></mesh>
      <mesh position={[0, 0, 0.02]}><shapeGeometry args={[arch[0]]} />{mirrorMat}</mesh>
    </group>
  )
  if (v.kind === 'rect-led') return (
    <group>
      <mesh position={[0, 0, 0.01]}><boxGeometry args={[0.8, 0.7, 0.02]} /><meshStandardMaterial color="#fff6e2" emissive="#ffe9c2" emissiveIntensity={1.6} /></mesh>
      <mesh position={[0, 0, 0.022]}><planeGeometry args={[0.76, 0.66]} />{mirrorMat}</mesh>
    </group>
  )
  return (
    <group>
      <mesh position={[0, 0, 0.01]}><boxGeometry args={[0.62, 0.82, 0.015]} /><Metal color={v.color} /></mesh>
      <mesh position={[0, 0, 0.019]}><planeGeometry args={[0.6, 0.8]} />{mirrorMat}</mesh>
    </group>
  )
}

export function TowelRail({ v, towel = '#efe8dc' }: { v: Visual; towel?: string }) {
  return (
    <group>
      <mesh position={[0, 0, 0.07]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.01, 0.01, 0.6, 12]} /><Metal color={v.color} /></mesh>
      {[-1, 1].map(s => <mesh key={s} position={[s * 0.29, 0, 0.035]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.012, 0.012, 0.07, 12]} /><Metal color={v.color} /></mesh>)}
      <RoundedBox args={[0.44, 0.5, 0.03]} radius={0.012} position={[0, -0.22, 0.085]}><Matte color={towel} rough={1} /></RoundedBox>
      <RoundedBox args={[0.44, 0.22, 0.03]} radius={0.012} position={[0, -0.09, 0.055]}><Matte color={towel} rough={1} /></RoundedBox>
      {v.kind === 'rack' && [0.1, 0.14, 0.18, 0.22].map(z => (
        <mesh key={z} position={[0, 0.2, z]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.006, 0.006, 0.6, 8]} /><Metal color={v.color} /></mesh>
      ))}
      {v.kind === 'rack' && <RoundedBox args={[0.4, 0.06, 0.14]} radius={0.02} position={[0, 0.24, 0.16]}><Matte color="#e6ddd0" rough={1} /></RoundedBox>}
      {[0.42, 0.55].map(x => <mesh key={x} position={[x, 0.15, 0.03]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.012, 0.012, 0.06, 12]} /><Metal color={v.color} /></mesh>)}
    </group>
  )
}

/* ---------------- Shower (mounted on a wall at z=0) ---------------- */
export function Shower({ v }: { v: Visual }) {
  const c = v.color
  if (v.kind === 'basic') return (
    <group>
      <mesh position={[0, 1.45, 0.03]}><cylinderGeometry args={[0.012, 0.012, 0.9, 12]} /><Metal color={c} /></mesh>
      <mesh position={[0, 1.9, 0.12]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.012, 0.012, 0.2, 12]} /><Metal color={c} /></mesh>
      <mesh position={[0, 1.86, 0.24]} rotation={[0.5, 0, 0]}><coneGeometry args={[0.05, 0.08, 20, 1, true]} /><Metal color={c} /></mesh>
      <mesh position={[0, 1.0, 0.02]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.04, 0.04, 0.03, 20]} /><Metal color={c} /></mesh>
    </group>
  )
  const s = v.size ?? 0.2
  return (
    <group>
      <mesh position={[0, 2.15, (s / 2 + 0.25) / 2]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.01, 0.01, s / 2 + 0.25, 12]} /><Metal color={c} /></mesh>
      {v.kind === 'rain-square'
        ? <mesh position={[0, 2.13, s / 2 + 0.25]}><boxGeometry args={[s, 0.012, s]} /><Metal color={c} /></mesh>
        : <mesh position={[0, 2.13, s / 2 + 0.25]}><cylinderGeometry args={[s / 2, s / 2, 0.012, 48]} /><Metal color={c} /></mesh>}
      <RoundedBox args={[0.15, 0.15, 0.02]} radius={0.008} position={[0, 1.1, 0.01]}><Metal color={c} /></RoundedBox>
      <mesh position={[0, 1.1, 0.04]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.022, 0.022, 0.04, 16]} /><Metal color={c} /></mesh>
      <mesh position={[0.3, 1.35, 0.03]}><cylinderGeometry args={[0.01, 0.01, 0.65, 12]} /><Metal color={c} /></mesh>
      <mesh position={[0.3, 1.55, 0.06]} rotation={[0.2, 0, 0]}><cylinderGeometry args={[0.018, 0.012, 0.22, 16]} /><Metal color={c} /></mesh>
    </group>
  )
}

export function GlassPanel({ length, frame }: { length: number; frame: string }) {
  return (
    <group>
      <mesh position={[0, 1.0, length / 2]}><boxGeometry args={[0.01, 2.0, length]} /><meshPhysicalMaterial color="#e3f1f1" transparent opacity={0.22} roughness={0.05} metalness={0.1} /></mesh>
      <mesh position={[0, 1.0, length]}><boxGeometry args={[0.02, 2.0, 0.02]} /><Metal color={frame} /></mesh>
      <mesh position={[0, 2.0, length / 2]}><boxGeometry args={[0.02, 0.02, length]} /><Metal color={frame} /></mesh>
    </group>
  )
}

/* ---------------- Bathtub (length along z, centred on origin) ---------------- */
function tubGeometry() {
  const pts = [[0, 0.03], [0.3, 0.03], [0.37, 0.1], [0.41, 0.35], [0.43, 0.58], [0.45, 0.6], [0.41, 0.6], [0.38, 0.38], [0.33, 0.16], [0, 0.11]]
  return new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 64)
}

export function Bathtub({ v }: { v: Visual }) {
  const geo = useMemo(tubGeometry, [])
  const L = v.size ?? 1.5
  if (v.kind === 'oval') return (
    <mesh geometry={geo} scale={[0.88, 1, L / 0.9]}>
      <meshPhysicalMaterial color={v.color} side={THREE.DoubleSide} roughness={0.3} clearcoat={0.6} />
    </mesh>
  )
  return (
    <group>
      <mesh position={[0, 0.27, 0]}><boxGeometry args={[0.75, 0.54, L]} /><Ceramic color={v.color} /></mesh>
      <RoundedBox args={[0.58, 0.02, L - 0.2]} radius={0.008} position={[0, 0.545, 0.02]}><meshStandardMaterial color="#dfe3e4" roughness={0.25} /></RoundedBox>
    </group>
  )
}
