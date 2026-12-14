// Dev-only (?prerender): renders the images used when WebGL is unavailable and saves them
// to public/renders via the dev-server endpoint in vite.config.ts. Run: npm run prerender
import { useEffect, useState } from 'react'
import { ROOMS, STYLES } from './lib/catalogue'
import { makePlans, makePlan } from './lib/engine'
import type { Design } from './lib/engine'
import { PRESETS } from './ui/BudgetStep'
import { RoomScene, fixturesFor, roomCamera } from './three/RoomScene'
import { getSnapshot, keyHash, requestSnapshot } from './three/snapshot'
import type { Room } from './lib/catalogue'

function roomJob(room: Room, design: Design | null, mood: 'before' | 'after') {
  const f = fixturesFor(room, mood === 'before' ? null : design)
  const key = `${room.id}:${mood}:${JSON.stringify(f)}` // must match useRoomImage
  requestSnapshot(key, <RoomScene room={room} fixtures={f} mood={mood} />, roomCamera(room))
  return key
}

export default function Prerender() {
  const [status, setStatus] = useState('starting')
  useEffect(() => {
    const keys = new Set<string>()
    keys.add(roomJob(ROOMS[2], makePlan('premium', 800000, 'luxe', ROOMS[2], {}).design, 'after'))
    for (const room of ROOMS) {
      keys.add(roomJob(room, null, 'before'))
      for (const st of STYLES) for (const b of PRESETS) for (const plan of makePlans(b, st.id, room, {}))
        if (plan.fits) keys.add(roomJob(room, plan.design, 'after'))
    }
    const timer = setInterval(async () => {
      const ready = [...keys].filter(k => getSnapshot(k))
      setStatus(`${ready.length}/${keys.size} rendered`)
      if (ready.length < keys.size) return
      clearInterval(timer)
      for (const k of keys) await fetch(`/__save-render?name=${keyHash(k)}`, { method: 'POST', body: getSnapshot(k) })
      await fetch('/__save-render?manifest=1', { method: 'POST', body: JSON.stringify([...keys].map(keyHash)) })
      setStatus(`done: ${keys.size} images saved`)
    }, 500)
    return () => clearInterval(timer)
  }, [])
  return <p id="prerender-status" style={{ padding: 40, fontFamily: 'sans-serif' }}>{status}</p>
}
