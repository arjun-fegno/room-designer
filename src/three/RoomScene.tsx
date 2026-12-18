import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react'
import * as THREE from 'three'
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js'
import { ContactShadows, Environment, Lightformer, MeshReflectorMaterial, SoftShadows } from '@react-three/drei'
import { useThree, type ThreeElements, type ThreeEvent } from '@react-three/fiber'
import { Bloom, EffectComposer, N8AO, Noise, SMAA, ToneMapping, Vignette } from '@react-three/postprocessing'
import { BlendFunction, ToneMappingMode } from 'postprocessing'
import { Bottles, Pendant, Plant, Rug, gardenTexture } from './decor'
import { EXISTING, byId } from '../lib/catalogue'
import type { Category, Room, Visual } from '../lib/catalogue'
import type { Design } from '../lib/engine'
import { tiledFor } from './textures'
import { Bathtub, Bowl, Faucet, GlassPanel, Mirror, Shower, Toilet, TowelRail, Vanity, VANITY_TOP } from './fixtures'

export type Fixtures = Record<Category, Visual | null>
export const H = 2.7 // wall height
RectAreaLightUniformsLib.init()
const T = 0.1 // wall thickness

// "before" = the existing room; "after" = selected products, unchanged categories keep the existing fixture.
const isRail = (v: Visual | null) => !!v && (v.kind === 'rail' || v.kind === 'rack')
// The accessory slot is one product: a towel rail/rack OR a mirror; the other piece stays as existing.
const mirrorOf = (f: Fixtures) => (isRail(f.accessories) ? EXISTING.accessories : f.accessories)
const railOf = (f: Fixtures) => (isRail(f.accessories) ? f.accessories : EXISTING.accessories)

export function fixturesFor(room: Room, design: Design | null): Fixtures {
  const f = { ...EXISTING }
  if (!room.existingTub) f.bathtub = null
  if (!room.hasTub) f.bathtub = null
  if (design) for (const [c, id] of Object.entries(design)) {
    const p = id ? byId(id) : undefined
    if (p && (c !== 'bathtub' || room.hasTub)) f[c as Category] = p.visual
  }
  return f
}

// Sets the scene background directly (a <color attach> inside a group would not reach the scene).
function Background({ color }: { color: string }) {
  const scene = useThree(st => st.scene)
  useEffect(() => { scene.background = new THREE.Color(color) }, [scene, color])
  return null
}

export type CamPose = { pos: [number, number, number]; target: [number, number, number]; fov?: number }

export function roomCamera(room: Room): CamPose {
  const tz = -room.depth * 0.25
  const dist = (room.width / 2 + 0.75) / 0.6
  return { pos: [-room.width * 0.08, 1.85, tz + dist], target: [0.12, 1.05, tz], fov: 46 }
}

function TiledBox({ size, position, tile, face, offset = [0, 0] }: { size: [number, number, number]; position: [number, number, number]; tile: Visual; face: number; offset?: [number, number] }) {
  // Box with a tiled texture on one face and plaster on the rest. face: 0 +x,1 -x,2 +y,3 -y,4 +z,5 -z
  const mats = useMemo(() => {
    const plaster = new THREE.MeshStandardMaterial({ color: '#e8e3db', roughness: 0.9 })
    const dims = [[size[2], size[1]], [size[2], size[1]], [size[0], size[2]], [size[0], size[2]], [size[0], size[1]], [size[0], size[1]]][face]
    const gloss = tile.kind === 'marble' || tile.kind === 'subway' || tile.kind === 'zellige'
    const map = tiledFor(tile, dims[0], dims[1])
    map.offset.set(offset[0] / map.userData.cellW, offset[1] / map.userData.cellH)
    const bumpMap = map.userData.relief as THREE.Texture
    bumpMap.offset.copy(map.offset)
    const tiled = new THREE.MeshPhysicalMaterial({ map, bumpMap, bumpScale: 0.8, roughness: gloss ? 0.18 : 0.55, clearcoat: gloss ? 0.7 : 0.15, clearcoatRoughness: 0.12 })
    return Array.from({ length: 6 }, (_, i) => (i === face ? tiled : plaster))
  }, [size[0], size[1], size[2], face, JSON.stringify(tile), offset[0], offset[1]])
  return <mesh position={position} material={mats}><boxGeometry args={size} /></mesh>
}

type Props = {
  room: Room
  fixtures: Fixtures
  mood?: 'before' | 'after'
  onPick?: (c: Category) => void
  onHover?: (c: Category | null) => void
}

export function RoomScene({ room, fixtures: f, mood = 'after', onPick, onHover }: Props) {
  const W = room.width, D = room.depth
  const tub = f.bathtub
  const showerX = W / 2 - 0.95
  const left = -W / 2 + (tub ? 0.95 : 0.1)
  const right = showerX - 0.1
  const span = right - left
  const washX = (left + right) / 2

  const after = mood === 'after'
  const zw0 = -D / 2 + 0.2, ww = Math.min(0.75, D - 0.6), zw1 = zw0 + ww, wy0 = 0.25, wy1 = H - 0.25 // tall window, left wall
  const floorGloss = f.floorTile!.kind === 'marble' || f.floorTile!.kind === 'subway'
  const garden = useMemo(gardenTexture, [])
  const floorMap = useMemo(() => tiledFor(f.floorTile!, W + 2 * T, D + T), [JSON.stringify(f.floorTile), W, D])
  const tile = f.wallTile!

  return (
    <PickCtx.Provider value={{ onPick, onHover, mood }}>
      <Background color={after ? '#2a2622' : '#dfe3e3'} />
      <CastShadows />
      {/* contact-hardening (PCSS) shadows: crisp where objects touch, soft further away */}
      <SoftShadows size={18} samples={14} focus={0.6} />
      {after ? (
        <>
          {/* warm late-afternoon sun through the window, soft fill, designer lighting */}
          <ambientLight intensity={0.04} color="#ffe6c7" />
          <hemisphereLight args={['#ffe9cf', '#5a4636', 0.18]} />
          <Sun from={[-W / 2 - 4, 3.4, (zw0 + zw1) / 2 + 2.2]} to={[0.4, 0.2, (zw0 + zw1) / 2 - 0.3]} color="#ffc47e" intensity={4.2} />
          <WallWash from={[0, H - 0.1, -D / 2 + 0.25]} to={[0, 1.2, -D / 2]} width={W - 0.2} intensity={3.5} />
          <WallWash from={[W / 2 - 0.25, H - 0.1, 0]} to={[W / 2, 1.2, 0]} width={D - 0.2} intensity={2.2} />
          <Downlight at={[washX, H - 0.01, -D / 2 + 0.55]} />
          <Downlight at={[tub ? -W / 2 + 0.6 : 0, H - 0.01, tub ? -D / 2 + 0.95 : 0.2]} />
          <Downlight at={[W / 2 - 0.45, H - 0.01, -D / 2 + 0.45]} />
        </>
      ) : (
        <>
          {/* dated room: one flat ceiling light, overcast daylight */}
          <ambientLight intensity={0.55} color="#f2f5f7" />
          <hemisphereLight args={['#f3f7fa', '#9a958c', 0.6]} />
          <Sun from={[-W / 2 - 4, 3.4, (zw0 + zw1) / 2 + 2.2]} to={[0.4, 0.2, (zw0 + zw1) / 2 - 0.3]} color="#e9f0ff" intensity={0.8} />
          <pointLight position={[0, H - 0.25, 0]} intensity={3.5} color="#f4f7ff" distance={7} decay={2} />
          <mesh position={[0, H - 0.03, 0]} rotation-x={Math.PI / 2}><cylinderGeometry args={[0.16, 0.16, 0.05, 32]} /><meshStandardMaterial color="#fff" emissive="#f4f7ff" emissiveIntensity={1.4} /></mesh>
        </>
      )}
      <Environment resolution={128} frames={1} environmentIntensity={after ? 0.45 : 0.8}>
        <Lightformer form="rect" intensity={after ? 1.2 : 1.6} color={after ? '#ffd9ac' : '#ffffff'} position={[0, 4, 0]} rotation-x={Math.PI / 2} scale={[8, 8, 1]} />
        <Lightformer form="rect" intensity={after ? 2 : 1} color="#ffe2b8" position={[-4, 2, -1]} rotation-y={Math.PI / 2} scale={[3, 5, 1]} />
        <Lightformer form="rect" intensity={0.6} color="#f3efe8" position={[0, 1.5, 6]} rotation-y={Math.PI} scale={[10, 4, 1]} />
        <Lightformer form="rect" intensity={0.3} color="#8a7560" position={[0, -3, 0]} rotation-x={-Math.PI / 2} scale={[10, 10, 1]} />
      </Environment>

      {/* Floor: tiled slab with a glossy, softly reflective top */}
      <Hit c="floorTile">
        <TiledBox size={[W + 2 * T, 0.1, D + T]} position={[0, -0.051, -T / 2]} tile={f.floorTile!} face={2} />
        <mesh rotation-x={-Math.PI / 2} position={[0, 0.0005, -T / 2]}>
          <planeGeometry args={[W + 2 * T, D + T]} />
          <MeshReflectorMaterial map={floorMap} bumpMap={floorMap.userData.relief} bumpScale={0.8} resolution={512} blur={[400, 120]} mixBlur={1} mixStrength={after ? (floorGloss ? 2.2 : 0.8) : 0.5}
            mirror={0} roughness={floorGloss ? 0.25 : 0.6} metalness={0} depthScale={0.6} minDepthThreshold={0.4} maxDepthThreshold={1.2} />
        </mesh>
      </Hit>

      {/* Walls: back, right, and the left wall built around a tall window opening */}
      <Hit c="wallTile">
        <TiledBox size={[W + 2 * T, H, T]} position={[0, H / 2, -D / 2 - T / 2]} tile={tile} face={4} />
        <TiledBox size={[T, H, D]} position={[W / 2 + T / 2, H / 2, 0]} tile={tile} face={1} />
        <TiledBox size={[T, H, zw0 + D / 2]} position={[-W / 2 - T / 2, H / 2, (-D / 2 + zw0) / 2]} tile={tile} face={0} />
        <TiledBox size={[T, H, D / 2 - zw1]} position={[-W / 2 - T / 2, H / 2, (zw1 + D / 2) / 2]} tile={tile} face={0} offset={[zw1 + D / 2, 0]} />
        <TiledBox size={[T, wy0, ww]} position={[-W / 2 - T / 2, wy0 / 2, (zw0 + zw1) / 2]} tile={tile} face={0} offset={[zw0 + D / 2, 0]} />
        <TiledBox size={[T, H - wy1, ww]} position={[-W / 2 - T / 2, (H + wy1) / 2, (zw0 + zw1) / 2]} tile={tile} face={0} offset={[zw0 + D / 2, wy1]} />
      </Hit>
      {/* window: slim black frame, glass, and a soft-focus garden outside */}
      <group position={[-W / 2 - T / 2, 0, (zw0 + zw1) / 2]}>
        {[[0, wy0, ww + 0.04, 0.03], [0, wy1, ww + 0.04, 0.03]].map(([, y, w, h], i) => <mesh key={i} position={[0, y, 0]}><boxGeometry args={[T + 0.01, h, w]} /><meshStandardMaterial color="#1b1b1b" roughness={0.4} /></mesh>)}
        {[-ww / 2, ww / 2].map(z => <mesh key={z} position={[0, (wy0 + wy1) / 2, z]}><boxGeometry args={[T + 0.01, wy1 - wy0, 0.03]} /><meshStandardMaterial color="#1b1b1b" roughness={0.4} /></mesh>)}
        <mesh position={[-0.7, (wy0 + wy1) / 2, -2]} rotation-y={Math.PI / 2}><planeGeometry args={[10, 4]} /><meshStandardMaterial color="#000" emissiveMap={garden} emissive={after ? '#f7e6c8' : '#e1e6e8'} toneMapped={false} {...NO_SHADOW} /></mesh>
      </group>
      {/* ceiling: plaster with a perimeter cove (after) or flat (before) */}
      <mesh position={[0, H + 0.001, -T / 2]} rotation-x={Math.PI / 2}><planeGeometry args={[W + 2 * T, D + T]} /><meshStandardMaterial color="#f1ede6" side={THREE.DoubleSide} /></mesh>
      {after && <Cove W={W} D={D} />}

      {/* Styling (not priced): plants, niche with bottles, pendants, rug */}
      {after && (
        <>
          <group position={[W / 2 - 0.45, 1.15, -D / 2 + 0.01]}><Niche w={0.5} /></group>
          <group position={[-W / 2 + 0.28, 0, D / 2 - 0.3]}><Plant seed={5} height={0.85} /></group>
          <group position={[0.15, 0, Math.min(0.55, D / 2 - 0.5)]}><Rug w={1.2} d={0.7} /></group>
        </>
      )}

      {/* Wash area on the back wall */}
      <group position={[washX, 0, -D / 2]}>
        <WashArea f={f} span={span} after={after} />
      </group>

      {/* Shower zone: back-right corner */}
      <Hit c="shower" position={[W / 2 - 0.45, 0, -D / 2]}>
        {f.shower && <Shower v={f.shower} />}
      </Hit>
      {f.shower?.accent === 'glass' && (
        <Hit c="shower" position={[showerX, 0, -D / 2]}><GlassPanel length={0.85} frame={f.shower.color} /></Hit>
      )}

      {/* Toilet on the right wall, in front of the shower */}
      {f.toilet && (
        <Hit c="toilet" position={[W / 2, 0, Math.min(-D / 2 + 1.35, D / 2 - 0.4)]} rotation-y={-Math.PI / 2}>
          <Toilet v={f.toilet} />
        </Hit>
      )}

      {/* Bathtub along the left wall */}
      {tub && (
        <Hit c="bathtub" position={[-W / 2 + (tub.kind === 'oval' ? 0.5 : 0.375), 0, -D / 2 + (tub.size ?? 1.5) / 2 + (tub.kind === 'oval' ? 0.12 : 0)]}>
          <Bathtub v={tub} />
        </Hit>
      )}

      {/* Towel rail (part of the accessory set) on the left wall */}
      {railOf(f) && (
        <Hit c="accessories" position={[-W / 2, 1.35, tub ? -D / 2 + 0.75 : 0]} rotation-y={Math.PI / 2}>
          <TowelRail v={railOf(f)!} />
        </Hit>
      )}

      <ContactShadows position={[0, 0.003, 0]} scale={Math.max(W, D) * 1.6} resolution={512} blur={2.2} opacity={after ? 0.6 : 0.45} far={1.2} />
      <Effects after={after} />
    </PickCtx.Provider>
  )
}

const PickCtx = createContext<Pick<Props, 'onPick' | 'onHover' | 'mood'>>({})

// Clickable wrapper: clicking any part of a fixture opens that category.
function Hit({ c, children, ...rest }: { c: Category; children: ReactNode } & ThreeElements['group']) {
  const { onPick, onHover } = useContext(PickCtx)
  return (
    <group {...rest}
      onClick={onPick && ((e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); onPick(c) })}
      onPointerOver={onHover && ((e: ThreeEvent<PointerEvent>) => { e.stopPropagation(); onHover(c) })}
      onPointerOut={onHover && (() => onHover(null))}>
      {children}
    </group>
  )
}

export function WashArea({ f, span, after }: { f: Fixtures; span: number; after: boolean }) {
  const basin = f.basin!, faucet = f.faucet, vanity = f.vanity
  if (basin.kind === 'pedestal') {
    // Pedestal stands on its own; a vanity (if chosen) goes beside it.
    const px = vanity ? -span / 2 + 0.33 : 0
    const vw = vanity ? Math.min(vanity.size ?? 0.8, span - 0.72) : 0
    return (
      <>
        <Hit c="basin" position={[px, 0, 0]}>
          <mesh position={[0, 0.34, 0.2]}><cylinderGeometry args={[0.08, 0.12, 0.68, 24]} /><meshPhysicalMaterial color={basin.color} roughness={0.25} clearcoat={0.6} /></mesh>
          <mesh position={[0, 0.76, 0.24]} scale={[1, 0.35, 0.75]}><sphereGeometry args={[0.28, 32, 16]} /><meshPhysicalMaterial color={basin.color} roughness={0.25} clearcoat={0.6} /></mesh>
          <mesh position={[0, 0.85, 0.25]} scale={[1, 1, 0.7]}><cylinderGeometry args={[0.2, 0.2, 0.005, 32]} /><meshStandardMaterial color="#d6d9d9" roughness={0.3} /></mesh>
        </Hit>
        {faucet && <Hit c="faucet" position={[px, 0.84, 0.05]}><group scale={faucet.kind === 'pillar' ? 1 : 0.6}><Faucet v={faucet} /></group></Hit>}
        {vanity && <Hit c="vanity" position={[px + 0.33 + vw / 2 + 0.02, 0, 0]}><Vanity v={vanity} width={vw} /></Hit>}
        {mirrorOf(f) && <Hit c="accessories" position={[px, 1.55, 0]}><Mirror v={mirrorOf(f)!} /></Hit>}
        {after && <MirrorGlow at={[px, 1.55]} />}
      </>
    )
  }
  const vw = vanity ? Math.min(vanity.size ?? 0.8, span) : Math.min(0.9, span)
  return (
    <>
      {vanity
        ? <Hit c="vanity"><Vanity v={vanity} width={vw} /></Hit>
        : <mesh position={[0, VANITY_TOP - 0.02, 0.24]}><boxGeometry args={[vw, 0.04, 0.48]} /><meshStandardMaterial color="#d8d3cb" roughness={0.6} /></mesh>}
      <Hit c="basin" position={[0, VANITY_TOP, 0.27]}><Bowl v={basin} /></Hit>
      {faucet && <Hit c="faucet" position={[0, VANITY_TOP, 0.04]}><Faucet v={faucet} /></Hit>}
      {mirrorOf(f) && <Hit c="accessories" position={[0, 1.6, 0]}><Mirror v={mirrorOf(f)!} /></Hit>}
      {after && (
        <>
          <MirrorGlow at={[0, 1.6]} />
          {vanity && <mesh position={[0, 0.41, 0.3]}><boxGeometry args={[vw - 0.06, 0.008, 0.02]} /><meshStandardMaterial color="#fff" emissive="#ffc27a" emissiveIntensity={6} toneMapped={false} /></mesh>}
          {vanity && <WallWash from={[0, 0.4, 0.3]} to={[0, 0, 0.4]} width={vw - 0.1} intensity={4} />}
          {[-1, 1].map(sx => <group key={sx} position={[sx * Math.min(vw / 2 + 0.02, 0.55), H, 0.32]}><Pendant drop={H - 1.75} light={sx > 0} /></group>)}
          {vw > 0.7 && <group position={[-vw / 2 + 0.12, VANITY_TOP, 0.2]} scale={0.45}><Plant seed={11} height={0.75} potH={0.3} potR={0.1} pot="#cfd6d2" /></group>}
        </>
      )}
    </>
  )
}

/* ---------- lighting & rendering helpers ---------- */

// Material flag read by CastShadows: this mesh lets light through (the outdoor backdrop).
const NO_SHADOW = { castShadow: false } as object

// Every mesh casts and receives shadows, except transparent ones (glass, halos).
function CastShadows() {
  const scene = useThree(st => st.scene)
  useEffect(() => {
    scene.traverse(o => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      const mat = m.material as THREE.Material
      m.castShadow = !mat.transparent && !(mat as THREE.MeshBasicMaterial).isMeshBasicMaterial && (mat as { castShadow?: boolean }).castShadow !== false
      m.receiveShadow = true
    })
  })
  return null
}

function Sun({ from, to, color, intensity }: { from: [number, number, number]; to: [number, number, number]; color: string; intensity: number }) {
  const target = useMemo(() => new THREE.Object3D(), [])
  return (
    <>
      {/* cast below: TS sees three.js types through two paths; same class at runtime */}
      <primitive object={target} position={to} />
      <directionalLight ref={l => { if (l) l.target = target as unknown as typeof l.target }} position={from} color={color} intensity={intensity} castShadow
        shadow-mapSize={[2048, 2048]} shadow-bias={-0.0003} shadow-normalBias={0.03}
        shadow-camera-left={-4} shadow-camera-right={4} shadow-camera-top={4} shadow-camera-bottom={-4} shadow-camera-near={0.5} shadow-camera-far={14} />
    </>
  )
}

// Rectangular LED light aimed at a point: grazing wash on walls / under the vanity.
function WallWash({ from, to, width, intensity }: { from: [number, number, number]; to: [number, number, number]; width: number; intensity: number }) {
  const ref = useRef<THREE.RectAreaLight>(null)
  useLayoutEffect(() => { ref.current?.lookAt(...to) }, [to[0], to[1], to[2]])
  return <rectAreaLight ref={ref} position={from} width={width} height={0.06} color="#ffc98a" intensity={intensity} />
}

function Downlight({ at }: { at: [number, number, number] }) {
  const target = useMemo(() => new THREE.Object3D(), [])
  return (
    <>
      <primitive object={target} position={[at[0], 0, at[2]]} />
      <spotLight ref={l => { if (l) l.target = target as unknown as typeof l.target }} position={at} angle={0.6} penumbra={1} intensity={4.5} distance={6} decay={2} color="#ffd6a3" />
      <mesh position={at} rotation-x={Math.PI / 2}><circleGeometry args={[0.04, 24]} /><meshStandardMaterial color="#fff" emissive="#ffe2bd" emissiveIntensity={6} toneMapped={false} side={THREE.DoubleSide} /></mesh>
    </>
  )
}

// Perimeter ceiling bulkhead with a hidden LED strip (the glowing line in designer bathrooms).
function Cove({ W, D }: { W: number; D: number }) {
  const strip = <meshStandardMaterial color="#fff" emissive="#ffc27a" emissiveIntensity={5} toneMapped={false} />
  const plaster = <meshStandardMaterial color="#efe9e1" roughness={0.9} />
  return (
    <group position={[0, H - 0.07, 0]}>
      <mesh position={[0, 0, -D / 2 + 0.2]}><boxGeometry args={[W, 0.14, 0.4]} />{plaster}</mesh>
      <mesh position={[0, -0.075, -D / 2 + 0.03]}><boxGeometry args={[W - 0.1, 0.01, 0.015]} />{strip}</mesh>
      <mesh position={[W / 2 - 0.2, 0, 0.2]}><boxGeometry args={[0.4, 0.14, D - 0.4]} />{plaster}</mesh>
      <mesh position={[W / 2 - 0.03, -0.075, 0.2]}><boxGeometry args={[0.015, 0.01, D - 0.5]} />{strip}</mesh>
    </group>
  )
}

const haloTex = (() => {
  let t: THREE.CanvasTexture | null = null
  return () => {
    if (t) return t
    const c = document.createElement('canvas'); c.width = c.height = 128
    const x = c.getContext('2d')!, g = x.createRadialGradient(64, 64, 20, 64, 64, 64)
    g.addColorStop(0, 'rgba(255,200,130,.9)'); g.addColorStop(1, 'rgba(255,200,130,0)')
    x.fillStyle = g; x.fillRect(0, 0, 128, 128)
    return (t = new THREE.CanvasTexture(c))
  }
})()

// Warm back-glow on the wall behind the mirror.
function MirrorGlow({ at }: { at: [number, number] }) {
  return (
    <mesh position={[at[0], at[1], 0.004]}>
      <planeGeometry args={[1.35, 1.25]} />
      <meshBasicMaterial map={haloTex()} transparent blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} opacity={0.85} />
    </mesh>
  )
}

function Niche({ w }: { w: number }) {
  return (
    <group>
      <mesh position={[0, 0.15, 0.02]}><boxGeometry args={[w, 0.3, 0.04]} /><meshStandardMaterial color="#5b5047" roughness={0.8} /></mesh>
      <mesh position={[0, 0, 0.06]}><boxGeometry args={[w + 0.04, 0.02, 0.12]} /><meshStandardMaterial color="#d8cfc3" roughness={0.5} /></mesh>
      <mesh position={[0, 0.3, 0.06]}><boxGeometry args={[w + 0.04, 0.02, 0.12]} /><meshStandardMaterial color="#d8cfc3" roughness={0.5} /></mesh>
      <mesh position={[0, 0.285, 0.1]}><boxGeometry args={[w - 0.04, 0.006, 0.01]} /><meshStandardMaterial color="#fff" emissive="#ffc27a" emissiveIntensity={5} toneMapped={false} /></mesh>
      <pointLight position={[0, 0.22, 0.12]} intensity={0.25} distance={0.8} color="#ffc27a" />
      <group position={[0, 0.01, 0.07]}><Bottles /></group>
    </group>
  )
}

// Post-processing: ambient occlusion for contact depth, bloom on light sources, filmic tone mapping.
function Effects({ after }: { after: boolean }) {
  return (
    <EffectComposer multisampling={0}>
      <N8AO aoRadius={0.45} intensity={after ? 2.4 : 1.6} distanceFalloff={0.5} halfRes />
      <Bloom mipmapBlur luminanceThreshold={0.95} intensity={after ? 0.7 : 0.2} radius={0.7} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <Vignette offset={0.35} darkness={after ? 0.45 : 0.25} />
      <Noise premultiply blendFunction={BlendFunction.SOFT_LIGHT} opacity={0.18} />
      <SMAA />
    </EffectComposer>
  )
}
