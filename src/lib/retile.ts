import { useEffect, useState } from 'react'
import { byId } from './catalogue'
import type { Design } from './engine'
import { preloadTilePhotos, tileTexture } from '../three/textures'

// No-AI "after" for one showcase photo: floor and wall tiles are re-laid in perspective with the customer's
// tiles, keeping the photo's light; the chosen WC, basin and tap are cut out of their catalogue photos
// (scripts/cutouts.py) and placed where the old ones stood.
// shortcut: the camera and room geometry below are measured by hand for this one photo; any other photo needs its own.
export const SHOWCASE = 'demo/showcase-bathroom.webp'

// One-point perspective, measured from the photo (1536 x 1024): vanishing point, focal length (px), camera height (m).
const W = 1536, H = 1024, CX = 785, YH = 470, F = 910, CAM = 1.03
const ZB = (F * CAM) / (795 - YH) // back wall depth: it meets the floor at y = 795
const XL = -1.15, XR = 1.08 // side walls (m); ceiling at 2.32 m
const BACK = { x0: 430, x1: 1130, y0: 65 }

type Pt = [number, number]
const rect = (x0: number, y0: number, x1: number, y1: number): Pt[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]
// Things in the photo that are not wall or floor tiles, kept whole.
const KEEP: Pt[][] = [
  rect(0, 0, 30, H), [[30, 22], [248, 136], [248, 474], [30, 506]], // door edge, mirror
  [[0, 692], [150, 682], [408, 664], [496, 644], [496, 872], [352, 966], [28, 966], [0, 995]], // vanity
  rect(498, 152, 1068, 308), // window
  rect(550, 62, 1015, 162), rect(550, 298, 1015, 610), // wood feature wall and lit niche
  rect(505, 598, 1060, 662), // bath tub rim
  rect(905, 245, 1010, 475), // hanging plant
  rect(1318, 325, W, 498), // right niche
  rect(48, 642, 132, 718), // plant pot on the counter
  [[1156, 792], [1240, 780], [1310, 770], [1395, 772], [1398, 805], [1437, 818], [1437, 974], [1390, 987], [1225, 992], [1158, 840]], // wall-hung WC
  [[428, H], [458, 934], [697, 933], [701, H]], [[895, H], [900, 936], [1139, 936], [1170, H]], // rugs
  rect(760, 796, 820, 818), // floor drain
]
// Small fittings on the tiles: inside these boxes only pixels that differ from the surrounding tile are kept.
const FINE: Pt[][] = [
  rect(255, 305, 345, 545), // towel ring and towel
  rect(148, 592, 414, 706), rect(168, 522, 278, 618), // basin, tap
  rect(350, 115, 505, 180), rect(350, 435, 405, 595), rect(500, 455, 560, 530), // left shower head, mixer, bottles
  rect(1075, 115, 1215, 180), rect(1162, 445, 1218, 635), rect(1000, 455, 1050, 530), // right shower head, mixer, bottles
  rect(1368, 544, 1440, 632), rect(1268, 580, 1312, 800), // flush plate, hand shower
  rect(285, 70, 310, 880), rect(488, 70, 512, 880), rect(1050, 70, 1080, 880), rect(1245, 70, 1272, 880), // glass panel edges
]
// Fixtures that can be swapped: the area the old one covers (re-tiled when it is swapped) and where the new one stands.
const TOILET: Pt[] = [[1156, 792], [1240, 780], [1310, 770], [1395, 772], [1398, 805], [1437, 818], [1437, 974], [1390, 987], [1225, 992], [1158, 840]]
const WASH: Pt[] = [[146, 515], [282, 515], [282, 588], [416, 588], [416, 664], [408, 664], [150, 683], [146, 683]] // basin and tap, above the counter
const BASE: Pt[] = [[150, 681], [410, 663], [418, 663], [418, 704], [380, 713], [150, 713]] // old basin's foot, on the dark stone counter
const SLOTS = {
  toilet: { cx: 1296, bottom: 990, w: 290, h: 228 },
  toiletFloor: { cx: 1290, bottom: 1016, w: 250, h: 300 },
  faucet: { cx: 224, bottom: 618, w: 80, h: 104 },
  basin: { cx: 282, bottom: 703, w: 268, h: 150 },
}
const DEFAULT_BASIN = 'vtr335', DEFAULT_FAUCET = 'p9618' // stand-ins close to the photo's own, when only one of the pair changes
const DEFAULT_TILE = 'ispira0098' // grey concrete like the photo's: re-tiles walls and floor when a fixture moves and no tile was picked
const BASIN_HAS_TAP = new Set(['p9760', 'p9759']) // their catalogue photo includes a tap
const PLANT: Pt[] = rect(18, 548, 168, 722) // the counter plant: leaves are kept by colour, the lit wall behind them is re-tiled
const SHADE_GAMMA = 0.6 // < 1: keep the light, soften the old two-tone tile layout
// Plane of each pixel (0 none, 1 floor, 2 wall) and its tile coordinates in metres.
function geometry(x: number, y: number): [number, number, number] {
  const dy = y - YH
  if (dy > 0 && y > 795) {
    const r = (x - CX) / dy
    if (r > XL / CAM && r < XR / CAM) return [1, ((x - CX) * CAM) / dy, (F * CAM) / dy]
  }
  if (x >= BACK.x0 && x <= BACK.x1 && y >= BACK.y0 && y <= 795) return [2, ((x - CX) * ZB) / F, ((y - YH) * ZB) / F]
  const X = x < CX ? XL : XR
  const z = (F * X) / (x - CX)
  if (z <= 0 || z > ZB) return [0, 0, 0]
  const up = CAM - ((y - YH) * z) / F // height above the floor
  if (up < 0 || up > 2.32) return [0, 0, 0]
  return [2, z, -up]
}

type Base = { src: Uint8ClampedArray; plane: Uint8Array; geo: Uint8Array; u: Float32Array; v: Float32Array; shade: Float32Array; local: Float32Array; toilet: Uint8ClampedArray; wash: Uint8ClampedArray; base: Uint8ClampedArray; stone: number[] }
let base: Promise<Base> | null = null

function prepare(): Promise<Base> {
  return (base ??= (async () => {
    const img = new Image(); img.src = SHOWCASE; await img.decode()
    const c = document.createElement('canvas'); c.width = W; c.height = H
    const ctx = c.getContext('2d', { willReadFrequently: true })!
    ctx.drawImage(img, 0, 0, W, H)
    const src = ctx.getImageData(0, 0, W, H).data
    const mask = (polys: Pt[][]) => {
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H); ctx.fillStyle = '#fff'
      for (const poly of polys) { ctx.beginPath(); poly.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.fill() }
      return ctx.getImageData(0, 0, W, H).data
    }
    const keep = mask(KEEP), fine = mask(FINE), toilet = mask([TOILET]), wash = mask([WASH]), base = mask([BASE]), plant = mask([PLANT])
    const n = W * H, plane = new Uint8Array(n), geo = new Uint8Array(n), u = new Float32Array(n), v = new Float32Array(n)
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x
      const [k, a, b] = geometry(x, y)
      if (!k) continue
      geo[i] = k; u[i] = a; v[i] = b
      if (keep[i * 4] > 127) continue
      const q = i * 4, r = src[q], g = src[q + 1], bl = src[q + 2]
      if (plant[q] > 127 && ((g > bl + 10 && g >= r - 4) || r + g + bl < 110)) continue // leaf or leaf shadow
      plane[i] = k
    }
    // Light falling on the tiles: tile colour averaged over a wide area, divided by the plane's mean colour.
    const S = 32, sw = W / S, sh = H / S, acc = new Float32Array(sw * sh * 4 * 2), mean = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]
    for (let i = 0; i < n; i++) if (plane[i] && fine[i * 4] < 128) {
      const x = i % W, y = (i / W) | 0, j = (((y / S) | 0) * sw + ((x / S) | 0)) * 4 + (plane[i] - 1) * sw * sh * 4
      for (let ch = 0; ch < 3; ch++) { acc[j + ch] += src[i * 4 + ch]; mean[plane[i]][ch] += src[i * 4 + ch] }
      acc[j + 3]++; mean[plane[i]][3]++
    }
    const shade = new Float32Array(n * 3), local = new Float32Array(n * 3)
    const cell = (k: number, cx: number, cy: number, ch: number) => {
      // nearest cells with data, widening the search so object edges still get the surrounding light
      for (let rad = 0; rad < 4; rad++) {
        let s = 0, c = 0
        for (let yy = cy - rad; yy <= cy + rad; yy++) for (let xx = cx - rad; xx <= cx + rad; xx++) {
          if (xx < 0 || yy < 0 || xx >= sw || yy >= sh) continue
          const j = (yy * sw + xx) * 4 + (k - 1) * sw * sh * 4
          s += acc[j + ch]; c += acc[j + 3]
        }
        if (c > 40) return s / c
      }
      return mean[k][ch] / mean[k][3]
    }
    const grid = new Float32Array(sw * sh * 3 * 2)
    for (let k = 1; k <= 2; k++) for (let cy = 0; cy < sh; cy++) for (let cx = 0; cx < sw; cx++) for (let ch = 0; ch < 3; ch++)
      grid[((k - 1) * sw * sh + cy * sw + cx) * 3 + ch] = cell(k, cx, cy, ch)
    for (let i = 0; i < n; i++) if (geo[i]) {
      // bilinear between light cells
      const fx = Math.min(Math.max((i % W) / S - 0.5, 0), sw - 1.001), fy = Math.min(Math.max(((i / W) | 0) / S - 0.5, 0), sh - 1.001)
      const x0 = fx | 0, y0 = fy | 0, tx = fx - x0, ty = fy - y0, o = (geo[i] - 1) * sw * sh
      let diff = 0
      for (let ch = 0; ch < 3; ch++) {
        const g = (xx: number, yy: number) => grid[(o + yy * sw + xx) * 3 + ch]
        const l = (g(x0, y0) * (1 - tx) + g(x0 + 1, y0) * tx) * (1 - ty) + (g(x0, y0 + 1) * (1 - tx) + g(x0 + 1, y0 + 1) * tx) * ty
        diff += Math.abs(src[i * 4 + ch] - l)
        local[i * 3 + ch] = l
        shade[i * 3 + ch] = Math.pow(l / (mean[geo[i]][ch] / mean[geo[i]][3]), SHADE_GAMMA)
      }
      if (fine[i * 4] > 127 && diff > 45) plane[i] = 0 // a fitting, not tile
    }
    // counter stone colour, sampled right of the basin
    const stone = [0, 0, 0]
    for (let y = 655; y < 690; y++) for (let x = 415; x < 480; x++) for (let ch = 0; ch < 3; ch++) stone[ch] += src[(y * W + x) * 4 + ch] / (35 * 65)
    return { src, plane, geo, u, v, shade, local, toilet, wash, base, stone }
  })())
}

const TEX = 256
async function tilePixels(productId: string | undefined) {
  const p = productId ? byId(productId) : undefined
  if (!p) return null
  if (p.visual.texture) await preloadTilePhotos([p.visual.texture])
  const t = tileTexture(p.visual)
  const c = document.createElement('canvas'); c.width = c.height = TEX
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(t.image as CanvasImageSource, 0, 0, TEX, TEX)
  const { cellW, cellH } = t.userData as { cellW: number; cellH: number }
  return { px: ctx.getImageData(0, 0, TEX, TEX).data, cellW, cellH }
}

// The new tiles are a bit brighter than the photo's grey ones; this keeps them reading as lit by the same light.
const LIGHT = 0.78

const cutout = (id: string) => new Promise<HTMLImageElement | null>(res => {
  const img = new Image(); img.onload = () => res(img); img.onerror = () => res(null); img.src = `cutouts/${id}.png`
})

export async function retile(design: Design) {
  const washIds = design.basin || design.faucet ? [design.faucet ?? DEFAULT_FAUCET, design.basin ?? DEFAULT_BASIN] : []
  // the old fixture's spot needs tiles behind it: with no tile picked, the photo's look-alike grey is laid everywhere so it stays seamless
  const fallback = design.toilet || washIds.length ? DEFAULT_TILE : undefined
  const [b, floor, wall, wc, tap, bowl] = await Promise.all([
    prepare(), tilePixels(design.floorTile ?? fallback), tilePixels(design.wallTile ?? fallback),
    design.toilet ? cutout(design.toilet) : null, washIds.length ? cutout(washIds[0]) : null, washIds.length ? cutout(washIds[1]) : null,
  ])
  const out = new ImageData(new Uint8ClampedArray(b.src), W, H)
  const d = out.data
  for (let i = 0; i < W * H; i++) {
    if (bowl && b.base[i * 4] > 127) { // speckled stone where the old basin's foot was
      const n = (Math.random() - 0.5) * 22
      for (let ch = 0; ch < 3; ch++) d[i * 4 + ch] = b.stone[ch] + n
      continue
    }
    // a swapped fixture's old spot is tiled over too; with no new tile there, a plain patch in the surrounding tile colour
    const cleared = (wc && b.toilet[i * 4] > 127) || (bowl && b.wash[i * 4] > 127)
    const k = cleared ? b.geo[i] : b.plane[i]
    if (!k) continue
    const t = k === 1 ? floor : wall
    if (!t) {
      if (cleared) for (let ch = 0; ch < 3; ch++) d[i * 4 + ch] = b.local[i * 3 + ch]
      continue
    }
    const fu = b.u[i] / t.cellW, fv = b.v[i] / t.cellH
    const tx = Math.floor((fu - Math.floor(fu)) * TEX), ty = Math.floor((fv - Math.floor(fv)) * TEX)
    const q = (ty * TEX + tx) * 4
    for (let ch = 0; ch < 3; ch++) d[i * 4 + ch] = t.px[q + ch] * b.shade[i * 3 + ch] * LIGHT
  }
  const c = document.createElement('canvas'); c.width = W; c.height = H
  const ctx = c.getContext('2d')!
  ctx.putImageData(out, 0, 0)
  const fit = (img: HTMLImageElement, slot: { w: number; h: number }) => Math.min(slot.w / img.width, slot.h / img.height)
  const place = (img: HTMLImageElement | null, slot: { cx: number; bottom: number; w: number; h: number }) => {
    if (!img) return
    const k = fit(img, slot), w = img.width * k, h = img.height * k
    const x = slot.cx - w / 2, y = slot.bottom - h
    // tint by the light where it stands (warm glow near the mirror, cooler by the window)
    const i = (Math.min(slot.bottom, H - 1) | 0) * W + (slot.cx | 0)
    const tint = [0, 1, 2].map(ch => Math.min(1, 0.55 + 0.45 * Math.min(b.shade[i * 3 + ch], 1.2)) * 255 | 0)
    const t = document.createElement('canvas'); t.width = Math.ceil(w); t.height = Math.ceil(h)
    const tc = t.getContext('2d')!
    tc.drawImage(img, 0, 0, w, h)
    tc.globalCompositeOperation = 'multiply'; tc.fillStyle = `rgb(${tint})`; tc.fillRect(0, 0, w, h)
    tc.globalCompositeOperation = 'destination-in'; tc.drawImage(img, 0, 0, w, h)
    ctx.save()
    ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 22; ctx.shadowOffsetX = -6; ctx.shadowOffsetY = 10
    ctx.drawImage(t, x, y)
    ctx.restore()
  }
  if (wc) place(wc, ['wallhung', 'smart'].includes(byId(design.toilet!)!.visual.kind) ? SLOTS.toilet : SLOTS.toiletFloor)
  if (bowl) {
    // the tap stands behind the basin: its foot hidden a third of the way down the basin
    const bh = bowl.height * fit(bowl, SLOTS.basin)
    if (!BASIN_HAS_TAP.has(washIds[1])) place(tap, { ...SLOTS.faucet, bottom: SLOTS.basin.bottom - bh * 0.62 })
    place(bowl, SLOTS.basin)
  }
  const blob = await new Promise<Blob | null>(res => c.toBlob(res, 'image/jpeg', 0.9))
  return blob ? URL.createObjectURL(blob) : ''
}

const done = new Map<string, Promise<string>>()
export function useRetiled(design: Design, on = true) {
  const key = ['floorTile', 'wallTile', 'toilet', 'basin', 'faucet'].map(c => design[c as keyof Design] ?? '').join('|')
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    if (!on) return
    let live = true
    if (!done.has(key)) done.set(key, retile(design))
    done.get(key)!.then(u => { if (live) setUrl(u) }).catch(() => { if (live) setUrl(SHOWCASE) })
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, on])
  return url
}
