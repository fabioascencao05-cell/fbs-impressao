import type { Colors } from './garments'

// The two registered views occupy separate 627 px columns of the same base.
// All pixel treatment is local to the photographic preview, never the DTF SVG.
export const BASIC_PHOTO = '/mockup/basica-vestida.webp'
const cache = new Map<string, Promise<string>>()
const clamp = (n: number) => Math.max(0, Math.min(1, n))
const rgb = (hex: string) => [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16))
const masks = {
  front: 'M210 90 Q232 179 321 177 Q419 174 431 88 L413 65 H230Z',
  back: 'M209 81 Q221 117 313 111 Q392 113 413 81 L400 71 H220Z',
}

export function basicPhoto(face: 'front' | 'back', colors: Colors) {
  const key = [face, colors.body, colors.collar, colors.left, colors.right].join(':')
  const saved = cache.get(key)
  if (saved) return saved
  const pending = render(face, colors)
  if (cache.size >= 4) cache.delete(cache.keys().next().value!)
  cache.set(key, pending)
  pending.catch(() => cache.delete(key))
  return pending
}

async function render(face: 'front' | 'back', colors: Colors) {
  const front = face === 'front'
  const image = new Image()
  image.src = BASIC_PHOTO
  await image.decode()
  const canvas = document.createElement('canvas')
  const w = canvas.width = 627
  const h = canvas.height = 940
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('Falha ao preparar a foto da camiseta.')
  ctx.fill(new Path2D(masks[face]))
  const collar = ctx.getImageData(0, 0, w, h).data
  ctx.clearRect(0, 0, w, h)
  ctx.fill(new Path2D(front
    ? 'M100 810L103 820C165 850 418 864 528 820L530 810V940H100Z'
    : 'M96 810L98 821C161 857 451 856 523 821L526 810V940H96Z'))
  const belowHem = ctx.getImageData(0, 0, w, h).data
  ctx.drawImage(image, front ? 0 : 627, 100, w, h, 0, 0, w, h)
  const pixels = ctx.getImageData(0, 0, w, h)
  const data = pixels.data
  const body = rgb(colors.body), rib = rgb(colors.collar)
  const left = rgb(front ? colors.right : colors.left)
  const right = rgb(front ? colors.left : colors.right)
  for (let i = 0; i < data.length; i += 4) {
    const x = (i / 4) % w, y = Math.floor(i / 4 / w)
    const r = data[i], g = data[i + 1], b = data[i + 2]
    const spill = Math.max(0, g - Math.max(r, b))
    const alpha = clamp(1 - (spill - 6) / 128)
    data[i + 3] = 255 * alpha
    if (!alpha) continue
    data[i + 1] -= spill
    // Preserve skin and denim. The neutral knit and bright sleeves use
    // different exposure references, including the underarm shadow.
    if (belowHem[i + 3] > 128 || y < 78 || (y < 162 && x > 220 && x < 420 && r > b + 12) ||
      (y > 366 && r > b + 10) || (y > 810 && (b > r + 15 || y > 849 || x < 101 || x > 528))) continue
    const lum = .26 * r + .63 * data[i + 1] + .11 * b
    const sleeveEdge = front
      ? x < Math.min(133, 85 + (y - 169) * .245) || x > Math.max(502, 552 - (y - 169) * .262)
      : x < Math.min(124, 78 + (y - 170) * .208) || x > Math.max(499, 545 - (y - 170) * .195)
    const sleeve = y > 161 && y < 411 && (sleeveEdge ||
      ((x < (front ? 136 : 131) || x > (front ? 495 : 492)) && lum > 158))
    const neck = collar[i + 3] > 120
    const target = sleeve ? (x < 300 ? left : right) : neck ? rib : body
    const exposure = sleeve ? Math.min(1.12, lum / 232) : neck ? lum / 54 : lum / 80
    for (let c = 0; c < 3; c++) {
      const value = target[c]
      const mid = 6 + value * .87
      const contrast = sleeve ? 40 + value * .62 : 35 + value * .18
      data[i + c] = Math.max(mid * .16, mid + contrast * (exposure - 1) / (1 + Math.max(0, exposure - 1) * value / 105))
    }
  }
  ctx.putImageData(pixels, 0, 0)
  const result = canvas.toDataURL('image/png')
  canvas.width = canvas.height = 0
  return result
}
