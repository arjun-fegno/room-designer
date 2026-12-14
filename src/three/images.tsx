import { useSnapshot } from './snapshot'
import { RoomScene, fixturesFor, roomCamera } from './RoomScene'
import type { Room } from '../lib/catalogue'
import type { Design } from '../lib/engine'

// Rendered image of the room: mood "before" ignores the design (existing fixtures only).
export function useRoomImage(room: Room | null, design: Design | null, mood: 'before' | 'after') {
  const f = room ? fixturesFor(room, mood === 'before' ? null : design) : null
  const key = room ? `${room.id}:${mood}:${JSON.stringify(f)}` : null
  return useSnapshot(key, () => ({ scene: <RoomScene room={room!} fixtures={f!} mood={mood} />, cam: roomCamera(room!) }))
}
