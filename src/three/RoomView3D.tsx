import { useState } from 'react'
import { Canvas } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { CATEGORIES } from '../lib/catalogue'
import type { Category, Room } from '../lib/catalogue'
import type { Design } from '../lib/engine'
import { RoomScene, fixturesFor, roomCamera } from './RoomScene'

export default function RoomView3D({ room, design, onPick }: { room: Room; design: Design; onPick: (c: Category) => void }) {
  const [hover, setHover] = useState<Category | null>(null)
  const cam = roomCamera(room)
  return (
    <div className="relative h-full w-full" style={{ cursor: hover ? 'pointer' : 'grab' }}>
      <Canvas frameloop="demand" shadows="soft" flat dpr={[1, 1.5]} gl={{ antialias: false }} camera={{ position: cam.pos, fov: cam.fov }}>
        <RoomScene room={room} fixtures={fixturesFor(room, design)} onPick={onPick} onHover={setHover} />
        <OrbitControls target={cam.target} enablePan={false} minDistance={1.5} maxDistance={6}
          minPolarAngle={0.5} maxPolarAngle={1.62} minAzimuthAngle={-0.9} maxAzimuthAngle={0.9} />
      </Canvas>
      <div className="pointer-events-none absolute left-3 top-3 rounded-full bg-white/85 px-3 py-1 text-xs text-ink-2 shadow-sm backdrop-blur">
        {hover ? <>Click to change <b>{CATEGORIES.find(c => c.id === hover)!.name}</b></> : 'Drag to orbit · scroll to zoom · click any fixture to swap it'}
      </div>
    </div>
  )
}
