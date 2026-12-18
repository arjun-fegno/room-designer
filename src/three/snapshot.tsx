// One hidden WebGL canvas renders scenes to JPEG data URLs on demand (product thumbnails,
// before/after images, summary). Keeps the page to two WebGL contexts at most.
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import type * as THREE from 'three'
import type { CamPose } from './RoomScene'

import manifest from '../renders-manifest.json'

// WebGL can be disabled (locked-down laptops, some VMs). Then we serve pre-rendered images instead.
export const WEBGL = (() => {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')) } catch { return false }
})()
export const keyHash = (k: string) => {
  let h = 2166136261
  for (let i = 0; i < k.length; i++) { h ^= k.charCodeAt(i); h = Math.imul(h, 16777619) }
  return (h >>> 0).toString(36) + k.length.toString(36)
}
const prerendered = new Set<string>(manifest as string[])
const staticUrl = (key: string) => (prerendered.has(keyHash(key)) ? `renders/${keyHash(key)}.jpg` : undefined)

type Job = { key: string; scene: ReactNode; cam: CamPose; size: [number, number] }
const done = new Map<string, string>()
const queue: Job[] = []
const subs = new Set<() => void>()
let version = 0
const emit = () => { version++; subs.forEach(f => f()) }
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f) } }

export function requestSnapshot(key: string, scene: ReactNode, cam: CamPose, size: [number, number] = [1200, 800]) {
  if (!WEBGL) return
  if (done.has(key) || queue.some(j => j.key === key)) return
  // newest room render first so the user sees their latest change quickly
  if (size[0] >= 1000) queue.unshift({ key, scene, cam, size }); else queue.push({ key, scene, cam, size })
  emit()
}

export const getSnapshot = (key: string) => done.get(key)

// Returns the image for `key`, or the last image this hook showed while the new one renders.
export function useSnapshot(key: string | null, make: () => { scene: ReactNode; cam: CamPose }, size?: [number, number]) {
  useSyncExternalStore(subscribe, () => version)
  const last = useRef<string | undefined>(undefined)
  useEffect(() => { if (key && !done.has(key)) { const m = make(); requestSnapshot(key, m.scene, m.cam, size) } }, [key])
  if (!WEBGL) {
    const url = key ? staticUrl(key) : undefined
    return { url, pending: false, unavailable: !!key && !url }
  }
  const url = key ? done.get(key) : undefined
  if (url) last.current = url
  return { url: url ?? last.current, pending: !!key && !url, unavailable: false }
}

// The canvas renders at SUPERSAMPLE x the output size; averaging it down gives clean, photo-like edges.
const SUPERSAMPLE = 1.75
function downscale(src: HTMLCanvasElement, [w, h]: [number, number]) {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  const x = c.getContext('2d')!
  x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'
  x.drawImage(src, 0, 0, w, h)
  return c.toDataURL('image/jpeg', 0.9)
}

function Runner() {
  const [job, setJob] = useState<Job | null>(null)
  const frames = useRef({ key: '', n: 0 }) // counts frames rendered for the current job only
  const { gl, camera, size } = useThree()
  useEffect(() => subscribe(() => setJob(j => j ?? queue[0] ?? null)), [])
  useEffect(() => { if (!job && queue[0]) setJob(queue[0]) })
  useEffect(() => {
    if (!job) return
    gl.setSize(job.size[0], job.size[1], false)
    const cam = camera as THREE.PerspectiveCamera
    cam.aspect = job.size[0] / job.size[1]
    cam.fov = job.cam.fov ?? 40
    cam.position.set(...job.cam.pos)
    cam.lookAt(...job.cam.target)
    cam.updateProjectionMatrix()
    frames.current = { key: job.key, n: 0 } // camera + scene are ready from here
  }, [job, size])
  // Priority 2: runs after the post-processing composer has drawn this frame.
  useFrame(() => {
    if (!job || frames.current.key !== job.key || ++frames.current.n < 4) return // let env, shadows, AO settle
    done.set(job.key, downscale(gl.domElement, job.size))
    const i = queue.findIndex(j => j.key === job.key)
    if (i >= 0) queue.splice(i, 1)
    setJob(queue[0] ?? null)
    emit()
  }, 2)
  return job ? <group key={job.key}>{job.scene}</group> : null
}

export function Snapshotter() {
  if (!WEBGL) return null
  return (
    <div aria-hidden style={{ position: 'fixed', left: -3000, top: 0, width: 1200, height: 800, pointerEvents: 'none' }}>
      <Canvas dpr={SUPERSAMPLE} shadows="soft" flat gl={{ preserveDrawingBuffer: true, antialias: false, alpha: false }} camera={{ fov: 40 }}>
        <Runner />
      </Canvas>
    </div>
  )
}
