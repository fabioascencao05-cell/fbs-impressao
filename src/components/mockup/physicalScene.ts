import type { Draft, Layer } from './draft'
import { sizeFor, type Garment, type Measurements, type Rect, type View } from './garments'

export type PaperGuide = { format: 'A4' | 'A3'; landscape: boolean }
export function paperSize(paper: PaperGuide) {
  const [w, h] = paper.format === 'A3' ? [29.7, 42] : [21, 29.7]
  return paper.landscape ? { w: h, h: w } : { w, h }
}

// Photo landmarks are estimates until measured against the physical garment.
// They project the SAME cm coordinates; camera changes never mutate the layer.
export function torsoProjection(measures: Measurements, view: View, body: Rect, neckY: number, baseWidth = measures.width) {
  const area = sizeFor(measures, view)
  const sx = body.w / baseWidth
  // One physical scale for BOTH art axes. Independent fits squeeze lettering
  // when a generic photo's silhouette differs from the selected size chart.
  const sy = sx
  const gap = view === 'front' ? measures.frontNeckGap : measures.backNeckGap
  const x = body.x + (body.w - area.w * sx) / 2
  const y = neckY + (gap ?? 2) * sy
  return { x, y, sx, sy, transform: `translate(${x} ${y}) scale(${sx} ${sy})` }
}

export function fitToPaper(ratio: number, paper: PaperGuide, angle = 0) {
  const size = paperSize(paper)
  const radians = angle * Math.PI / 180
  const cos = Math.abs(Math.cos(radians))
  const sin = Math.abs(Math.sin(radians))
  return Math.min(size.w / (cos + ratio * sin), size.h / (sin + ratio * cos))
}

export function resizePlacement(layer: Layer, previous: Measurements, next: Measurements, scaleArtwork: boolean): Layer {
  const before = sizeFor(previous, layer.view)
  const after = sizeFor(next, layer.view)
  if (scaleArtwork) {
    return { ...layer, x: layer.x * after.w / before.w, y: layer.y * after.h / before.h,
      width: layer.width * Math.min(after.w / before.w, after.h / before.h) }
  }
  return { ...layer, x: layer.x + (after.w - before.w) / 2 }
}

export function frameWithPaper(frame: Rect, paper: PaperGuide | undefined, enabled: boolean | undefined,
  center: { x: number; y: number }, project: (x: number, y: number) => { x: number; y: number }) {
  if (!paper || !enabled) return frame
  const sheet = paperSize(paper)
  const corners = [-1, 1].flatMap(dx => [-1, 1].map(dy => project(center.x + dx * sheet.w / 2, center.y + dy * sheet.h / 2)))
  const x = Math.min(frame.x, ...corners.map(point => point.x - 5))
  const y = Math.min(frame.y, ...corners.map(point => point.y - 5))
  return { x, y, w: Math.max(frame.x + frame.w, ...corners.map(point => point.x + 5)) - x,
    h: Math.max(frame.y + frame.h, ...corners.map(point => point.y + 5)) - y }
}

export function guideCenter(measures: Measurements, view: View) {
  // The viewport must never depend on a moving layer or its selection.
  const size = sizeFor(measures, view)
  return { x: size.w / 2, y: size.h / 2 }
}

export function wornBody(garment: Garment, front: boolean): Rect {
  if (garment === 'baby') return { x: 84, y: 63, w: 260, h: front ? 408 : 405 }
  return { x: 80, y: 48, w: 264, h: 463 }
}

export const sleevePhotoPath = (draft: Draft) => `/mockup/lateral/${draft.garment === 'polo' ? 'polo' : 'malha'}.webp`


// Coordinates remain relative to the inset guide. The actual garment is wider
// and extends below it; own calibrated photographs and sleeves retain their area.
export function placementArea(measures: Measurements, view: View, calibrated = false) {
  const guide = sizeFor(measures, view)
  if (calibrated || view === 'left' || view === 'right') return { x: 0, y: 0, ...guide }
  const gap = (view === 'front' ? measures.frontNeckGap : measures.backNeckGap) ?? 2
  return { x: (guide.w - measures.width) / 2, y: 0, w: measures.width, h: Math.max(.1, measures.height - gap) }
}

export function hemCenter(area: Rect, artworkHeight: number, inset = 1) {
  return Math.max(area.y + area.h / 2, area.y + area.h - artworkHeight / 2 - inset)
}

export function cameraPercent(value: number) {
  return Math.max(50, Math.min(1200, Math.round(value / 10) * 10))
}

// Correct the garment-only photo's aspect against its chosen width and length.
// The stamp always uses a single uniform pixels-per-cm scale.
export function studioPhotoHeightScale(measures: Measurements, body: Rect, neckY: number) {
  return (body.w / measures.width) * measures.height / Math.max(1, body.y + body.h - neckY)
}

// A worn photo is illustrative; map the physical placement to its landmarks
// without stretching the person or distorting the artwork.
export function wornTorsoProjection(measures: Measurements, view: View, body: Rect, neckY: number, hemY: number) {
  const p = torsoProjection(measures, view, body, neckY)
  const gap = (view === 'front' ? measures.frontNeckGap : measures.backNeckGap) ?? 2
  const sy = Math.max(1, hemY - neckY) / measures.height
  const y = neckY + gap * sy
  return { ...p, y, sy, correction: p.sx / sy, transform: `translate(${p.x} ${y}) scale(${p.sx} ${sy})` }
}

export function snapPlacement(x: number, y: number, area: Rect, enabled: boolean, tolerance = .45) {
  if (!enabled) return { x, y }
  const snap = (value: number, targets: number[]) => {
    const nearest = targets.reduce((best, next) => Math.abs(next - value) < Math.abs(best - value) ? next : best)
    return Math.abs(nearest - value) <= tolerance ? nearest : value
  }
  return { x: snap(x, [area.x + area.w / 2]), y: snap(y, [area.y + area.h / 2]) }
}

export function moveLayerOrder(layers: Layer[], id: string, direction: -1 | 1) {
  const index = layers.findIndex(l => l.id === id)
  if (index < 0) return layers
  const view = layers[index].view
  let target = index + direction
  while (target >= 0 && target < layers.length && layers[target].view !== view) target += direction
  if (target < 0 || target >= layers.length) return layers
  const copy = [...layers]
  ;[copy[index], copy[target]] = [copy[target], copy[index]]
  return copy
}


// Keep sizes, rotations and artwork unchanged. Equal spacing uses the visible
// rotated bounding boxes, rather than center-to-center distance.
export function distributeLayers(layers: Layer[], area: Rect, axis: 'x' | 'y', gap = .5): Layer[] | undefined {
  if (layers.length < 2 || layers.some(l => l.view !== layers[0].view)) return
  const items = layers.map(layer => {
    const r = layer.angle * Math.PI / 180
    const w = layer.width, h = w * layer.ratio
    const extent = axis === 'x' ? Math.abs(w * Math.cos(r)) + Math.abs(h * Math.sin(r)) : Math.abs(w * Math.sin(r)) + Math.abs(h * Math.cos(r))
    return { layer, extent }
  }).sort((a,b) => a.layer[axis] - b.layer[axis])
  const total = items.reduce((sum,item) => sum + item.extent,0)
  const size = axis === 'x' ? area.w : area.h
  const min = area[axis]
  if (total + (items.length - 1) * gap > size + 1e-6) return
  const spacing = (size - total) / (items.length - 1)
  let cursor = min
  const positions = new Map<string, number>()
  for (const item of items) {
    positions.set(item.layer.id, cursor + item.extent / 2)
    cursor += item.extent + spacing
  }
  return layers.map(layer => ({ ...layer, [axis]: positions.get(layer.id)! }))
}
