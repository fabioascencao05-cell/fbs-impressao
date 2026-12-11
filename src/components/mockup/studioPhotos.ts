import { layerBounds } from './artwork'
import { expandFrame } from './proofLayout'
import type { Draft } from './draft'
import { chartSize, isSleeve, sizeFor, type Garment, type Rect, type View } from './garments'

export const STUDIO_WIDTH = 450
export const STUDIO_HEIGHT = 600
export const STUDIO_PIXELS_PER_CM = 6
export type PhotoDetail = 'chest' | 'collar' | { layerId: string; label: string }
type StudioProduct = Garment | 'polo-male'
type TorsoView = 'front' | 'back'
export type PhotoAssets = Record<string, string>

interface Portion {
  mask: string
  print: Rect
  angle: number
}

interface StudioPanel {
  // Chest width at the underarms. Height runs from the neckline to the hem.
  body: Rect
  collar: string
  left: Portion
  right: Portion
}

const PANELS: Record<StudioProduct, Record<TorsoView, StudioPanel>> = {
  basic: {
    front: {
      body: { x: 94, y: 38, w: 263, h: 534 },
      collar: 'M148 33H301L305 58Q296 94 236 101Q177 103 152 73Z',
      left: { mask: 'M-5 78L61 88Q89 125 94 184Q99 215 97 270L-5 283Z', print: { x: 25, y: 161, w: 64, h: 73 }, angle: 13 },
      right: { mask: 'M454 76L390 90Q366 126 358 200Q351 228 355 274L454 280Z', print: { x: 363, y: 157, w: 62, h: 76 }, angle: -13 },
    },
    back: {
      body: { x: 91, y: 37, w: 264, h: 535 },
      collar: 'M140 31H307L311 49Q235 71 142 50Z',
      left: { mask: 'M-5 76L61 89Q84 124 92 191Q96 226 94 273L-5 282Z', print: { x: 21, y: 158, w: 65, h: 74 }, angle: 13 },
      right: { mask: 'M454 76L390 89Q363 128 357 193Q351 229 354 275L454 284Z', print: { x: 362, y: 159, w: 66, h: 74 }, angle: -13 },
    },
  },
  polo: {
    front: {
      body: { x: 96, y: 13, w: 267, h: 569 },
      collar: 'M137 37Q170 -5 227 -4Q316 -4 329 51L327 112Q318 128 287 120L252 107L246 124L218 126L199 104Q175 121 142 127Q135 112 137 37Z',
      left: { mask: 'M-5 73L59 83Q86 129 93 186Q100 218 95 266L-5 273Z', print: { x: 20, y: 143, w: 68, h: 76 }, angle: 15 },
      right: { mask: 'M454 72L401 83Q367 125 364 188Q360 216 363 268L454 275Z', print: { x: 371, y: 145, w: 64, h: 73 }, angle: -15 },
    },
    back: {
      body: { x: 82, y: 13, w: 267, h: 570 },
      collar: 'M123 12Q146 1 216 5Q283 6 296 18L312 64Q223 53 118 63Z',
      left: { mask: 'M-5 73L45 81Q74 126 81 181Q88 211 84 271L-5 271Z', print: { x: 12, y: 144, w: 62, h: 77 }, angle: 15 },
      right: { mask: 'M454 75L382 84Q354 127 350 181Q343 216 346 270L454 276Z', print: { x: 354, y: 145, w: 65, h: 76 }, angle: -15 },
    },
  },
  'polo-male': {
    front: {
      body: { x: 92, y: 4, w: 282, h: 588 },
      collar: 'M145 34Q166 0 224 0Q317 0 330 47L328 98Q323 119 291 115L253 98Q236 119 223 117L206 96Q182 114 151 120Q145 103 145 34Z',
      left: { mask: 'M-5 74L55 86Q78 131 89 188Q95 224 93 282L-5 280Z', print: { x: 15, y: 146, w: 71, h: 80 }, angle: 14 },
      right: { mask: 'M454 69L402 86Q385 124 376 177Q365 209 374 281L454 278Z', print: { x: 380, y: 147, w: 62, h: 79 }, angle: -14 },
    },
    back: {
      body: { x: 88, y: 4, w: 274, h: 587 },
      collar: 'M140 31Q149 0 218 0Q280 0 297 22L308 51Q225 43 138 53Z',
      left: { mask: 'M-5 70L53 83Q76 126 86 188Q94 217 88 282L-5 277Z', print: { x: 17, y: 145, w: 64, h: 80 }, angle: 14 },
      right: { mask: 'M454 72L400 88Q378 133 367 182Q359 220 361 283L454 277Z', print: { x: 370, y: 149, w: 64, h: 76 }, angle: -14 },
    },
  },
  baby: {
    front: {
      body: { x: 94, y: 47, w: 270, h: 512 },
      collar: 'M148 39H312L313 64Q309 103 248 120Q181 124 152 83Z',
      left: { mask: 'M-4 81L71 83Q91 123 93 174Q95 196 100 226L-4 227Z', print: { x: 30, y: 133, w: 60, h: 52 }, angle: 19 },
      right: { mask: 'M454 79L386 86Q368 124 366 167Q361 201 361 228L454 228Z', print: { x: 372, y: 133, w: 59, h: 51 }, angle: -19 },
    },
    back: {
      body: { x: 81, y: 47, w: 270, h: 512 },
      collar: 'M130 38H296L298 59Q225 83 131 59Z',
      left: { mask: 'M-4 77L59 86Q77 126 80 179Q86 202 82 230L-4 230Z', print: { x: 16, y: 131, w: 62, h: 55 }, angle: 19 },
      right: { mask: 'M454 79L383 87Q351 128 352 178Q347 206 350 231L454 231Z', print: { x: 359, y: 131, w: 61, h: 55 }, angle: -19 },
    },
  },
}

export function studioProduct(draft: Draft): StudioProduct {
  if (draft.garment !== 'polo') return draft.garment
  const fitted = draft.poloFit ? draft.poloFit === 'fitted' : chartSize('polo', draft.sizes.polo)?.startsWith('Feminina')
  return fitted ? 'polo' : 'polo-male'
}

export function photoPaths(draft: Draft, view: View) {
  const face = isSleeve(view) ? 'front' : view
  const base = `/mockup/estudio/${studioProduct(draft)}-${face}`
  return { photo: `${base}.webp`, trim: draft.garment === 'polo' ? `${base}-trim.webp` : undefined }
}

export interface PrintProjection {
  view: View
  x: number
  y: number
  scale: number
  angle: number
}

export function studioPhotoScene(draft: Draft, view: View, detail?: PhotoDetail, aspect?: number) {
  const { garment, layers } = draft
  const face = isSleeve(view) ? 'front' : view
  const panels = PANELS[studioProduct(draft)]
  const panel = panels[face]
  const measurements = draft.sizes[garment]
  const width = measurements.width * STUDIO_PIXELS_PER_CM
  const height = measurements.height * STUDIO_PIXELS_PER_CM
  const sx = width / panel.body.w
  const sy = height / panel.body.h
  const image = { x: -panel.body.x * sx, y: -panel.body.y * sy, w: STUDIO_WIDTH * sx, h: STUDIO_HEIGHT * sy }
  const map = (r: Rect): Rect => ({ x: image.x + r.x * sx, y: image.y + r.y * sy, w: r.w * sx, h: r.h * sy })

  const sleeves = (['left', 'right'] as const).map((side): PrintProjection => {
    const sleeveView = face === 'back' ? side : side === 'left' ? 'right' : 'left'
    const zone = panel[side]
    const box = map(zone.print)
    const size = sizeFor(measurements, sleeveView)
    return { view: sleeveView, x: box.x + box.w / 2, y: box.y + box.h / 2, scale: Math.min(box.w / size.w, box.h / size.h), angle: zone.angle }
  })
  const body = { view: face, x: width / 2, y: height * ((face === 'front' ? .135 : .085) + .83 / 2), scale: STUDIO_PIXELS_PER_CM, angle: 0 }
  const active = isSleeve(view) ? sleeves.find(sleeve => sleeve.view === view)! : body
  const other = [body, ...sleeves].filter(part => part !== active)

  const margin = aspect ? 4 : 20
  const rightOfBody = Math.max(...Object.values(panels).map(part => (STUDIO_WIDTH - part.body.x) / part.body.w)) * width
  const leftOfBody = Math.min(...Object.values(panels).map(part => -part.body.x / part.body.w)) * width
  const topOfBody = Math.min(...Object.values(panels).map(part => -part.body.y / part.body.h)) * height
  const bottomOfBody = Math.max(...Object.values(panels).map(part => (STUDIO_HEIGHT - part.body.y) / part.body.h)) * height
  let frame = { x: leftOfBody - margin, y: topOfBody - margin, w: rightOfBody - leftOfBody + margin * 2, h: bottomOfBody - topOfBody + margin * 2 }
  if (aspect) {
    // Shared bounds for the front and back of a given cut.
    const top = topOfBody + height * (garment === 'polo' ? .008 : .055)
    const bottom = bottomOfBody - height * (garment === 'polo' ? .008 : .048)
    frame = { ...frame, y: top - height * .055, h: bottom - top + height * .11 }
  }
  if (isSleeve(view)) {
    const leftSide = view === 'right'
    const printed = panel[leftSide ? 'left' : 'right'].print
    const zoom = aspect ? { x: printed.x - 22, y: printed.y - 39, w: printed.w + 44, h: printed.h + 93 } :
      { x: leftSide ? 0 : printed.x - 32, y: Math.max(45, printed.y - 42), w: leftSide ? printed.x + printed.w + 32 : STUDIO_WIDTH - printed.x + 32, h: printed.h + 92 }
    frame = map(zoom)
  } else if (detail === 'collar') {
    frame = { x: width * .16, y: -12, w: width * .68, h: height * .37 }
  } else if (detail) {
    const bounds = layers.filter(layer => layer.view === 'front' && (typeof detail !== 'object' || layer.id === detail.layerId)).map(layerBounds)
    const size = sizeFor(measurements, 'front')
    const left = body.x - size.w / 2 * body.scale
    const top = body.y - size.h / 2 * body.scale
    const x = Math.min(...bounds.map(box => left + box.x * body.scale))
    const y = Math.min(...bounds.map(box => top + box.y * body.scale))
    const right = Math.max(...bounds.map(box => left + (box.x + box.w) * body.scale))
    const bottom = Math.max(...bounds.map(box => top + (box.y + box.h) * body.scale))
    if (bounds.length) {
      const w = Math.max(right - x + 33, width * .39)
      const h = Math.max(bottom - y + 31, width * .33)
      frame = { x: (x + right - w) / 2, y: (y + bottom - h) / 2, w, h }
    }
  }
  return { panel, image, frame: expandFrame(frame, aspect), active, other, face }
}

export function projectionTransform(projection: PrintProjection, draft: Draft) {
  const dims = sizeFor(draft.sizes[draft.garment], projection.view)
  return `translate(${projection.x} ${projection.y}) rotate(${projection.angle}) scale(${projection.scale}) translate(${-dims.w / 2} ${-dims.h / 2})`
}
