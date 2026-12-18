import type React from 'react'
import { useMemo } from 'react'
import { ftIn, openings } from './house'
import type { HousePlan, HouseRoom, Opening, RoomType } from './house'

export const ROOM_FILL: Record<RoomType, string> = {
  sitout: '#e9e2d4', living: '#f1e7d6', dining: '#efe3cc', kitchen: '#e3ece6', bedroom: '#e8e4ef', bath: '#dceaf0', work: '#ece8df',
  pooja: '#f3e6c8', parking: '#dcdcd8', stairs: '#e6e1d8', passage: '#efeae1', balcony: '#e4ecdf', terrace: '#e1e6dc', upper: '#f1e7d6', study: '#e6ebe4', store: '#e4e0d8',
}

const WALL = '#141617', OUT = 0.23, IN = 0.115, LINE = '#2b2e30', GLASS = '#2b2e30', DIM = '#6b7072'
const THIN = 0.025
const FONT = 'system-ui, -apple-system, sans-serif' // the same font for measuring (canvas) and drawing (SVG)
// the real width of a text at font size 1 (plan units), measured by drawing it in a hidden SVG exactly as the plan does
// (browsers draw very small SVG text wider than a canvas measures it, so the canvas is not enough)
let probe: SVGTextElement | null = null
const widths = new Map<string, number>()
function textW(t: string, weight = 600, spacing = 0.02) {
  const k = weight + t
  if (!widths.has(k)) {
    let w = t.length * 0.7 + spacing * t.length
    if (typeof document !== 'undefined') {
      if (!probe) {
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
        svg.setAttribute('viewBox', '0 0 10 10'); svg.setAttribute('width', '400'); svg.setAttribute('height', '400')
        svg.style.cssText = `position:absolute;left:-9999px;top:0;visibility:hidden;font-family:${FONT}`
        probe = document.createElementNS('http://www.w3.org/2000/svg', 'text'); probe.setAttribute('font-size', '0.4')
        svg.appendChild(probe); document.body.appendChild(svg)
      }
      probe.setAttribute('font-weight', String(weight)); probe.setAttribute('letter-spacing', String(spacing)); probe.textContent = t
      const m = probe.getComputedTextLength() / 0.4
      if (m > 0) w = m
    }
    widths.set(k, w)
  }
  return widths.get(k)!
}

// Architect-style floor plan: thick walls, door swings, windows, furniture, sizes in feet and inches. Front (road) at the bottom.
// Every floor of the plan, side by side on wide screens.
export function PlanFloors({ plan, className = '', ...rest }: { plan: HousePlan; selected?: string | null; onPick?: (id: string) => void; className?: string; compact?: boolean; facing?: string; draw?: boolean }) {
  if (plan.floors === 1) return <PlanSvg plan={plan} className={className} {...rest} />
  return <div className={`grid gap-2 ${className}`}>{([0, 1] as const).map(f => <PlanSvg key={f} plan={plan} floor={f} className="h-full w-full" {...rest} />)}</div>
}

export default function PlanSvg({ plan, floor = 0, selected, onPick, className = '', compact = false, facing, draw }: { facing?: string; draw?: boolean; plan: HousePlan; floor?: 0 | 1; selected?: string | null; onPick?: (id: string) => void; className?: string; compact?: boolean }) {
  const all = useMemo(() => openings(plan), [plan])
  const ops = all.filter(o => o.floor === floor)
  const rooms = plan.rooms.filter(r => r.floor === floor)
  const title = plan.floors === 2 ? (floor === 0 ? 'GROUND FLOOR PLAN' : 'FIRST FLOOR PLAN') : `${plan.name} FLOOR PLAN · ${plan.builtUpSqft.toLocaleString('en-IN')} SQ.FT`
  // like a real drawing: one text size for the whole plan, picked so the longest name fits its room; the drawing then scales as one picture
  const fit = (r: HouseRoom) => Math.min((r.w - IN - 0.5) / textW(r.name.toUpperCase()), r.d / 3.4)
  const big = rooms.filter(r => r.w * r.d >= 5 && r.w >= 1.8 && r.d >= 1.8) // narrow passages do not set the text size
  const labelFs = Math.min(compact ? 0.5 : 0.42, ...(big.length ? big : rooms).map(fit))
  const Y = (y: number) => plan.depth - y // plan y runs from the road; SVG y runs down the page
  const padL = compact ? 0.5 : 1.9, padT = compact ? 0.5 : 1.9, padB = compact ? (plan.floors === 2 ? 1.3 : 0.9) : 1.9, padR = 0.5
  return (
    <svg viewBox={`${-padL} ${-padT} ${plan.width + padL + padR} ${plan.depth + padT + padB}`} className={`${className}${draw ? ' plan-draw' : ''}`} role="img"
      aria-label={`${plan.name} ${plan.floors === 2 ? (floor === 0 ? 'ground floor' : 'first floor') : 'floor plan'}, ${plan.builtUpSqft} square feet, ${rooms.length} rooms`} style={{ fontFamily: FONT }}>
      {/* rooms */}
      {rooms.map(r => (
        <rect key={r.id} x={r.x} y={Y(r.y + r.d)} width={r.w} height={r.d} fill={selected === r.id ? '#f3e3c6' : '#ffffff'}
          className={onPick ? 'cursor-pointer transition-[fill] hover:fill-[#f7efe1]' : ''} onClick={onPick ? () => onPick(r.id) : undefined}>
          <title>{r.name}</title>
        </rect>
      ))}
      <g pointerEvents="none">
        {/* walls */}
        {rooms.map((r, i) => <rect key={r.id} className="pd-wall" pathLength={1} style={{ '--i': i } as React.CSSProperties} x={r.x} y={Y(r.y + r.d)} width={r.w} height={r.d} fill="none" stroke={WALL} strokeLinejoin="miter" strokeWidth={r.type === 'balcony' || r.type === 'terrace' ? IN / 2 : IN} />)}
        <rect className="pd-outer" pathLength={1} x={-OUT / 2 + IN / 2} y={-OUT / 2 + IN / 2} width={plan.width + OUT - IN} height={plan.depth + OUT - IN} fill="none" stroke={WALL} strokeLinejoin="miter" strokeWidth={OUT} />
        {ops.map((o, i) => <g key={i} className="pd-open" style={{ '--n': i % 12 } as React.CSSProperties}><OpeningMark o={o} plan={plan} Y={Y} /></g>)}
        {/* labels */}
        {rooms.map(r => {
          // like a draughtsman: try the centre first, then other spots in the room, and use the first one
          // where the text stays clear of every door swing and inside the walls (plan units, y up from the road)
          // a door swings only into the first room it lists (the same rule OpeningMark draws with)
          const swings = ops.filter(o => o.kind !== 'window' && o.kind !== 'gate' && swingRoom(o, plan) === r.id).map(o => {
            const into = o.axis === 'x' ? Math.sign(r.y + r.d / 2 - o.y) || 1 : Math.sign(r.x + r.w / 2 - o.x) || 1
            return o.axis === 'x'
              ? { x0: o.x - o.width / 2, x1: o.x + o.width / 2, y0: Math.min(o.y, o.y + into * o.width), y1: Math.max(o.y, o.y + into * o.width) }
              : { x0: Math.min(o.x, o.x + into * o.width), x1: Math.max(o.x, o.x + into * o.width), y0: o.y - o.width / 2, y1: o.y + o.width / 2 }
          })
          const m = IN / 2 + 0.22, w0 = r.x + m, w1 = r.x + r.w - m, d0 = r.y + m, d1 = r.y + r.d - m
          let place: { cx: number; cy: number; fs: number; size: boolean } | null = null
          for (const f of [1, 0.85, 0.7]) {
            const fs = Math.min(labelFs, fit(r) / 0.8) * f
            for (const size of [true, false]) {
              const tw = Math.max(textW(r.name.toUpperCase()), size ? textW(`${ftIn(r.w)} × ${ftIn(r.d)}`, 400, 0) * 0.78 : 0) * fs + 0.1, th = fs * (size ? 2.2 : 1.2)
              // spots on a fine grid, nearest the centre first
              const mx = (w0 + w1) / 2, my = (d0 + d1) / 2, spots: [number, number][] = []
              for (let i = 0; i <= 8; i++) for (let k = 0; k <= 8; k++) spots.push([w0 + tw / 2 + (w1 - w0 - tw) * i / 8, d0 + th / 2 + (d1 - d0 - th) * k / 8])
              spots.sort((p, q) => Math.hypot(p[0] - mx, p[1] - my) - Math.hypot(q[0] - mx, q[1] - my))
              for (const [cx, cy] of spots) {
                const b = { x0: cx - tw / 2, x1: cx + tw / 2, y0: cy - th / 2, y1: cy + th / 2 }
                if (b.x0 < w0 - 0.01 || b.x1 > w1 + 0.01 || b.y0 < d0 - 0.01 || b.y1 > d1 + 0.01) continue
                if (swings.some(sw => b.x0 < sw.x1 && b.x1 > sw.x0 && b.y0 < sw.y1 && b.y1 > sw.y0)) continue
                place = { cx, cy, fs, size }; break
              }
              if (place) break
            }
            if (place) break
          }
          place ??= { cx: r.x + r.w / 2, cy: r.y + r.d / 2, fs: Math.min(labelFs, fit(r)), size: false }
          const fs = place.fs, small = !place.size
          const cx = place.cx, cy = Y(place.cy) // centre of the text block
          return (
            <g key={r.id} className="pd-text" style={{ '--n': rooms.indexOf(r) } as React.CSSProperties}>
              <text x={cx} y={small ? cy + fs * 0.35 : cy - fs * 0.25} fontSize={fs} fontWeight={600} textAnchor="middle" fill="#1c2321" letterSpacing={0.02}>{r.name.toUpperCase()}</text>
              {!small && <text x={cx} y={cy + fs * 0.95} fontSize={fs * 0.78} textAnchor="middle" fill={DIM}>{ftIn(r.w)} × {ftIn(r.d)}</text>}
            </g>
          )
        })}
        {!compact && <g className="pd-dim"><Dimensions plan={plan} rooms={rooms} /></g>}
        {!compact && facing && <NorthArrow x={plan.width + 0.05} y={-1.35} facing={facing} />}
        <text x={plan.width / 2} y={plan.depth + (compact ? 0.55 : 0.75)} fontSize={compact ? 0.32 : 0.3} textAnchor="middle" fill="#848b87" letterSpacing={0.08}>ROAD / FRONT</text>
        {(!compact || plan.floors === 2) && <text x={plan.width / 2} y={plan.depth + (compact ? 0.95 : 1.55)} fontSize={compact ? 0.38 : 0.48} fontWeight={700} textAnchor="middle" fill="#1c2321" textDecoration="underline">{title}</text>}
      </g>
    </svg>
  )
}

// Overall width and depth with arrowheads, like a drawing's dimension lines.
function Dimensions({ plan, rooms }: { plan: HousePlan; rooms: HousePlan['rooms'] }) {
  const a = 0.18, Y = (y: number) => plan.depth - y
  const xs = [...new Set([0, plan.width, ...rooms.filter(r => r.y + r.d >= plan.depth - 0.01).flatMap(r => [r.x, r.x + r.w])].map(v => +v.toFixed(2)))].sort((p, q) => p - q)
  const ys = [...new Set([0, plan.depth, ...rooms.filter(r => r.x <= 0.01).flatMap(r => [Y(r.y), Y(r.y + r.d)])].map(v => +v.toFixed(2)))].sort((p, q) => p - q)
  const tick = (x: number, y: number) => <line key={`${x},${y}`} x1={x - 0.12} y1={y + 0.12} x2={x + 0.12} y2={y - 0.12} strokeWidth={THIN * 2} />
  return (
    <g stroke={DIM} strokeWidth={THIN} fill={DIM}>
      {/* room by room */}
      <line x1={0} y1={-0.5} x2={plan.width} y2={-0.5} />
      {xs.map(x => tick(x, -0.5))}
      {xs.slice(1).map((x, i) => x - xs[i] > 1.2 && <text key={x} x={(x + xs[i]) / 2} y={-0.62} fontSize={0.3} textAnchor="middle" stroke="none" fill="#55595b">{ftIn(x - xs[i])}</text>)}
      <line x1={-0.5} y1={0} x2={-0.5} y2={plan.depth} />
      {ys.map(y => tick(-0.5, y))}
      {ys.slice(1).map((y, i) => y - ys[i] > 1.2 && <text key={y} x={-0.62} y={(y + ys[i]) / 2} fontSize={0.3} textAnchor="middle" stroke="none" fill="#55595b" transform={`rotate(-90 -0.62 ${(y + ys[i]) / 2})`}>{ftIn(y - ys[i])}</text>)}
      {/* overall */}
      <line x1={0} y1={-1.25} x2={plan.width} y2={-1.25} />
      <path d={`M0 -1.25 l${a} ${-a / 2} v${a} z M${plan.width} -1.25 l${-a} ${-a / 2} v${a} z`} />
      {[0, plan.width].map(x => <line key={x} x1={x} y1={-1.5} x2={x} y2={-0.2} />)}
      <text x={plan.width / 2} y={-1.42} fontSize={0.42} textAnchor="middle" stroke="none" fill="#1c2321" fontWeight={600}>{ftIn(plan.width)}</text>
      <line x1={-1.25} y1={0} x2={-1.25} y2={plan.depth} />
      <path d={`M-1.25 0 l${-a / 2} ${a} h${a} z M-1.25 ${plan.depth} l${-a / 2} ${-a} h${a} z`} />
      {[0, plan.depth].map(y => <line key={y} x1={-1.5} y1={y} x2={-0.2} y2={y} />)}
      <text x={-1.42} y={plan.depth / 2} fontSize={0.42} textAnchor="middle" stroke="none" fill="#1c2321" fontWeight={600} transform={`rotate(-90 -1.42 ${plan.depth / 2})`}>{ftIn(plan.depth)}</text>
    </g>
  )
}

// A door: a gap in the wall with the leaf and its swing; a window: a gap with glazing lines.
function OpeningMark({ o, plan, Y }: { o: Opening; plan: HousePlan; Y: (y: number) => number }) {
  const along = o.axis === 'x'
  const cx = o.x, cy = Y(o.y), h = o.width / 2, t = OUT * 1.2
  const gap = along ? <rect x={cx - h} y={cy - t / 2} width={o.width} height={t} fill="#ffffff" /> : <rect x={cx - t / 2} y={cy - h} width={t} height={o.width} fill="#ffffff" />
  // a gate, or the open front of a Kerala sit-out: just an opening, no door leaf
  if (o.kind === 'gate' || (o.kind === 'entrance' && plan.rooms.find(x => x.id === o.rooms[0])?.type === 'sitout')) return gap
  if (o.kind === 'window') {
    const lines = [-0.075, 0, 0.075]
    return <g>{gap}{lines.map(k => along
      ? <line key={k} x1={cx - h} y1={cy + k} x2={cx + h} y2={cy + k} stroke={GLASS} strokeWidth={THIN} />
      : <line key={k} x1={cx + k} y1={cy - h} x2={cx + k} y2={cy + h} stroke={GLASS} strokeWidth={THIN} />)}</g>
  }
  // swing into the first room listed (the room this door belongs to)
  const r = plan.rooms.find(x => x.id === swingRoom(o, plan))!
  const into = along ? Math.sign(Y(r.y + r.d / 2) - cy) || -1 : Math.sign(r.x + r.w / 2 - cx) || 1
  const w = o.width
  const d = along
    ? `M${cx - h} ${cy} L${cx - h} ${cy + into * w} A${w} ${w} 0 0 ${into > 0 ? 0 : 1} ${cx + h} ${cy}`
    : `M${cx} ${cy - h} L${cx + into * w} ${cy - h} A${w} ${w} 0 0 ${into > 0 ? 1 : 0} ${cx} ${cy + h}`
  const leaf = along ? `M${cx - h} ${cy} L${cx - h} ${cy + into * w}` : `M${cx} ${cy - h} L${cx + into * w} ${cy - h}`
  return <g>{gap}<path d={d} fill="none" stroke="#9aa0a2" strokeWidth={THIN * 0.6} strokeDasharray="0.08 0.06" /><path d={leaf} stroke={WALL} strokeWidth={THIN * 1.6} /></g>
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

// North arrow: the road side faces the plot's facing, so north turns with it
function NorthArrow({ x, y, facing }: { x: number; y: number; facing: string }) {
  const deg = ({ North: 0, East: 90, South: 180, West: 270 } as Record<string, number>)[facing]
  if (deg === undefined) return null
  return (
    <g transform={`translate(${x} ${y}) rotate(${180 - deg})`}>
      <circle r={0.42} fill="#fff" stroke={WALL} strokeWidth={THIN * 1.5} />
      <path d="M0 -0.36 L0.15 0.2 L0 0.1 L-0.15 0.2 Z" fill={WALL} />
      <text y={-0.48} fontSize={0.26} fontWeight={700} textAnchor="middle" fill={WALL} transform={`rotate(${deg - 180} 0 -0.56)`}>N</text>
    </g>
  )
}

// the room a door swings into: its own room, except the main door, which opens into the house, never onto the sit-out
function swingRoom(o: Opening, plan: HousePlan) {
  const t = (id?: string) => plan.rooms.find(x => x.id === id)?.type
  return o.kind === 'door' && t(o.rooms[0]) === 'sitout' && o.rooms[1] ? o.rooms[1] : o.rooms[0]
}
