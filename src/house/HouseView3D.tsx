import { Suspense, createContext, useContext, useMemo, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Environment, Lightformer, OrbitControls, RoundedBox, SoftShadows, useGLTF } from '@react-three/drei'
import { EffectComposer, N8AO, SMAA, ToneMapping } from '@react-three/postprocessing'
import { ToneMappingMode } from 'postprocessing'
import { Bowl, Faucet, Shower, Toilet } from '../three/fixtures'
import * as THREE from 'three'
import { EXISTING, byId } from '../lib/catalogue'
import type { Category, Visual } from '../lib/catalogue'
import { herringboneFor, tiledFor } from '../three/textures'
import { TILE_OPTS, forRoom, groupOf, optFor } from './house'
import type { Group, HouseDesign, HousePlan, HouseRoom } from './house'
import { ROOM_FILL } from './PlanSvg'

// In the walkthrough, clicking a product opens the picker for it; elsewhere products are not clickable.
export const PickContext = createContext<((g: Group, c: Category, room?: string) => void) | null>(null)
export function Pick({ g, c, room, children }: { g: Group; c: Category; room?: string; children: React.ReactNode }) {
  const pick = useContext(PickContext)
  if (!pick) return <>{children}</>
  // a fitting (with its room) keeps the click; a floor or wall lets it go on to its room too, which zooms in
  return <group onClick={e => { if (room) e.stopPropagation(); if (e.delta < 4) pick(g, c, room) }} onPointerOver={e => { e.stopPropagation(); document.body.style.cursor = 'pointer' }} onPointerOut={() => (document.body.style.cursor = '')}>{children}</group>
}

// An invisible, clickable box around thin products (taps) so they are easy to click.
const HitBox = ({ p, s }: { p: [number, number, number]; s: [number, number, number] }) => (
  <mesh position={p}><boxGeometry args={s} /><meshBasicMaterial transparent opacity={0} depthWrite={false} /></mesh>
)

const WALL_H = 1.5 // cut-away "dollhouse" walls, low enough to see into every room from above
const T = 0.12
const PAINT = '#f2ede4'

const vis = (id?: string): Visual | undefined => (id ? byId(id)?.visual : undefined)

// flat: no bump relief. Seen from far above at a slant, the relief shimmers as dark blinking patches, so the top view leaves it out.
// pattern: diagonal turns the tiles 45 degrees, herringbone lays planks cut from the tile; grout recolours the joints
export function Tiled({ v: v0, w, h, fallback, flat, pattern, grout }: { v?: Visual; w: number; h: number; fallback: string; flat?: boolean; pattern?: string; grout?: string }) {
  const v = useMemo(() => (v0 && grout ? { ...v0, accent: grout } : v0), [v0, grout])
  const map = useMemo(() => {
    if (!v) return null
    if (pattern === 'herringbone') return herringboneFor(v, w, h)
    const t = tiledFor(v, w, h)
    if (pattern === 'diagonal') { t.center.set(0.5, 0.5); t.rotation = Math.PI / 4; (t.userData.relief as THREE.Texture | undefined)?.center.set(0.5, 0.5); if (t.userData.relief) (t.userData.relief as THREE.Texture).rotation = Math.PI / 4 }
    return t
  }, [v, w, h, pattern])
  return <meshStandardMaterial map={map} bumpMap={flat ? null : map?.userData.relief} bumpScale={0.6} color={map ? '#ffffff' : fallback} roughness={0.55} />
}

function Box({ p, s, c, r = 0.6, m = 0 }: { p: [number, number, number]; s: [number, number, number]; c: string; r?: number; m?: number }) {
  return <RoundedBox args={s} radius={Math.min(0.04, ...s.map(v => v / 2.2))} smoothness={3} position={p} castShadow receiveShadow><meshStandardMaterial color={c} roughness={r} metalness={m} /></RoundedBox>
}

// Room name as a pill drawn into a texture (kept inside the 3D scene: no extra DOM to clean up on leaving).
function Label({ text, active, onClick }: { text: string; active: boolean; onClick: () => void }) {
  const tex = useMemo(() => {
    const c = document.createElement('canvas'); c.width = 512; c.height = 128
    const x = c.getContext('2d')!
    x.font = '600 52px system-ui, sans-serif'
    const w = Math.min(500, x.measureText(text).width + 70)
    x.fillStyle = active ? '#b08d57' : 'rgba(255,255,255,0.94)'
    x.beginPath(); x.roundRect((512 - w) / 2, 14, w, 100, 50); x.fill()
    x.fillStyle = active ? '#ffffff' : '#1c2321'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, 256, 66)
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t
  }, [text, active])
  return (
    <sprite position={[0, WALL_H + 0.35, 0]} scale={[0.17, 0.0425, 1]} renderOrder={10}
      onClick={e => { e.stopPropagation(); onClick() }} onPointerOver={() => (document.body.style.cursor = 'pointer')} onPointerOut={() => (document.body.style.cursor = '')}>
      <spriteMaterial map={tex} depthTest={false} transparent sizeAttenuation={false} />
    </sprite>
  )
}


// Simple furniture so each room reads at a glance; bathroom and kitchen fittings take the chosen products' colours.
// a tap finish the customer chose (chrome, matte black, gold) over the product's own colour
const finished = (v: Visual | undefined, f?: string) => (v && f && f in TILE_OPTS.tap ? { ...v, color: TILE_OPTS.tap[f as keyof typeof TILE_OPTS.tap].hex } : v)
export function Furniture({ r, design }: { r: HouseRoom; design: HouseDesign }) {
  const tapFinish = optFor(design, 'tap', r)
  // place against the inside face of the walls, not the room's edge: the walls are up to 0.12 m thick inside the room,
  // and furniture set at the edge sat inside the wall, its back flickering through the outer face as dark patches
  const w = r.w - 0.26, d = r.d - 0.26
  const m = Math.min(w, d)
  switch (r.type) {
    case 'bedroom': {
      const bw = Math.min(1.8, w - 0.6), bd = Math.min(2.0, d - 0.6)
      return <group position={[0, 0, -d / 2 + bd / 2 + 0.15]}>
        <Box p={[0, 0.22, 0]} s={[bw, 0.44, bd]} c="#d9cfbf" />
        <Box p={[0, 0.5, 0.15]} s={[bw - 0.08, 0.12, bd - 0.5]} c="#8a9a8c" />
        <Box p={[0, 0.55, -bd / 2 + 0.25]} s={[bw - 0.3, 0.14, 0.32]} c="#fbf8f2" />
        <Box p={[0, 0.65, -bd / 2 - 0.02]} s={[bw + 0.1, 0.9, 0.08]} c="#7a5c43" />
      </group>
    }
    case 'living':
      return <group>
        <Box p={[0, 0.25, -d / 2 + 0.55]} s={[Math.min(2.4, w - 0.8), 0.5, 0.85]} c="#7d8a86" />
        <Box p={[0, 0.03, 0.1]} s={[Math.min(2.2, w - 1), 0.02, Math.min(1.6, d - 1.6)]} c="#c9b89a" />
        <Box p={[0, 0.22, 0.1]} s={[0.9, 0.06, 0.5]} c="#5b4636" />
        <Box p={[0, 0.5, d / 2 - 0.15]} s={[1.6, 0.9, 0.12]} c="#2b2b2b" />
      </group>
    case 'dining':
      return <group>
        <Box p={[0, 0.74, 0]} s={[Math.min(1.6, w - 1.2), 0.05, 0.9]} c="#6e5139" />
        <Box p={[0, 0.37, 0]} s={[0.12, 0.72, 0.12]} c="#6e5139" />
        {[-0.45, 0.45].flatMap(x => [-0.65, 0.65].map(z => <Box key={`${x}${z}`} p={[x, 0.45, z]} s={[0.42, 0.9, 0.42]} c="#d8cdbb" />))}
      </group>
    case 'kitchen': {
      const tap = finished(vis(design.kitchen?.kitchenFaucet) ?? (tapFinish ? { kind: 'tall', color: '#c9ccd0' } : undefined), tapFinish)
      return <group>
        {/* the kitchen units are furniture now: moved, turned and priced like any other piece */}
      </group>
    }
    case 'bath': {
      // the bathroom studio's product models: each toilet, basin, tap and shower keeps its own shape and finish
      const wc = vis(design.bath?.toilet) ?? EXISTING.toilet!, basin = vis(design.bath?.basin) ?? EXISTING.basin!
      const tap = finished(vis(design.bath?.faucet) ?? EXISTING.faucet!, tapFinish)!, shower = vis(design.bath?.shower) ?? EXISTING.shower!
      const back = -d / 2 + T / 2
      const pedestal = basin.kind === 'pedestal'
      return <group>
        <Pick g="bath" c="toilet" room={r.id}><group position={[-w / 2 + 0.5, 0, back]}><Suspense fallback={<Toilet key={design.bath?.toilet} v={wc} />}><Real url="models/bath/toilet.glb" z={0.27} /></Suspense></group></Pick>
        <group position={[w / 2 - 0.45, 0, back]}>
          {/* real counter basin with its taps, and a mirror cabinet above (from the 3ds Max bathroom) */}
          <Pick g="bath" c="basin" room={r.id}><Suspense fallback={<group position={[0, 0.83, 0.26]}><Bowl key={design.bath?.basin} v={basin} /></group>}><Real url="models/bath/basin.glb" y={0.62} z={0.23} rot={-Math.PI / 2} /></Suspense></Pick>
          <Pick g="bath" c="faucet" room={r.id}><HitBox p={[0, 1.0, 0.1]} s={[0.16, 0.34, 0.24]} /></Pick>
          <Suspense fallback={null}><Real url="models/bath/mirror.glb" y={1.1} z={0.1} rot={-Math.PI / 2} /></Suspense>
        </group>
        <Pick g="bath" c="shower" room={r.id}><group position={[0, 0, back]}><Suspense fallback={<group scale={[1, 0.72, 1]}><Shower key={design.bath?.shower} v={shower} /></group>}><Real url="models/bath/shower.glb" y={0.55} z={0.3} rot={-Math.PI / 2} /></Suspense></group></Pick>
        <mesh rotation-x={-Math.PI / 2} position={[0, 0.006, -d / 2 + 0.6]}><planeGeometry args={[Math.min(1, m - 0.3), 0.9]} /><meshStandardMaterial color="#1f2322" transparent opacity={0.12} /></mesh>
      </group>
    }
    case 'sitout':
      return <group>{[-0.5, 0.5].map(x => <Box key={x} p={[x, 0.4, 0]} s={[0.55, 0.8, 0.55]} c="#8b6b4e" />)}</group>
    case 'work':
      return <Box p={[w / 2 - 0.4, 0.45, -d / 2 + 0.35]} s={[0.6, 0.9, 0.6]} c="#f4f4f2" />
    case 'parking': {
      const cw = Math.min(1.8, w * 0.7), cd = Math.min(4.2, d * 0.85)
      return <group>
        <Box p={[0, 0.45, 0]} s={[cw, 0.6, cd]} c="#8c1d18" r={0.35} m={0.3} />
        <Box p={[0, 0.95, -cd * 0.05]} s={[cw * 0.85, 0.45, cd * 0.5]} c="#2a3238" r={0.2} m={0.4} />
      </group>
    }
    case 'pooja':
      return <group><Box p={[0, 0.45, -d / 2 + 0.3]} s={[Math.min(1.1, w * 0.6), 0.9, 0.4]} c="#a77b4a" /><Box p={[0, 1.0, -d / 2 + 0.25]} s={[0.25, 0.25, 0.1]} c="#c9a55c" m={0.6} r={0.3} /></group>
    case 'stairs': { // a straight flight rising towards the back
      const n = 12, sd = (d - 0.2) / n, rise = WALL_H / n
      return <group>{Array.from({ length: n }, (_, i) => <Box key={i} p={[0, rise * (i + 0.5), d / 2 - 0.1 - sd * (i + 0.5)]} s={[w - 0.35, rise, sd]} c="#d8d0c3" />)}</group>
    }
    case 'upper':
      return <group><Box p={[0, 0.25, -d / 2 + 0.55]} s={[Math.min(2, w - 0.6), 0.5, 0.8]} c="#7d8a86" /><Box p={[0, 0.2, 0.2]} s={[0.8, 0.06, 0.45]} c="#5b4636" /></group>
    case 'balcony':
      return <group>{[0.3, 0.6].map(k => <Box key={k} p={[(k - 0.45) * w, 0.4, 0]} s={[0.5, 0.8, 0.5]} c="#c9b89a" />)}</group>
    default:
      return null
  }
}

function Room({ r, plan, design: all, selected, onPick }: { r: HouseRoom; plan: HousePlan; design: HouseDesign; selected: boolean; onPick: (id: string) => void }) {
  const design = forRoom(all, r)
  const g = groupOf(r.type)
  const floor = vis(design[g]?.floorTile)
  const wall = g === 'bath' || g === 'kitchen' ? vis(design[g]?.wallTile) : undefined
  const cx = r.x + r.w / 2 - plan.width / 2, cz = plan.depth / 2 - (r.y + r.d / 2)
  const wallH = r.type === 'balcony' || r.type === 'terrace' ? 0.9 : WALL_H // open-air: a parapet, not walls
  // each room's walls sit just inside its own outline, so two rooms never draw a wall in the same place (no flicker)
  const walls: [number, number, number, number][] = [ // x, z, length, rotation
    [0, -r.d / 2 + T / 2, r.w, 0], [0, r.d / 2 - T / 2, r.w, 0], [-r.w / 2 + T / 2, 0, r.d - 2 * T, Math.PI / 2], [r.w / 2 - T / 2, 0, r.d - 2 * T, Math.PI / 2],
  ]
  return (
    <group position={[cx, 0, cz]}>
      <mesh rotation-x={-Math.PI / 2} receiveShadow onClick={e => { e.stopPropagation(); onPick(r.id) }}
        onPointerOver={() => (document.body.style.cursor = 'pointer')} onPointerOut={() => (document.body.style.cursor = '')}>
        <planeGeometry args={[r.w, r.d]} />
        <Tiled v={floor} w={r.w} h={r.d} fallback={ROOM_FILL[r.type]} />
      </mesh>
      {selected && <mesh rotation-x={-Math.PI / 2} position-y={0.012}><planeGeometry args={[r.w - 2 * T, r.d - 2 * T]} /><meshBasicMaterial color="#b08d57" transparent opacity={0.18} polygonOffset polygonOffsetFactor={-2} /></mesh>}
      {walls.map(([x, z, len, rot], i) => (
        <mesh key={i} position={[x, wallH / 2, z]} rotation-y={rot} castShadow receiveShadow>
          <boxGeometry args={[len, wallH, T]} />
          <Tiled v={wall} w={len} h={WALL_H} fallback={PAINT} />
        </mesh>
      ))}
      <Furniture r={r} design={design} />
      <Label text={r.name} active={selected} onClick={() => onPick(r.id)} />
    </group>
  )
}

// Glides the camera to the picked room, or back to the whole-house view.
function Rig({ plan, selected }: { plan: HousePlan; selected: string | null }) {
  const { camera, controls } = useThree() as unknown as { camera: THREE.PerspectiveCamera; controls: { target: THREE.Vector3; update(): void } | null }
  const goal = useRef({ pos: new THREE.Vector3(), target: new THREE.Vector3(), t: 0 })
  const key = useRef<string | null | undefined>(undefined)
  const span = Math.max(plan.width, plan.depth)
  if (key.current !== selected) {
    key.current = selected
    const r = plan.rooms.find(x => x.id === selected)
    if (r) {
      const c = new THREE.Vector3(r.x + r.w / 2 - plan.width / 2, 0, plan.depth / 2 - (r.y + r.d / 2))
      const k = Math.max(r.w, r.d)
      goal.current = { pos: c.clone().add(new THREE.Vector3(0, k * 1.35 + 1.5, k * 1.05 + 1)), target: c, t: 0 }
    } else goal.current = { pos: new THREE.Vector3(0, span * 1.15, span * 1.2), target: new THREE.Vector3(0, 0, span * 0.08), t: 0 }
  }
  useFrame((_, dt) => {
    const g = goal.current
    if (g.t >= 1 || !controls) return
    g.t = Math.min(1, g.t + dt * 1.6)
    camera.position.lerp(g.pos, 0.12)
    controls.target.lerp(g.target, 0.12)
    controls.update()
  })
  return null
}

export default function HouseView3D({ plan, floor = 0, design, selected, onPick, onProduct }: { plan: HousePlan; floor?: 0 | 1; design: HouseDesign; selected: string | null; onPick: (id: string | null) => void; onProduct?: (g: Group, c: Category, room?: string) => void }) {
  const span = Math.max(plan.width, plan.depth)
  return (
    <Canvas shadows="soft" flat dpr={[1, 1.75]} gl={{ antialias: false }} camera={{ position: [0, span * 1.15, span * 1.2], fov: 45 }} onPointerMissed={() => onPick(null)}>
      <color attach="background" args={['#e9e4da']} />
      <SoftShadows size={18} samples={12} focus={0.6} />
      <hemisphereLight args={['#fffaf0', '#a89f90', 0.55]} />
      <Environment resolution={128} frames={1} environmentIntensity={0.7}>
        <Lightformer form="rect" intensity={1.4} color="#fff6e8" position={[0, 6, 0]} rotation-x={Math.PI / 2} scale={[12, 12, 1]} />
        <Lightformer form="rect" intensity={0.8} color="#ffe2b8" position={[-6, 3, 2]} rotation-y={Math.PI / 2} scale={[6, 4, 1]} />
        <Lightformer form="rect" intensity={0.5} color="#eef2f5" position={[6, 3, -2]} rotation-y={-Math.PI / 2} scale={[6, 4, 1]} />
      </Environment>
      <directionalLight position={[span * 0.6, span * 1.2, span * 0.4]} intensity={1.6} castShadow shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-span} shadow-camera-right={span} shadow-camera-top={span} shadow-camera-bottom={-span} />
      <mesh rotation-x={-Math.PI / 2} position-y={-0.08} receiveShadow><planeGeometry args={[span * 4, span * 4]} /><meshStandardMaterial color="#9fb08a" roughness={1} /></mesh>
      <mesh position={[0, -0.05, 0]} receiveShadow><boxGeometry args={[plan.width + 0.6, 0.06, plan.depth + 0.6]} /><meshStandardMaterial color="#d6cfc2" /></mesh>
      <PickContext.Provider value={onProduct ?? null}>
        {plan.rooms.filter(r => r.floor === floor).map(r => <Room key={r.id} r={r} plan={plan} design={design} selected={selected === r.id} onPick={onPick} />)}
      </PickContext.Provider>
      <OrbitControls makeDefault enablePan={false} minDistance={2.5} maxDistance={span * 2.2} maxPolarAngle={1.35} />
      <Rig plan={plan} selected={selected} />
      <EffectComposer multisampling={0}>
        <N8AO aoRadius={0.5} intensity={2} distanceFalloff={0.6} halfRes />
        <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
        <SMAA />
      </EffectComposer>
    </Canvas>
  )
}

// Real fittings modelled in 3ds Max (cut from the TileIt bathroom), shown in place of the drawn simple shapes
function Real({ url, y = 0, z = 0, rot = 0 }: { url: string; y?: number; z?: number; rot?: number }) {
  const { scene } = useGLTF(url)
  const obj = useMemo(() => { const o = scene.clone(); o.traverse(c => { if ((c as THREE.Mesh).isMesh) { c.castShadow = true; c.receiveShadow = true } }); return o }, [scene])
  return <primitive object={obj} position={[0, y, z]} rotation-y={rot} />
}
