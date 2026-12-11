import { describe, expect, it } from 'vitest'
import { fitToPaper, paperSize, torsoProjection } from './physicalScene'
import { newDraft } from './draft'
import { studioPhotoScene } from './studioPhotos'

describe('geometria física compartilhada', () => {
  it('projeta o mesmo deslocamento físico em fotografias de dimensões diferentes', () => {
    const measures = { width: 52, height: 70, sleeve: 19, frontNeckGap: 2 }
    const photos = [
      { body: { x: 0, y: 0, w: 312, h: 420 }, neckY: 49 },
      { body: { x: 80, y: 48, w: 264, h: 463 }, neckY: 109 },
    ]
    for (const { body, neckY } of photos) {
      const p = torsoProjection(measures, 'front', body, neckY)
      const centerX = measures.width * .84 / 2 + 5
      const topY = 7
      expect((p.x + centerX * p.sx - (body.x + body.w / 2)) / p.sx).toBeCloseTo(5)
      expect((p.y + topY * p.sy - neckY) / p.sy).toBeCloseTo(9)
      expect(9 * p.sx / body.w).toBeCloseTo(9 / 52)
    }
  })

  it('respeita cotas explícitas de gola e mantém coordenadas da arte intactas', () => {
    const draft = newDraft()
    draft.layers = [{ id: 'a', name: 'arte', view: 'front', x: 20, y: 12, width: 9, angle: 17, ratio: .5, artwork: '' }]
    const original = structuredClone(draft.layers)
    draft.sizes.basic.frontNeckGap = 2
    const first = studioPhotoScene(draft, 'front').active
    draft.sizes.basic.frontNeckGap = 5
    const second = studioPhotoScene(draft, 'front').active
    expect(second.y - first.y).toBeCloseTo(3 * 263 / draft.sizes.basic.width)
    expect(draft.layers).toEqual(original)
  })

  it('A4/A3 em retrato e paisagem têm medidas físicas corretas', () => {
    expect(paperSize({ format: 'A4', landscape: false })).toEqual({ w: 21, h: 29.7 })
    expect(paperSize({ format: 'A3', landscape: false })).toEqual({ w: 29.7, h: 42 })
    expect(paperSize({ format: 'A3', landscape: true })).toEqual({ w: 42, h: 29.7 })
    expect(paperSize({ format: 'A4', landscape: true })).toEqual({ w: 29.7, h: 21 })
  })

  it('ajuste explícito à folha conserva proporção e limita ambos os eixos', () => {
    expect(fitToPaper(2, { format: 'A4', landscape: false })).toBe(14.85)
    expect(fitToPaper(.5, { format: 'A3', landscape: true })).toBe(42)
  })
})
