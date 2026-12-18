import { Suspense, useMemo } from 'react'
import { Box3, Vector3 } from 'three'
import { Canvas, useLoader } from '@react-three/fiber'
import { Bounds, ContactShadows, OrbitControls } from '@react-three/drei'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { RenderBoundary } from '../ui/common'

// Poly Haven's glTF files name their textures "textures/x.jpg", but the files live in a sibling jpg folder.
const fixUrl = (u: string) => u.replace(/\/Models\/gltf\/(\w+)\/([^/]+)\/textures\/([^/?]+)$/, '/Models/jpg/$1/$2/$3')

// A model scaled to fit a footprint (metres) and stood on the floor, for placing in a room.
export function FittedModel({ url, size, color }: { url: string; size: number; color?: string }) {
  const gltf = useLoader(GLTFLoader, url, l => { l.manager.setURLModifier(fixUrl); l.setCrossOrigin('anonymous') })
  const obj = useMemo(() => {
    const o = gltf.scene.clone(), b = new Box3().setFromObject(o), d = b.getSize(new Vector3()), c = b.getCenter(new Vector3())
    const k = size / Math.max(d.x, d.z, 0.01)
    o.position.set(-c.x * k, -b.min.y * k, -c.z * k); o.scale.setScalar(k)
    o.traverse(m => {
      m.castShadow = true
      const mesh = m as unknown as { material?: { clone: () => { color?: { set: (c: string) => void; multiply?: unknown } } } & { color?: unknown } }
      // a chosen colour tints the fabric/wood: clone so other copies keep theirs
      if (color && mesh.material && 'color' in mesh.material) { const mat = mesh.material.clone(); mat.color?.set(color); (m as unknown as { material: unknown }).material = mat }
    })
    return o
  }, [gltf, size, color])
  return <primitive object={obj} />
}

function Model({ url }: { url: string }) {
  const gltf = useLoader(GLTFLoader, url, l => { l.manager.setURLModifier(fixUrl); l.setCrossOrigin('anonymous') })
  return <primitive object={gltf.scene.clone()} />
}

// A furniture piece's 3D model you can turn with the mouse or a finger.
export default function Model3D({ url, className = 'h-72' }: { url: string; className?: string }) {
  return (
    <div className={`relative overflow-hidden rounded-2xl bg-gradient-to-b from-white to-cream ${className}`}>
      <RenderBoundary>
        <Canvas camera={{ position: [2, 1.4, 2.4], fov: 40 }} dpr={[1, 2]}>
          <Suspense fallback={null}>
            <Bounds fit clip observe margin={1.3}><Model url={url} /></Bounds>
            <ContactShadows position={[0, 0, 0]} opacity={0.35} scale={6} blur={2.4} far={2} />
          </Suspense>
          <hemisphereLight args={['#ffffff', '#d8cfc0', 1.4]} />
          <directionalLight position={[3, 5, 2]} intensity={1.6} />
          <directionalLight position={[-3, 2, -2]} intensity={0.5} />
          <OrbitControls makeDefault autoRotate autoRotateSpeed={1.2} enablePan={false} />
        </Canvas>
      </RenderBoundary>
      <span className="pointer-events-none absolute bottom-2 left-2 rounded-full bg-white/80 px-2 py-0.5 text-[11px] text-ink-2">3D · drag to turn</span>
    </div>
  )
}
