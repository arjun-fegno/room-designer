import { useMemo } from 'react'
import { ftIn, openings } from './house'
import type { HousePlan, HouseRoom, Opening, RoomType } from './house'

export const ROOM_FILL: Record<RoomType, string> = {
  sitout: '#e9e2d4', living: '#f1e7d6', dining: '#efe3cc', kitchen: '#e3ece6', bedroom: '#e8e4ef', bath: '#dceaf0', work: '#ece8df',
  pooja: '#f3e6c8', parking: '#dcdcd8', stairs: '#e6e1d8', passage: '#efeae1', balcony: '#e4ecdf', terrace: '#e1e6dc', upper: '#f1e7d6',
}

const WALL = '#3d3f40', OUT = 0.23, IN = 0.12, LINE = '#55595b', GLASS = '#3d7fc2'
const THIN = 0.025

// Architect-style floor plan: thick walls, door swings, windows, furniture, sizes in feet and inches. Front (road) at the bottom.
// Every floor of the plan, side by side on wide screens.
export function PlanFloors({ plan, className = '', ...rest }: { plan: HousePlan; selected?: string | null; onPick?: (id: string) => void; className?: string; compact?: boolean }) {
  if (plan.floors === 1) return <PlanSvg plan={plan} className={className} {...rest} />
  return <div className={`grid gap-2 ${className}`}>{([0, 1] as const).map(f => <PlanSvg key={f} plan={plan} floor={f} className="h-full w-full" {...rest} />)}</div>
}

export default function PlanSvg({ plan, floor = 0, selected, onPick, className = '', compact = false }: { plan: HousePlan; floor?: 0 | 1; selected?: string | null; onPick?: (id: string) => void; className?: string; compact?: boolean }) {
  const all = useMemo(() => openings(plan), [plan])
  const ops = all.filter(o => o.floor === floor)
  const rooms = plan.rooms.filter(r => r.floor === floor)
  const title = plan.floors === 2 ? (floor === 0 ? 'GROUND FLOOR PLAN' : 'FIRST FLOOR PLAN') : `${plan.name} FLOOR PLAN · ${plan.builtUpSqft.toLocaleString('en-IN')} SQ.FT`
  const Y = (y: number) => plan.depth - y // plan y runs from the road; SVG y runs down the page
  const padL = compact ? 0.5 : 1.3, padT = compact ? 0.5 : 1.3, padB = compact ? (plan.floors === 2 ? 1.3 : 0.9) : 1.9, padR = 0.5
  return (
    <svg viewBox={`${-padL} ${-padT} ${plan.width + padL + padR} ${plan.depth + padT + padB}`} className={className} role="img"
      aria-label={`${plan.name} ${plan.floors === 2 ? (floor === 0 ? 'ground floor' : 'first floor') : 'floor plan'}, ${plan.builtUpSqft} square feet, ${rooms.length} rooms`} style={{ fontFamily: 'ui-sans-serif, system-ui, sans-serif' }}>
      {/* rooms */}
      {rooms.map(r => (
        <rect key={r.id} x={r.x} y={Y(r.y + r.d)} width={r.w} height={r.d} fill={selected === r.id ? '#f3e3c6' : '#ffffff'}
          className={onPick ? 'cursor-pointer transition-[fill] hover:fill-[#f7efe1]' : ''} onClick={onPick ? () => onPick(r.id) : undefined}>
          <title>{r.name}</title>
        </rect>
      ))}
      <g pointerEvents="none">
        {rooms.map(r => <Furniture key={r.id} r={r} Y={Y} />)}
        {/* walls */}
        {rooms.map(r => <rect key={r.id} x={r.x} y={Y(r.y + r.d)} width={r.w} height={r.d} fill="none" stroke={WALL} strokeWidth={r.type === 'balcony' || r.type === 'terrace' ? IN / 2 : IN} />)}
        <rect x={0} y={0} width={plan.width} height={plan.depth} fill="none" stroke={WALL} strokeWidth={OUT} />
        {ops.map((o, i) => <OpeningMark key={i} o={o} plan={plan} Y={Y} />)}
        {/* labels */}
        {rooms.map(r => {
          const fs = Math.min(compact ? 0.42 : 0.36, r.w / 7.5, r.d / 3.2)
          // beds, tables and sofas sit at the back of the room, so their name goes in the front part
          const front = r.type === 'bedroom' || r.type === 'dining' ? 0.26 : r.type === 'living' ? 0.38 : 0.5
          const cx = r.x + r.w / 2, cy = Y(r.y + r.d * front)
          return (
            <g key={r.id}>
              <text x={cx} y={cy - fs * 0.15} fontSize={fs} fontWeight={600} textAnchor="middle" fill="#1c2321" letterSpacing={0.02}>{r.name.toUpperCase()}</text>
              <text x={cx} y={cy + fs * 1.05} fontSize={fs * 0.82} textAnchor="middle" fill="#55595b">{ftIn(r.w)} X {ftIn(r.d)}</text>
            </g>
          )
        })}
        {!compact && <Dimensions plan={plan} />}
        <text x={plan.width / 2} y={plan.depth + (compact ? 0.55 : 0.75)} fontSize={compact ? 0.32 : 0.3} textAnchor="middle" fill="#848b87" letterSpacing={0.08}>ROAD / FRONT</text>
        {(!compact || plan.floors === 2) && <text x={plan.width / 2} y={plan.depth + (compact ? 0.95 : 1.55)} fontSize={compact ? 0.38 : 0.48} fontWeight={700} textAnchor="middle" fill="#1c2321" textDecoration="underline">{title}</text>}
      </g>
    </svg>
  )
}

// Overall width and depth with arrowheads, like a drawing's dimension lines.
function Dimensions({ plan }: { plan: HousePlan }) {
  const a = 0.18
  return (
    <g stroke={GLASS} strokeWidth={THIN} fill={GLASS}>
      <line x1={0} y1={-0.65} x2={plan.width} y2={-0.65} />
      <path d={`M0 -0.65 l${a} ${-a / 2} v${a} z M${plan.width} -0.65 l${-a} ${-a / 2} v${a} z`} />
      {[0, plan.width].map(x => <line key={x} x1={x} y1={-0.9} x2={x} y2={-0.2} />)}
      <text x={plan.width / 2} y={-0.82} fontSize={0.42} textAnchor="middle" stroke="none" fill="#1c2321" fontWeight={600}>{ftIn(plan.width)}</text>
      <line x1={-0.65} y1={0} x2={-0.65} y2={plan.depth} />
      <path d={`M-0.65 0 l${-a / 2} ${a} h${a} z M-0.65 ${plan.depth} l${-a / 2} ${-a} h${a} z`} />
      {[0, plan.depth].map(y => <line key={y} x1={-0.9} y1={y} x2={-0.2} y2={y} />)}
      <text x={-0.82} y={plan.depth / 2} fontSize={0.42} textAnchor="middle" stroke="none" fill="#1c2321" fontWeight={600} transform={`rotate(-90 -0.82 ${plan.depth / 2})`}>{ftIn(plan.depth)}</text>
    </g>
  )
}

// A door: a gap in the wall with the leaf and its swing; a window: a gap with glazing lines.
function OpeningMark({ o, plan, Y }: { o: Opening; plan: HousePlan; Y: (y: number) => number }) {
  const along = o.axis === 'x'
  const cx = o.x, cy = Y(o.y), h = o.width / 2, t = OUT * 1.2
  const gap = along ? <rect x={cx - h} y={cy - t / 2} width={o.width} height={t} fill="#ffffff" /> : <rect x={cx - t / 2} y={cy - h} width={t} height={o.width} fill="#ffffff" />
  if (o.kind === 'gate') return gap
  if (o.kind === 'window') {
    const lines = [-0.06, 0, 0.06]
    return <g>{gap}{lines.map(k => along
      ? <line key={k} x1={cx - h} y1={cy + k} x2={cx + h} y2={cy + k} stroke={GLASS} strokeWidth={THIN * 1.2} />
      : <line key={k} x1={cx + k} y1={cy - h} x2={cx + k} y2={cy + h} stroke={GLASS} strokeWidth={THIN * 1.2} />)}</g>
  }
  // swing into the first room listed (the room this door belongs to)
  const r = plan.rooms.find(x => x.id === o.rooms[0])!
  const into = along ? Math.sign(Y(r.y + r.d / 2) - cy) || -1 : Math.sign(r.x + r.w / 2 - cx) || 1
  const w = o.width
  const d = along
    ? `M${cx - h} ${cy} L${cx - h} ${cy + into * w} A${w} ${w} 0 0 ${into > 0 ? 0 : 1} ${cx + h} ${cy}`
    : `M${cx} ${cy - h} L${cx + into * w} ${cy - h} A${w} ${w} 0 0 ${into > 0 ? 1 : 0} ${cx} ${cy + h}`
  return <g>{gap}<path d={d} fill="none" stroke={LINE} strokeWidth={THIN} /></g>
}

// Simple furniture symbols, placed against the back wall (the side away from the road).
function Furniture({ r, Y }: { r: HouseRoom; Y: (y: number) => number }) {
  const top = Y(r.y + r.d) + IN, left = r.x + IN, right = r.x + r.w - IN, bottom = Y(r.y) - IN, w = right - left, d = bottom - top
  const st = { fill: 'none', stroke: LINE, strokeWidth: THIN }
  const cx = (left + right) / 2
  switch (r.type) {
    case 'bedroom': {
      const bw = Math.min(1.6, w * 0.55), bd = Math.min(2, d * 0.55)
      const bx = cx - bw / 2 + Math.min(0.3, w * 0.08)
      return <g>
        <rect x={bx} y={top} width={bw} height={bd} {...st} fill="#f7f4ee" />
        <rect x={bx} y={top} width={bw} height={0.08} fill={LINE} />
        {[0.08, 0.52].map(k => <rect key={k} x={bx + bw * k} y={top + 0.14} width={bw * 0.4} height={0.32} rx={0.05} {...st} fill="#8fae5a" fillOpacity={0.55} />)}
        <path d={`M${bx} ${top + bd * 0.42} H${bx + bw}`} {...st} />
        {[-0.35, bw + 0.05].map(k => <rect key={k} x={bx + k} y={top + 0.05} width={0.3} height={0.35} {...st} />)}
        <rect x={left} y={top} width={Math.min(0.6, w * 0.18)} height={Math.min(1.8, d * 0.6)} {...st} fill="#f1ede6" />
        <line x1={left} y1={top} x2={left + Math.min(0.6, w * 0.18)} y2={top + Math.min(1.8, d * 0.6)} {...st} />
      </g>
    }
    case 'living': {
      const sw = Math.min(2.6, w * 0.6), sx = cx - sw / 2
      return <g>
        <path d={`M${sx} ${top + 0.05} h${sw} v0.8 h-0.8 v${Math.min(1.4, d * 0.3)} h-0.0 M${sx} ${top + 0.05} v0.8 h${sw - 0.8}`} {...st} fill="#dfe6e8" />
        <rect x={sx + 0.1} y={top + 0.1} width={sw - 0.2} height={0.25} {...st} />
        <rect x={cx - 0.5} y={top + 1.15} width={1} height={0.55} rx={0.08} {...st} fill="#f7f4ee" />
        <rect x={cx - 0.9} y={bottom - 0.35} width={1.8} height={0.25} {...st} fill="#cbbfa9" />
      </g>
    }
    case 'dining': {
      const tw = Math.min(1.8, w * 0.5), td = Math.min(0.95, d * 0.3), tx = cx - tw / 2, ty = top + d * 0.35
      return <g>
        <rect x={tx} y={ty} width={tw} height={td} rx={0.05} {...st} fill="#efe3cc" />
        {[0.2, 0.5, 0.8].flatMap(k => [ty - 0.4, ty + td + 0.05].map(y => <rect key={`${k}${y}`} x={tx + tw * k - 0.18} y={y} width={0.36} height={0.35} rx={0.06} {...st} />))}
      </g>
    }
    case 'kitchen': {
      const c = 0.6
      return <g>
        <path d={`M${left} ${top} H${right} V${top + c} H${left + c} V${bottom - 0.3} H${left} Z`} {...st} fill="#eef1ef" />
        {[[0, 0], [0.28, 0], [0, 0.26], [0.28, 0.26]].map(([dx, dy], i) => <circle key={i} cx={right - 1.1 + dx} cy={top + 0.17 + dy} r={0.09} {...st} />)}
        <rect x={left + 0.1} y={top + d * 0.4} width={c - 0.2} height={0.75} rx={0.05} {...st} />
        <rect x={left + 0.17} y={top + d * 0.4 + 0.08} width={c - 0.34} height={0.59} rx={0.05} {...st} />
        <rect x={right - 0.65} y={bottom - 0.7} width={0.6} height={0.6} {...st} />
      </g>
    }
    case 'bath':
      return <g>
        <rect x={left + 0.1} y={top} width={0.45} height={0.18} {...st} fill="#f4f6f7" />
        <ellipse cx={left + 0.325} cy={top + 0.46} rx={0.19} ry={0.27} {...st} fill="#f4f6f7" />
        <path d={`M${right - 0.55} ${top} a0.27 0.27 0 0 0 0.54 0 Z`} {...st} fill="#f4f6f7" />
        {d > 1.8 && <g><rect x={right - Math.min(0.9, w * 0.45)} y={bottom - 0.9} width={Math.min(0.9, w * 0.45)} height={0.9} {...st} />
          <path d={`M${right - Math.min(0.9, w * 0.45)} ${bottom - 0.9} L${right} ${bottom} M${right} ${bottom - 0.9} L${right - Math.min(0.9, w * 0.45)} ${bottom}`} {...st} stroke="#c0392b" strokeOpacity={0.55} /></g>}
      </g>
    case 'work':
      return <g><rect x={left + 0.1} y={top + 0.05} width={0.6} height={0.6} {...st} /><circle cx={left + 0.4} cy={top + 0.35} r={0.2} {...st} /></g>
    case 'sitout':
      return <g>{[-0.45, 0.45].map(k => <circle key={k} cx={cx + k} cy={top + d * 0.45} r={0.22} {...st} fill="#efe3cc" />)}</g>
    case 'parking': { // a car seen from above
      const cw = Math.min(1.8, w * 0.7), cd = Math.min(4.2, d * 0.85), x0 = cx - cw / 2, y0 = top + (d - cd) / 2
      return <g><rect x={x0} y={y0} width={cw} height={cd} rx={0.4} {...st} fill="#eceeef" /><rect x={x0 + 0.15} y={y0 + cd * 0.22} width={cw - 0.3} height={cd * 0.18} rx={0.1} {...st} /><rect x={x0 + 0.15} y={y0 + cd * 0.62} width={cw - 0.3} height={cd * 0.14} rx={0.1} {...st} /></g>
    }
    case 'pooja':
      return <g><rect x={cx - Math.min(0.6, w * 0.3)} y={top} width={Math.min(1.2, w * 0.6)} height={Math.min(0.45, d * 0.5)} {...st} fill="#f3e6c8" /><circle cx={cx} cy={top + Math.min(0.22, d * 0.25)} r={0.08} fill="#c9a55c" /></g>
    case 'stairs': { // treads with the walking line, like a drawing
      const n = 9, sd = d / n
      return <g>
        {Array.from({ length: n + 1 }, (_, i) => <line key={i} x1={left} y1={top + i * sd} x2={right} y2={top + i * sd} {...st} />)}
        <line x1={cx} y1={bottom - 0.1} x2={cx} y2={top + 0.25} {...st} stroke={GLASS} />
        <path d={`M${cx - 0.12} ${top + 0.42} L${cx} ${top + 0.22} L${cx + 0.12} ${top + 0.42}`} {...st} stroke={GLASS} />
      </g>
    }
    case 'balcony':
      return <line x1={r.x} y1={Y(r.y) - 0.06} x2={r.x + r.w} y2={Y(r.y) - 0.06} stroke={LINE} strokeWidth={THIN * 2} strokeDasharray="0.15 0.08" />
    case 'terrace':
      return <g opacity={0.35}><clipPath id={`clip-${r.floor}-${r.id}`}><rect x={left} y={top} width={w} height={d} /></clipPath>
        <g clipPath={`url(#clip-${r.floor}-${r.id})`}>{Array.from({ length: Math.ceil((w + d) / 0.6) }, (_, i) => <line key={i} x1={left + i * 0.6} y1={top} x2={left + i * 0.6 - d} y2={bottom} {...st} />)}</g></g>
    case 'upper':
      return <g><rect x={cx - Math.min(1, w * 0.35)} y={top + 0.1} width={Math.min(2, w * 0.7)} height={0.75} rx={0.08} {...st} fill="#dfe6e8" /><rect x={cx - 0.4} y={top + 1.1} width={0.8} height={0.45} rx={0.06} {...st} /></g>
    default:
      return null
  }
}
