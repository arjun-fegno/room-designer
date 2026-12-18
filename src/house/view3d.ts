import { useSyncExternalStore } from 'react'
// Shared 3D camera state, so both the mouse and Aria (voice) can focus a room, zoom or maximise the view
// here: the room the customer is standing in while walking inside (empty when not walking), so Aria knows what "this sink" is
export type Cam = { focus: string | null; zoom: number; max: boolean; tick: number; here?: string }
let cam: Cam = { focus: null, zoom: 1, max: false, tick: 0 }
const subs = new Set<() => void>()
export const getCam = () => cam
export function setCam(p: Partial<Cam>) { cam = { ...cam, ...p, tick: cam.tick + 1 }; subs.forEach(f => f()) }
export const useCam = () => useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f) }, getCam)
