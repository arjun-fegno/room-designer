// Procedural tile textures drawn on a canvas, so the demo needs no image downloads.
import * as THREE from 'three'
import type { Visual } from '../lib/catalogue'

const PX = 512
const cache = new Map<string, THREE.CanvasTexture>()
const photos = new Map<string, HTMLImageElement>()

// Tile photos must be decoded before any texture is built (textures are cached once drawn).
export function preloadTilePhotos(urls: string[]) {
  return Promise.all(urls.map(u => new Promise<void>(res => {
    const img = new Image()
    img.onload = () => { photos.set(u, img); res() }
    img.onerror = () => res() // falls back to the procedural texture
    img.src = u
  })))
}

// Small seeded RNG so every texture is identical on every load.
function rng(seed: number) {
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
}
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 2147483647, 7) || 1

function shade(hex: string, amt: number) {
  const c = new THREE.Color(hex)
  c.offsetHSL(0, 0, amt)
  return '#' + c.getHexString()
}

function noise(ctx: CanvasRenderingContext2D, r: () => number, w: number, h: number, base: string, amp: number, n = 2500) {
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = shade(base, (r() - 0.5) * amp)
    ctx.globalAlpha = 0.35
    const s = 2 + r() * 10
    ctx.fillRect(r() * w, r() * h, s, s)
  }
  ctx.globalAlpha = 1
}

function veins(ctx: CanvasRenderingContext2D, r: () => number, w: number, h: number, color: string) {
  ctx.strokeStyle = color
  ctx.lineCap = 'round'
  for (let v = 0; v < 7; v++) {
    ctx.globalAlpha = 0.15 + r() * 0.4
    ctx.lineWidth = 0.6 + r() * 2.6
    ctx.beginPath()
    let x = r() * w, y = 0
    ctx.moveTo(x, y)
    while (y < h) { x += (r() - 0.5) * 60; y += 10 + r() * 30; ctx.lineTo(x, y) }
    ctx.stroke()
  }
  ctx.globalAlpha = 1
}

// Returns a texture covering one "repeat cell" and the cell size in metres.
export function tileTexture(v: Visual) {
  const key = JSON.stringify(v)
  const hit = cache.get(key)
  if (hit) return hit
  const r = rng(hash(key))
  const long = v.size ?? 0.3, short = v.size2 ?? long
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = PX
  const ctx = canvas.getContext('2d')!
  const grout = v.accent ?? shade(v.color, -0.15)
  let cellW = long, cellH = short // metres covered by the canvas

  const fillTile = (x: number, y: number, w: number, h: number, base: string) => {
    ctx.fillStyle = base
    ctx.fillRect(x, y, w, h)
  }

  const photo = v.texture ? photos.get(v.texture) : undefined
  if (photo) {
    // one tile per canvas: the real product photo plus a thin grout line
    cellW = v.size2 ?? long; cellH = long
    ctx.drawImage(photo, 0, 0, PX, PX)
    ctx.fillStyle = 'rgba(60,55,50,.35)'
    ctx.fillRect(0, 0, PX, 2); ctx.fillRect(0, 0, 2, PX)
  } else if (v.kind === 'subway') {
    // 2 rows x 1 tile, second row offset half a tile
    cellW = long; cellH = short * 2
    ctx.fillStyle = grout; ctx.fillRect(0, 0, PX, PX)
    const g = 4, rh = PX / 2
    for (let row = 0; row < 2; row++) {
      const off = row ? PX / 2 : 0
      for (const x of [off - PX, off]) {
        const grd = ctx.createLinearGradient(0, row * rh, 0, row * rh + rh)
        grd.addColorStop(0, shade(v.color, 0.03)); grd.addColorStop(1, shade(v.color, -0.04))
        ctx.fillStyle = grd
        ctx.fillRect(x + g, row * rh + g, PX - 2 * g, rh - 2 * g)
      }
    }
  } else if (v.kind === 'zellige') {
    cellW = cellH = long * 4
    ctx.fillStyle = grout; ctx.fillRect(0, 0, PX, PX)
    const s = PX / 4
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      const base = shade(v.color, (r() - 0.5) * 0.14)
      const grd = ctx.createRadialGradient(i * s + s / 2, j * s + s / 2, 4, i * s + s / 2, j * s + s / 2, s * 0.7)
      grd.addColorStop(0, shade(base, 0.06)); grd.addColorStop(1, shade(base, -0.06))
      ctx.fillStyle = grd
      ctx.fillRect(i * s + 4, j * s + 4, s - 8, s - 8)
    }
  } else if (v.kind === 'wood') {
    // 2 planks per canvas, staggered
    cellW = long; cellH = short * 2
    const rh = PX / 2
    for (let row = 0; row < 2; row++) {
      fillTile(0, row * rh, PX, rh, shade(v.color, (r() - 0.5) * 0.08))
      ctx.strokeStyle = v.accent ?? shade(v.color, -0.2)
      for (let k = 0; k < 14; k++) {
        ctx.globalAlpha = 0.25 + r() * 0.3
        ctx.lineWidth = 1 + r() * 2
        ctx.beginPath()
        const y0 = row * rh + r() * rh
        ctx.moveTo(0, y0)
        for (let x = 0; x <= PX; x += 32) ctx.lineTo(x, y0 + Math.sin(x / 70 + k) * 5 * r())
        ctx.stroke()
      }
      ctx.globalAlpha = 1
      ctx.fillStyle = shade(v.color, -0.3)
      ctx.fillRect(0, row * rh, PX, 2)
      ctx.fillRect(row ? PX / 2 : PX - 2, row * rh, 2, rh)
    }
  } else if (v.kind === 'fluted') {
    cellW = short; cellH = long
    ctx.fillStyle = v.color; ctx.fillRect(0, 0, PX, PX)
    const n = 8, w = PX / n
    for (let i = 0; i < n; i++) {
      const grd = ctx.createLinearGradient(i * w, 0, i * w + w, 0)
      grd.addColorStop(0, shade(v.color, -0.08)); grd.addColorStop(0.5, shade(v.color, 0.06)); grd.addColorStop(1, shade(v.color, -0.1))
      ctx.fillStyle = grd
      ctx.fillRect(i * w, 0, w, PX)
    }
    ctx.fillStyle = shade(v.color, -0.2)
    ctx.fillRect(0, 0, PX, 3); ctx.fillRect(0, 0, 3, PX)
  } else {
    // plain / concrete / marble: a single tile per canvas with grout on two edges
    fillTile(0, 0, PX, PX, v.color)
    if (v.kind === 'concrete') noise(ctx, r, PX, PX, v.color, 0.12, 4000)
    if (v.kind === 'plain') noise(ctx, r, PX, PX, v.color, 0.05, 800)
    if (v.kind === 'marble') { noise(ctx, r, PX, PX, v.color, 0.03, 600); veins(ctx, r, PX, PX, v.accent ?? '#999') }
    ctx.fillStyle = v.kind === 'marble' ? shade(v.color, -0.06) : grout
    const g = v.kind === 'plain' ? 5 : 3
    ctx.fillRect(0, 0, PX, g); ctx.fillRect(0, 0, g, PX)
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  const relief = new THREE.CanvasTexture(reliefCanvas(v, photo ? 'single' : v.kind, r))
  relief.wrapS = relief.wrapT = THREE.RepeatWrapping
  relief.anisotropy = 8
  tex.userData = { cellW, cellH, relief }
  cache.set(key, tex)
  return tex
}

// Height map in the same layout as the colour texture: white = tile face, dark = recessed grout.
// Used as a bump map so grout lines catch light and reflections break up like real glazed tiles.
function reliefCanvas(v: Visual, layout: string, r: () => number) {
  const c = document.createElement('canvas'); c.width = c.height = PX
  const x = c.getContext('2d')!
  const face = (rx: number, ry: number, rw: number, rh: number, inset: number, soft: number, tone = 255) => {
    x.filter = soft ? `blur(${soft}px)` : 'none'
    x.fillStyle = `rgb(${tone},${tone},${tone})`
    x.fillRect(rx + inset, ry + inset, rw - 2 * inset, rh - 2 * inset)
    x.filter = 'none'
  }
  x.fillStyle = '#3a3a3a'; x.fillRect(0, 0, PX, PX) // grout
  if (layout === 'subway') {
    const rh = PX / 2
    for (let row = 0; row < 2; row++) for (const ox of [row ? -PX / 2 : 0, row ? PX / 2 : PX]) face(ox, row * rh, PX, rh, 5, 3) // bevelled edges
  } else if (layout === 'zellige') {
    const s = PX / 4
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) face(i * s, j * s, s, s, 6, 4, 200 + Math.round(r() * 55)) // hand-made, uneven
  } else if (layout === 'wood') {
    const rh = PX / 2
    face(0, 0, PX, rh, 2, 1); face(0, rh, PX, rh, 2, 1)
    x.fillStyle = '#3a3a3a'; x.fillRect(PX / 2 - 1, rh, 2, rh); x.fillRect(PX - 1, 0, 2, rh)
    x.globalAlpha = 0.15
    for (let k = 0; k < 40; k++) { x.fillStyle = '#000'; x.fillRect(0, r() * PX, PX, 1) } // grain
    x.globalAlpha = 1
  } else if (layout === 'fluted') {
    const n = 8, w = PX / n
    for (let i = 0; i < n; i++) {
      const g = x.createLinearGradient(i * w, 0, i * w + w, 0)
      g.addColorStop(0, '#606060'); g.addColorStop(0.5, '#ffffff'); g.addColorStop(1, '#606060')
      x.fillStyle = g; x.fillRect(i * w, 0, w, PX)
    }
  } else {
    face(0, 0, PX, PX, v.kind === 'plain' ? 3 : 2, 1.5) // single large tile, grout on its edges
  }
  // faint surface waviness: real glaze is never perfectly flat
  x.globalAlpha = 0.025
  for (let i = 0; i < 120; i++) { x.fillStyle = r() > 0.5 ? '#fff' : '#000'; x.beginPath(); x.arc(r() * PX, r() * PX, 20 + r() * 60, 0, 7); x.fill() }
  x.globalAlpha = 1
  return c
}

// Clone with a repeat matching a surface size in metres (relief map in userData, same transform).
// Herringbone: planks cut from the tile's own texture, laid in the classic zig-zag. Plank = twice the tile's short edge by the short edge.
// The canvas repeats every 8 plank widths; returns a texture sized for a w x h metre surface.
const herring = new Map<string, THREE.CanvasTexture>()
export function herringboneFor(v: Visual, w: number, h: number) {
  const key = JSON.stringify(v)
  let base = herring.get(key)
  const src = tileTexture(v), Wm = Math.max(0.15, Math.min(src.userData.cellW as number, src.userData.cellH as number)) // plank width in metres: the tile's short edge
  if (!base) {
    const S = 1024, W = S / 8, img = src.image as HTMLCanvasElement
    const c = document.createElement('canvas'); c.width = c.height = S
    const x = c.getContext('2d')!
    const grout = v.accent ?? '#8f8a80'
    const plank = (px: number, py: number, vert: boolean, n: number) => {
      x.save(); x.beginPath(); x.rect(px, py, vert ? W : 2 * W, vert ? 2 * W : W); x.clip()
      // a different part of the photo for each plank, always inside the image (a crop past its edge draws nothing)
      const sx = ((n * 97) % 3) * (img.width / 4), sy = ((n * 31) % 4) * (img.height / 4)
      if (vert) { x.translate(px + W, py); x.rotate(Math.PI / 2); x.drawImage(img, sx, sy, img.width / 2, img.height / 4, 0, 0, 2 * W, W) }
      else x.drawImage(img, sx, sy, img.width / 2, img.height / 4, px, py, 2 * W, W)
      x.restore()
      x.strokeStyle = grout; x.lineWidth = 3; x.strokeRect(px, py, vert ? W : 2 * W, vert ? 2 * W : W)
    }
    let n = 0
    for (let sft = -12; sft <= 12; sft++) for (let k = -12; k <= 12; k++) {
      const ox = sft * 4 * W + k * W, oy = k * W
      if (ox > S + 2 * W || oy > S + 2 * W || ox < -3 * W || oy < -3 * W) continue
      plank(ox, oy, false, n++); plank(ox, oy + W, true, n++)
    }
    base = new THREE.CanvasTexture(c); base.wrapS = base.wrapT = THREE.RepeatWrapping; base.colorSpace = THREE.SRGBColorSpace; base.anisotropy = 8
    herring.set(key, base)
  }
  const t = base.clone(); t.needsUpdate = true
  t.repeat.set(w / (8 * Wm), h / (8 * Wm)) // the canvas is 8 plank widths across
  return t
}

export function tiledFor(v: Visual, w: number, h: number) {
  const base = tileTexture(v)
  const t = base.clone()
  t.needsUpdate = true
  t.repeat.set(w / base.userData.cellW, h / base.userData.cellH)
  const relief = (base.userData.relief as THREE.Texture).clone()
  relief.needsUpdate = true
  relief.repeat.copy(t.repeat)
  t.userData = { ...base.userData, relief }
  return t
}

