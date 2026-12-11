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

export function guideCenter(layers: Layer[], selected: string | undefined, measures: Measurements, view: View) {
  const layer = layers.find(item => item.id === selected && item.view === view)
  const size = sizeFor(measures, view)
  return { x: layer?.x ?? size.w / 2, y: layer?.y ?? size.h / 2 }
}

export function wornBody(garment: Garment, front: boolean): Rect {
  if (garment === 'baby') return { x: 84, y: 63, w: 260, h: front ? 408 : 405 }
  return { x: 80, y: 48, w: 264, h: 463 }
}

export const sleevePhotoPath = (draft: Draft) => `/mockup/lateral/${draft.garment === 'polo' ? 'polo' : 'malha'}.webp`
