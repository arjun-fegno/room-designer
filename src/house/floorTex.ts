// Floor textures drawn in code (no downloads): wooden planks for living areas and bedrooms, square tiles for wet areas.
import * as THREE from 'three'

const cache = new Map<string, THREE.Texture>()
function make(key: string, draw: (g: CanvasRenderingContext2D, n: number) => void, repeat: number) {
  if (cache.has(key)) return cache.get(key)!
  const n = 512, c = document.createElement('canvas'); c.width = c.height = n
  const g = c.getContext('2d')!; draw(g, n)
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
  cache.set(key, t); return t
}
let seed = 7
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647

export const woodFloor = () => make('wood', (g, n) => {
  const rows = 8, h = n / rows
  for (let r = 0; r < rows; r++) {
    let x = -rnd() * n * 0.5
    while (x < n) {
      const w = n * (0.45 + rnd() * 0.4), l = 62 + rnd() * 10
      g.fillStyle = `hsl(30 ${38 + rnd() * 10}% ${l}%)`; g.fillRect(x, r * h, w, h)
      for (let i = 0; i < 6; i++) { g.strokeStyle = `hsla(28 40% ${l - 12}% / .25)`; g.beginPath(); const y = r * h + rnd() * h; g.moveTo(x, y); g.bezierCurveTo(x + w / 3, y + 3, x + w * 2 / 3, y - 3, x + w, y); g.stroke() }
      g.fillStyle = 'rgba(70,45,25,.35)'; g.fillRect(x, r * h, 1.5, h)
      x += w
    }
    g.fillStyle = 'rgba(70,45,25,.35)'; g.fillRect(0, r * h, n, 1.5)
  }
}, 1)

export const tileFloor = (color = '#e9e6df', size = 4) => make(`tile${color}${size}`, (g, n) => {
  const s = n / size
  for (let i = 0; i < size; i++) for (let j = 0; j < size; j++) { g.fillStyle = color; g.fillRect(i * s, j * s, s, s); g.fillStyle = `rgba(0,0,0,${rnd() * 0.04})`; g.fillRect(i * s, j * s, s, s) }
  g.strokeStyle = 'rgba(120,115,105,.55)'; g.lineWidth = 3
  for (let i = 0; i <= size; i++) { g.beginPath(); g.moveTo(i * s, 0); g.lineTo(i * s, n); g.stroke(); g.beginPath(); g.moveTo(0, i * s); g.lineTo(n, i * s); g.stroke() }
}, 1)
