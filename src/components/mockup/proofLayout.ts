import { layerBounds } from './artwork'
import type { Draft, Layer } from './draft'
import { VIEW_KEYS, isSleeve, sizeFor, sleeveMeasurements, type View, type Rect } from './garments'

export type ProofAudience = 'client' | 'designer'
const digits = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 })

export function frontDetails(draft: Draft) {
  const height = sizeFor(draft.sizes[draft.garment], 'front').h
  const layers = draft.layers.filter(layer => layer.view === 'front').sort((a, b) => a.y - b.y)
  const chest = layers.find(layer => layer.y < height * .52)
  const hem = [...layers].reverse().find(layer => layer.y >= height * .65)
  const detail = chest ?? layers[0]
  return [
    ...(detail ? [{ layer: detail, label: chest ? 'Detalhe do peito' : detail === hem ? 'Detalhe da barra' : 'Detalhe da frente' }] : []),
    ...(hem && hem !== detail ? [{ layer: hem, label: 'Detalhe da barra' }] : []),
  ]
}

export function proofDetails(draft: Draft) {
  const choose = (face: 'front' | 'back') =>
    draft.layers.find(l => l.view === face && l.id === draft.detailLayers?.[face])
  const front = choose('front')
  const back = choose('back') ?? draft.layers.find(l => l.view === 'back')
  return [
    ...(draft.hideDetails ? [] : front ? [{ layer: front, label: 'Detalhe da frente' }] : frontDetails(draft)),
    ...(draft.showBackDetail && back ? [{ layer: back, label: 'Detalhe das costas' }] : []),
  ]
}

export function expandFrame(frame: Rect, aspect?: number): Rect {
  if (!aspect) return frame
  const w = Math.max(frame.w, frame.h * aspect)
  const h = Math.max(frame.h, frame.w / aspect)
  return { x: frame.x - (w - frame.w) / 2, y: frame.y - (h - frame.h) / 2, w, h }
}

export function placementNotes(draft: Draft, layer: Layer) {
  const measures = draft.sizes[draft.garment]
  const view = layer.view
  const size = sizeFor(measures, view)
  const bounds = layerBounds(layer)
  const swing = layer.x - size.w / 2
  if (isSleeve(view)) {
    const sleeve = sleeveMeasurements(measures, view)
    const reference = sleeve.height !== undefined && sleeve.width !== undefined && sleeve.hemGap !== undefined
      ? `${digits.format(sleeve.hemGap + size.h - bounds.y - bounds.h)} cm da barra da manga até a borda inferior`
      : 'Cota até a barra pendente'
    const across = Math.abs(swing) < .005 ? 'Centro da arte no eixo da área útil' : `Centro da arte a ${digits.format(Math.abs(swing))} cm do eixo da área útil, em direção ${(view === 'left') === (swing > 0) ? 'à borda externa' : 'ao corpo'}`
    return [across, reference]
  }
  const left = view === 'front' ? swing > 0 : swing < 0
  const center = Math.abs(swing) < .005 ? 'Centro da arte no eixo do corpo' : `Centro da arte a ${digits.format(Math.abs(swing))} cm ${left ? 'à esquerda' : 'à direita'} de quem veste`
  const offset = view === 'front' ? measures.frontNeckGap : measures.backNeckGap
  const vertical = offset === undefined ? 'Cota desde a gola pendente' : `${digits.format(offset + bounds.y)} cm da gola à borda superior da arte`
  return [center, vertical]
}

export function approvalViews(draft: Draft): View[] {
  const selected = VIEW_KEYS.filter(view => draft.proofViews?.length
    ? draft.proofViews.includes(view)
    : draft.layers.some(layer => layer.view === view))
  return selected.length ? selected : ['front']
}
