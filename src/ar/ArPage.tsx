// "See it in your bathroom": WebXR augmented reality on Android Chrome (ARCore), with a 3D viewer
// fallback everywhere else. Products are the same models as the room renders, at real size.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import * as THREE from 'three'
import { Canvas, useThree } from '@react-three/fiber'
import { ContactShadows, Environment, Lightformer, OrbitControls } from '@react-three/drei'
import { XR, XRDomOverlay, createXRStore, useXR, useXRHitTest } from '@react-three/xr'
import { ArrowLeft, Camera, Check, Loader2, Plus, RotateCcw, Smartphone, Undo2 } from 'lucide-react'
import { EXISTING, ROOMS, byId, inr } from '../lib/catalogue'
import type { Product } from '../lib/catalogue'
import type { Design } from '../lib/engine'
import { lines, totals } from '../lib/engine'
import { Bathtub, Toilet } from '../three/fixtures'
import { WashArea } from '../three/RoomScene'
import type { Fixtures } from '../three/RoomScene'
import { tiledFor } from '../three/textures'
import LeadForm from '../ui/LeadForm'
import { Logo } from '../ui/common'
import type { Session } from '../App'

type Item = { key: string; label: string; detail: string; node: ReactNode; footprint: [number, number] }

function TileSample({ p, wall }: { p: Product; wall: boolean }) {
  const map = useMemo(() => tiledFor(p.visual, 1.2, 1.2), [p.id])
  return wall
    ? <mesh position={[0, 0.6, 0.01]}><boxGeometry args={[1.2, 1.2, 0.02]} /><meshPhysicalMaterial map={map} roughness={0.2} clearcoat={0.6} /></mesh>
    : <mesh position={[0, 0.006, 0]}><boxGeometry args={[1.2, 0.012, 1.2]} /><meshPhysicalMaterial map={map} roughness={0.25} clearcoat={0.6} /></mesh>
}

// Turns the design into placeable real-size pieces.
function itemsFor(design: Design): Item[] {
  const p = (id?: string) => (id ? byId(id) : undefined)
  const toilet = p(design.toilet), basin = p(design.basin), vanity = p(design.vanity), faucet = p(design.faucet), tub = p(design.bathtub)
  const floor = p(design.floorTile), wall = p(design.wallTile)
  const out: Item[] = []
  if (basin || vanity) {
    const f: Fixtures = { ...EXISTING, basin: basin?.visual ?? EXISTING.basin, vanity: vanity?.visual ?? null, faucet: faucet?.visual ?? EXISTING.faucet, accessories: null }
    out.push({ key: 'wash', label: 'Vanity & basin', detail: [vanity, basin, faucet].filter(Boolean).map(x => x!.name.trim()).join(' + '),
      node: <WashArea f={f} span={vanity ? Math.max(vanity.visual.size ?? 0.8, 0.8) : 1} after={false} />, footprint: [vanity?.visual.size ?? 0.9, 0.5] })
  }
  if (toilet) out.push({ key: 'toilet', label: 'Toilet', detail: toilet.name.trim(), node: <Toilet v={toilet.visual} />, footprint: [0.4, 0.7] })
  if (tub) out.push({ key: 'tub', label: 'Bathtub', detail: tub.name.trim(), node: <group position={[0, 0, 0.5]} rotation-y={Math.PI / 2}><Bathtub v={tub.visual} /></group>, footprint: [tub.visual.size ?? 1.6, 0.95] })
  if (floor) out.push({ key: 'floor', label: 'Floor tile', detail: floor.name.trim(), node: <TileSample p={floor} wall={false} />, footprint: [1.2, 1.2] })
  if (wall) out.push({ key: 'wall', label: 'Wall tile', detail: wall.name.trim(), node: <TileSample p={wall} wall />, footprint: [1.2, 0.05] })
  return out
}

const Lights = () => (
  <>
    <hemisphereLight args={['#fff8ee', '#8a7d6e', 1.1]} />
    <directionalLight position={[2, 4, 3]} intensity={1.8} />
    <Environment resolution={64} frames={1}>
      <Lightformer form="rect" intensity={2} position={[0, 4, 0]} rotation-x={Math.PI / 2} scale={[8, 8, 1]} />
      <Lightformer form="rect" intensity={1} position={[0, 1.5, 5]} rotation-y={Math.PI} scale={[8, 3, 1]} />
    </Environment>
  </>
)

/* ---------- 3D preview: the pieces side by side against a showroom wall ---------- */
function Showroom({ items }: { items: Item[] }) {
  const gap = 0.4
  const width = items.reduce((s, p) => s + p.footprint[0], 0) + gap * (items.length - 1)
  let x = -width / 2
  const placed = items.map(it => { const cx = x + it.footprint[0] / 2; x += it.footprint[0] + gap; return { it, cx } })
  const camera = useThree(st => st.camera)
  useEffect(() => { camera.position.set(width * 0.1, 1.35, Math.max(2.4, width * 0.62 + 0.9)); camera.lookAt(0, 0.6, 0.3) }, [camera, width])
  return (
    <>
      <mesh position={[0, 1.2, -0.01]}><planeGeometry args={[width + 1.2, 2.4]} /><meshStandardMaterial color="#e6dfd4" roughness={0.9} /></mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0, 1]}><planeGeometry args={[width + 1.2, 2]} /><meshStandardMaterial color="#d9d1c5" roughness={0.8} /></mesh>
      {placed.map(({ it, cx }) => <group key={it.key} position={[cx, 0, 0]}>{it.node}</group>)}
      <ContactShadows position={[0, 0.002, 0.5]} scale={[width + 1.2, 1.6]} blur={2} opacity={0.45} far={1.5} />
      <OrbitControls target={[0, 0.7, 0.3]} enablePan={false} minDistance={1.2} maxDistance={9} maxPolarAngle={1.5} minAzimuthAngle={-1.1} maxAzimuthAngle={1.1} />
    </>
  )
}

/* ---------- AR session content ---------- */
const hitMatrix = new THREE.Matrix4()
function Reticle({ target }: { target: React.MutableRefObject<{ pos: THREE.Vector3; ok: boolean }> }) {
  const ref = useRef<THREE.Mesh>(null)
  useXRHitTest((results, getWorldMatrix) => {
    if (!results.length || !ref.current) { target.current.ok = false; if (ref.current) ref.current.visible = false; return }
    getWorldMatrix(hitMatrix, results[0])
    target.current.pos.setFromMatrixPosition(hitMatrix)
    target.current.ok = true
    ref.current.visible = true
    ref.current.position.copy(target.current.pos)
  }, 'viewer', 'plane')
  return (
    <mesh ref={ref} rotation-x={-Math.PI / 2} visible={false}>
      <ringGeometry args={[0.12, 0.15, 48]} />
      <meshBasicMaterial color="#e9d3a8" transparent opacity={0.9} />
    </mesh>
  )
}

type Placed = { key: string; pos: THREE.Vector3; yaw: number; id: number }

function ArScene({ items, placed, target, camRef }: { items: Item[]; placed: Placed[]; target: React.MutableRefObject<{ pos: THREE.Vector3; ok: boolean }>; camRef: React.MutableRefObject<THREE.Camera | null> }) {
  const camera = useThree(st => st.camera)
  camRef.current = camera
  const mode = useXR(st => st.mode)
  return (
    <>
      <Lights />
      {mode === 'immersive-ar' && <Reticle target={target} />}
      {placed.map(p => { const it = items.find(i => i.key === p.key); return it ? <group key={p.id} position={p.pos} rotation-y={p.yaw}>{it.node}</group> : null })}
    </>
  )
}

/* ---------- page ---------- */
const store = createXRStore({ hitTest: true, domOverlay: true, emulate: false, offerSession: false })

export default function ArPage({ ids }: { ids: string }) {
  const design = useMemo(() => {
    const d: Design = {}
    for (const id of ids.split('.').slice(0, 12)) { const p = byId(id); if (p) d[p.category] = p.id }
    return d
  }, [ids])
  const items = useMemo(() => itemsFor(design), [design])
  const [supported, setSupported] = useState<boolean | null>(null)
  const [inAr, setInAr] = useState(false)
  const [current, setCurrent] = useState(items[0]?.key ?? '')
  const [placed, setPlaced] = useState<Placed[]>([])
  const [lead, setLead] = useState(false)
  const target = useRef({ pos: new THREE.Vector3(), ok: false })
  const camRef = useRef<THREE.Camera | null>(null)
  const nextId = useRef(1)

  useEffect(() => {
    const xr = (navigator as Navigator & { xr?: { isSessionSupported(m: string): Promise<boolean> } }).xr
    if (!xr) { setSupported(false); return }
    xr.isSessionSupported('immersive-ar').then(setSupported).catch(() => setSupported(false))
  }, [])
  useEffect(() => store.subscribe(st => setInAr(st.mode === 'immersive-ar')), [])

  const place = () => {
    if (!target.current.ok || !current) return
    const pos = target.current.pos.clone()
    const cam = camRef.current
    // face the product toward the person holding the phone
    const yaw = cam ? Math.atan2(cam.position.x - pos.x, cam.position.z - pos.z) : 0
    setPlaced(ps => [...ps.filter(p => p.key !== current), { key: current, pos, yaw, id: nextId.current++ }])
    const next = items.find(i => !placed.some(p => p.key === i.key) && i.key !== current)
    if (next) setCurrent(next.key)
  }

  const room = design.bathtub ? ROOMS[2] : ROOMS[1]
  const total = totals(design, 0, room).total
  const session: Session = { room, source: { kind: 'demo' }, budget: Math.max(total, 10000), style: 'modern', design, picks: design }
  const ls = lines(design, room)

  if (!items.length) return (
    <main className="mx-auto max-w-md px-6 py-16 text-center">
      <Logo />
      <h1 className="mt-8 font-serif text-3xl">Nothing to show yet</h1>
      <p className="mt-2 text-ink-2">This AR link has no products. Design your bathroom first, then tap "See it in my bathroom".</p>
      <a href={location.pathname} className="btn-primary mt-6">Design my bathroom</a>
    </main>
  )

  return (
    <div className="flex min-h-screen flex-col bg-cream">
      <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
        <Logo />
        <a href={location.pathname} className="btn-ghost px-3 py-1.5 text-sm"><ArrowLeft size={15} />Designer</a>
      </header>

      <div className="relative h-[62vh] min-h-[360px] w-full bg-sand">
        <Canvas shadows camera={{ position: [1.6, 1.5, 2.6], fov: 50 }} gl={{ alpha: true }}>
          <XR store={store}>
            {!inAr && (
              <>
                {/* preview: the pieces side by side on a neutral floor */}
                <color attach="background" args={['#ece7df']} />
                <Lights />
                <Showroom items={items} />
              </>
            )}
            {inAr && <ArScene items={items} placed={placed} target={target} camRef={camRef} />}
            <XRDomOverlay className="pointer-events-auto">
              {inAr && (
                <div className="fixed inset-x-0 bottom-0 space-y-3 bg-gradient-to-t from-black/70 to-transparent p-4 pb-8 text-white">
                  <p className="text-center text-sm">Point at the floor until the ring appears, then tap <b>Place</b>.</p>
                  <div className="flex gap-2 overflow-x-auto">
                    {items.map(it => (
                      <button key={it.key} onClick={() => setCurrent(it.key)} className={`shrink-0 rounded-full px-3 py-1.5 text-sm ${current === it.key ? 'bg-white text-black' : 'bg-white/20'}`}>
                        {placed.some(p => p.key === it.key) && <Check size={12} className="mr-1 inline" />}{it.label}
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <button onClick={() => setPlaced(ps => ps.slice(0, -1))} className="grid h-12 w-12 place-items-center rounded-full bg-white/20" aria-label="Undo"><Undo2 size={18} /></button>
                    <button onClick={place} className="h-12 flex-1 rounded-full bg-[#b08d57] text-base font-semibold"><Plus size={18} className="mr-1 inline" />Place {items.find(i => i.key === current)?.label}</button>
                    <button onClick={() => { store.getState().session?.end(); setLead(true) }} className="h-12 rounded-full bg-white px-4 text-sm font-semibold text-black">Save</button>
                  </div>
                </div>
              )}
            </XRDomOverlay>
          </XR>
        </Canvas>
        {!inAr && <span className="pointer-events-none absolute left-3 top-3 rounded-full bg-white/85 px-3 py-1 text-xs text-ink-2">3D preview · drag to turn</span>}
      </div>

      <main className="mx-auto w-full max-w-xl flex-1 space-y-4 px-4 py-5">
        <div>
          <h1 className="font-serif text-2xl">See it in your bathroom</h1>
          <p className="text-sm text-ink-2">Your {ls.length} chosen products at real size: {inr(total)} <span className="text-ink-3">(indicative)</span></p>
        </div>
        {supported === null && <p className="flex items-center gap-2 text-sm text-ink-3"><Loader2 size={14} className="animate-spin" />Checking your phone…</p>}
        {supported && (
          <button onClick={() => store.enterAR()} className="btn-primary w-full py-3.5 text-base"><Camera size={18} />Start AR — point at your bathroom floor</button>
        )}
        {supported === false && (
          <p className="flex items-start gap-2 rounded-xl bg-white p-3 text-sm text-ink-2"><Smartphone size={18} className="mt-0.5 shrink-0 text-brass" />AR needs Chrome on an Android phone with Google Play Services for AR. On this device you can turn the 3D preview above.</p>
        )}
        <button onClick={() => setLead(true)} className="btn-ghost w-full">Save this design & get a quote</button>
        {placed.length > 0 && !inAr && <button onClick={() => setPlaced([])} className="btn w-full text-ink-3"><RotateCcw size={14} />Clear placed products</button>}
        <ul className="divide-y divide-line rounded-xl bg-white text-sm">
          {ls.map(l => <li key={l.category} className="flex justify-between gap-3 px-3 py-2"><span className="truncate">{l.product.name.trim()}</span><span className="tabular-nums text-ink-2">{inr(l.cost)}</span></li>)}
        </ul>
      </main>
      {lead && <LeadForm s={session} req={{ source: 'ar', notes: `Tried ${placed.map(p => items.find(i => i.key === p.key)?.label).filter(Boolean).join(', ') || 'the products'} in AR at home.` }} close={() => setLead(false)} />}
    </div>
  )
}
