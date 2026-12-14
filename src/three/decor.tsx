// Styling props (not products, never priced): plants, bottles, rug, pendant lights, outdoor view.
import { useMemo } from 'react'
import * as THREE from 'three'

function rng(seed: number) {
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
}

const leafGeo = (() => {
  const s = new THREE.Shape()
  s.moveTo(0, 0); s.quadraticCurveTo(0.03, 0.05, 0, 0.11); s.quadraticCurveTo(-0.03, 0.05, 0, 0)
  return new THREE.ShapeGeometry(s, 6)
})()

// Potted plant: stone pot + a few hundred instanced leaves on arching stems.
export function Plant({ seed = 3, height = 0.9, pot = '#d9d0c3', potH = 0.42, potR = 0.16 }: { seed?: number; height?: number; pot?: string; potH?: number; potR?: number }) {
  const { mesh, potGeo } = useMemo(() => {
    const r = rng(seed)
    const n = 260
    const m = new THREE.InstancedMesh(leafGeo, new THREE.MeshStandardMaterial({ color: '#4f7a3a', roughness: 0.6, side: THREE.DoubleSide }), n)
    const o = new THREE.Object3D(), c = new THREE.Color()
    for (let i = 0; i < n; i++) {
      const stem = i % 9, a = (stem / 9) * Math.PI * 2 + r() * 0.4, t = r()
      const reach = 0.12 + 0.22 * t
      o.position.set(Math.cos(a) * reach, potH + height * (0.15 + 0.85 * t) - reach * reach * 1.2, Math.sin(a) * reach)
      o.rotation.set(r() * Math.PI, r() * Math.PI * 2, r() * Math.PI)
      o.scale.setScalar(0.8 + r() * 0.9)
      o.updateMatrix(); m.setMatrixAt(i, o.matrix)
      m.setColorAt(i, c.setHSL(0.26 + r() * 0.06, 0.45, 0.22 + r() * 0.16))
    }
    const pts = [[0, 0], [potR * 0.75, 0], [potR, potH * 0.5], [potR * 1.05, potH], [potR * 0.95, potH], [0, potH * 0.9]]
    return { mesh: m, potGeo: new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 40) }
  }, [seed, height, potH, potR])
  return (
    <group>
      <mesh geometry={potGeo}><meshStandardMaterial color={pot} roughness={0.9} /></mesh>
      <primitive object={mesh} />
    </group>
  )
}

export function Bottles({ tint = '#5a3417' }: { tint?: string }) {
  return (
    <group>
      {[[-0.12, 0.2, tint], [-0.04, 0.16, '#222'], [0.05, 0.22, tint]].map(([x, h, c], i) => (
        <group key={i} position={[x as number, 0, 0]}>
          <mesh position={[0, (h as number) / 2, 0]}><cylinderGeometry args={[0.03, 0.03, h as number, 20]} /><meshPhysicalMaterial color={c as string} roughness={0.15} transmission={0.3} thickness={0.02} /></mesh>
          <mesh position={[0, (h as number) + 0.02, 0]}><cylinderGeometry args={[0.008, 0.012, 0.04, 10]} /><meshStandardMaterial color="#111" /></mesh>
        </group>
      ))}
    </group>
  )
}

function fuzzTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256
  const x = c.getContext('2d')!, r = rng(9)
  x.fillStyle = '#b9a58f'; x.fillRect(0, 0, 256, 256)
  for (let i = 0; i < 9000; i++) { x.fillStyle = `hsl(30, 18%, ${52 + r() * 22}%)`; x.fillRect(r() * 256, r() * 256, 1.5, 1.5) }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(4, 3); t.colorSpace = THREE.SRGBColorSpace
  return t
}

export function Rug({ w = 1.4, d = 0.8 }: { w?: number; d?: number }) {
  const map = useMemo(fuzzTexture, [])
  return <mesh position={[0, 0.006, 0]}><boxGeometry args={[w, 0.012, d]} /><meshStandardMaterial map={map} roughness={1} /></mesh>
}

// Glass globe pendant on a thin cord with a warm filament bulb.
export function Pendant({ drop = 0.8, light = true }: { drop?: number; light?: boolean }) {
  return (
    <group>
      <mesh position={[0, -drop / 2, 0]}><cylinderGeometry args={[0.003, 0.003, drop, 6]} /><meshStandardMaterial color="#3a2f25" /></mesh>
      <mesh position={[0, -drop - 0.09, 0]}><sphereGeometry args={[0.1, 32, 16]} /><meshPhysicalMaterial color="#f3e3c8" transparent opacity={0.28} roughness={0.05} /></mesh>
      <mesh position={[0, -drop - 0.07, 0]}><sphereGeometry args={[0.022, 16, 8]} /><meshStandardMaterial color="#fff" emissive="#ffb35c" emissiveIntensity={8} toneMapped={false} /></mesh>
      {light && <pointLight position={[0, -drop - 0.07, 0]} color="#ffb36b" intensity={0.6} distance={2.5} decay={2} />}
    </group>
  )
}

// Soft-focus garden seen through the window (gradient sky + blurred foliage).
export function gardenTexture() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512
  const x = c.getContext('2d')!, r = rng(21)
  const g = x.createLinearGradient(0, 0, 0, 512); g.addColorStop(0, '#fbf4e6'); g.addColorStop(0.55, '#ece3cc'); g.addColorStop(1, '#b8bf9c')
  x.fillStyle = g; x.fillRect(0, 0, 1024, 512)
  x.filter = 'blur(10px)'
  for (let i = 0; i < 220; i++) { x.fillStyle = `hsla(${70 + r() * 40}, 22%, ${45 + r() * 30}%, .4)`; x.beginPath(); x.arc(r() * 1024, 120 + r() * 400, 20 + r() * 50, 0, 7); x.fill() }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace
  return t
}
