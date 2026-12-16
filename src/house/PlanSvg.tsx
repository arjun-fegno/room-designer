import type { HousePlan, RoomType } from './house'

export const ROOM_FILL: Record<RoomType, string> = {
  sitout: '#e9e2d4', living: '#f1e7d6', dining: '#efe3cc', kitchen: '#e3ece6', bedroom: '#e8e4ef', bath: '#dceaf0', work: '#ece8df',
}

// Top-down floor plan; the road (front) is at the bottom.
export default function PlanSvg({ plan, selected, onPick, className = '' }: { plan: HousePlan; selected?: string | null; onPick?: (id: string) => void; className?: string }) {
  const pad = 0.4
  return (
    <svg viewBox={`${-pad} ${-pad} ${plan.width + 2 * pad} ${plan.depth + 2 * pad}`} className={className} role="img" aria-label={`${plan.name} floor plan, ${plan.builtUpSqft} sq.ft`}>
      <g transform={`translate(0 ${plan.depth}) scale(1 -1)`}>
        {plan.rooms.map(r => (
          <rect key={r.id} x={r.x} y={r.y} width={r.w} height={r.d} fill={selected === r.id ? '#b08d57' : ROOM_FILL[r.type]} stroke="#1c2321" strokeWidth={0.12}
            className={onPick ? 'cursor-pointer hover:opacity-80' : ''} onClick={onPick ? () => onPick(r.id) : undefined} />
        ))}
      </g>
      {plan.rooms.map(r => {
        const fs = Math.min(0.55, r.w / 6, r.d / 3)
        return (
          <text key={r.id} x={r.x + r.w / 2} y={plan.depth - (r.y + r.d / 2)} fontSize={fs} textAnchor="middle" dominantBaseline="middle" fill={selected === r.id ? '#fff' : '#1c2321'} className="pointer-events-none font-sans">
            {r.name}
            <tspan x={r.x + r.w / 2} dy={fs * 1.2} fontSize={fs * 0.75} opacity={0.6}>{Math.round(r.w * 3.281)}′×{Math.round(r.d * 3.281)}′</tspan>
          </text>
        )
      })}
      <text x={plan.width / 2} y={plan.depth + pad * 0.8} fontSize={0.35} textAnchor="middle" fill="#848b87">road / front</text>
    </svg>
  )
}
