import { useMemo, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import { byId } from '../lib/catalogue'
import type { Visual } from '../lib/catalogue'
import { tiledFor } from '../three/textures'
import { groupOf } from './house'
import type { HouseDesign, HousePlan, HouseRoom } from './house'
import { ROOM_FILL } from './PlanSvg'

const WALL_H = 1.5 // cut-away "dollhouse" walls, low enough to see into every room from above
const T = 0.12
const PAINT = '#f2ede4'

const vis = (id?: string): Visual | undefined => (id ? byId(id)?.visual : undefined)

function Tiled({ v, w, h, fallback }: { v?: Visual; w: number; h: number; fallback: string }) {
  const map = useMemo(() => (v ? tiledFor(v, w, h) : null), [v, w, h])
  return <meshStandardMaterial map={map} bumpMap={map?.userData.relief} bumpScale={0.6} color={map ? '#ffffff' : fallback} roughness={0.55} />
}

function Box({ p, s, c, r = 0.6, m = 0 }: { p: [number, number, number]; s: [number, number, number]; c: string; r?: number; m?: number }) {
  return <mesh position={p} castShadow receiveShadow><boxGeometry args={s} /><meshStandardMaterial color={c} roughness={r} metalness={m} /></mesh>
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
function Furniture({ r, design }: { r: HouseRoom; design: HouseDesign }) {
  const { w, d } = r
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
      const tap = vis(design.kitchen?.kitchenFaucet)
      return <group>
        <Box p={[0, 0.45, -d / 2 + 0.3]} s={[w - 0.2, 0.9, 0.6]} c="#3f4a46" />
        <Box p={[0, 0.92, -d / 2 + 0.3]} s={[w - 0.2, 0.04, 0.62]} c="#1f2322" r={0.3} />
        <Box p={[-w / 2 + 0.3, 0.45, 0]} s={[0.6, 0.9, d - 1.2]} c="#3f4a46" />
        <Box p={[0.3, 0.94, -d / 2 + 0.3]} s={[0.7, 0.02, 0.42]} c="#9aa0a2" r={0.2} m={0.8} />
        <Box p={[0.3, 1.1, -d / 2 + 0.08]} s={[0.05, 0.36, 0.05]} c={tap?.color ?? '#c9ccd0'} r={0.25} m={0.9} />
        <Box p={[0.3, 1.27, -d / 2 + 0.2]} s={[0.04, 0.04, 0.26]} c={tap?.color ?? '#c9ccd0'} r={0.25} m={0.9} />
      </group>
    }
    case 'bath': {
      const wc = vis(design.bath?.toilet), basin = vis(design.bath?.basin), tap = vis(design.bath?.faucet), shower = vis(design.bath?.shower)
      const hung = wc && ['wallhung', 'smart'].includes(wc.kind)
      return <group>
        <group position={[-w / 2 + 0.45, 0, -d / 2 + 0.4]}>
          <Box p={[0, hung ? 0.42 : 0.2, 0.05]} s={[0.38, hung ? 0.3 : 0.4, 0.55]} c={wc?.color ?? '#eeeae0'} r={0.25} />
          {!hung && <Box p={[0, 0.6, -0.2]} s={[0.4, 0.4, 0.16]} c={wc?.color ?? '#eeeae0'} r={0.25} />}
        </group>
        <group position={[w / 2 - 0.4, 0, -d / 2 + 0.3]}>
          <Box p={[0, 0.85, 0]} s={[0.5, 0.15, 0.4]} c={basin?.color ?? '#eeeae0'} r={0.25} />
          <Box p={[0, 1.0, -0.15]} s={[0.04, 0.18, 0.04]} c={tap?.color ?? '#b8bcc0'} r={0.25} m={0.9} />
          {basin?.kind === 'pedestal' && <Box p={[0, 0.4, 0]} s={[0.18, 0.8, 0.18]} c={basin.color} r={0.25} />}
        </group>
        <Box p={[0, 1.45, -d / 2 + 0.25]} s={[0.25, 0.03, 0.25]} c={shower?.color ?? '#b8bcc0'} r={0.25} m={0.9} />
        <Box p={[0, 0.01, -d / 2 + 0.45]} s={[Math.min(0.9, m - 0.2), 0.02, 0.8]} c="#ffffff" r={0.1} />
      </group>
    }
    case 'sitout':
      return <group>{[-0.5, 0.5].map(x => <Box key={x} p={[x, 0.4, 0]} s={[0.55, 0.8, 0.55]} c="#8b6b4e" />)}</group>
    default:
      return <Box p={[w / 2 - 0.4, 0.45, -d / 2 + 0.35]} s={[0.6, 0.9, 0.6]} c="#f4f4f2" />
  }
}

function Room({ r, plan, design, selected, onPick }: { r: HouseRoom; plan: HousePlan; design: HouseDesign; selected: boolean; onPick: (id: string) => void }) {
  const g = groupOf(r.type)
  const floor = vis(design[g]?.floorTile)
  const wall = g === 'bath' || g === 'kitchen' ? vis(design[g]?.wallTile) : undefined
  const cx = r.x + r.w / 2 - plan.width / 2, cz = plan.depth / 2 - (r.y + r.d / 2)
  const walls: [number, number, number, number][] = [ // x, z, length, rotation
    [0, -r.d / 2, r.w, 0], [0, r.d / 2, r.w, 0], [-r.w / 2, 0, r.d, Math.PI / 2], [r.w / 2, 0, r.d, Math.PI / 2],
  ]
  return (
    <group position={[cx, 0, cz]}>
      <mesh rotation-x={-Math.PI / 2} receiveShadow onClick={e => { e.stopPropagation(); onPick(r.id) }}
        onPointerOver={() => (document.body.style.cursor = 'pointer')} onPointerOut={() => (document.body.style.cursor = '')}>
        <planeGeometry args={[r.w, r.d]} />
        <Tiled v={floor} w={r.w} h={r.d} fallback={ROOM_FILL[r.type]} />
      </mesh>
      {selected && <mesh rotation-x={-Math.PI / 2} position-y={0.012}><planeGeometry args={[r.w - 0.05, r.d - 0.05]} /><meshBasicMaterial color="#b08d57" transparent opacity={0.22} /></mesh>}
      {walls.map(([x, z, len, rot], i) => (
        <mesh key={i} position={[x, WALL_H / 2, z]} rotation-y={rot} castShadow receiveShadow>
          <boxGeometry args={[len + T, WALL_H, T]} />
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

export default function HouseView3D({ plan, design, selected, onPick }: { plan: HousePlan; design: HouseDesign; selected: string | null; onPick: (id: string | null) => void }) {
  const span = Math.max(plan.width, plan.depth)
  return (
    <Canvas shadows dpr={[1, 1.75]} camera={{ position: [0, span * 1.15, span * 1.2], fov: 45 }} onPointerMissed={() => onPick(null)}>
      <color attach="background" args={['#e9e4da']} />
      <hemisphereLight args={['#fffaf0', '#a89f90', 0.9]} />
      <directionalLight position={[span * 0.6, span * 1.2, span * 0.4]} intensity={1.6} castShadow shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-span} shadow-camera-right={span} shadow-camera-top={span} shadow-camera-bottom={-span} />
      <mesh rotation-x={-Math.PI / 2} position-y={-0.02} receiveShadow><planeGeometry args={[span * 4, span * 4]} /><meshStandardMaterial color="#9fb08a" roughness={1} /></mesh>
      <mesh position={[0, -0.1, 0]} receiveShadow><boxGeometry args={[plan.width + 0.6, 0.2, plan.depth + 0.6]} /><meshStandardMaterial color="#d6cfc2" /></mesh>
      {plan.rooms.map(r => <Room key={r.id} r={r} plan={plan} design={design} selected={selected === r.id} onPick={onPick} />)}
      <OrbitControls makeDefault enablePan={false} minDistance={2.5} maxDistance={span * 2.2} maxPolarAngle={1.35} />
      <Rig plan={plan} selected={selected} />
    </Canvas>
  )
}
