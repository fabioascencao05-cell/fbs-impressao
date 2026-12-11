import { describe, expect, it } from 'vitest'
import { guidedPosition, outsidePrintArea, recoverLostLayer } from './artwork'
import type { Layer } from './draft'

const layer: Layer = {
  id: 'costas', view: 'back', name: 'Arte', artwork: '', width: 27, ratio: 37 / 27,
  x: 0, y: 0, angle: 0,
}
const area = { w: 46.2, h: 63.08 }

describe('posições guiadas de estampa', () => {
  it('posiciona uma arte grande na barra com as medidas originais', () => {
    const moved = { ...layer, ...guidedPosition(layer, area, 'basic', area.w / 2, area.h * .83) }
    expect(outsidePrintArea(moved, area, 'basic')).toBe(false)
    expect(moved.width).toBe(27)
    expect(moved.y + moved.width * moved.ratio / 2).toBeCloseTo(area.h)
  })

  it('desce um peito central da polo para baixo da abertura', () => {
    const print = { ...layer, view: 'front' as const, width: 25, ratio: 14 / 25 }
    const moved = { ...print, ...guidedPosition(print, area, 'polo', area.w / 2, area.h * .17) }
    expect(outsidePrintArea(moved, area, 'polo')).toBe(false)
    expect(moved.y).toBeGreaterThan(area.h * .29)
  })
})

it('recupera o Y perdido no rascunho sem modificar a matriz de 9 cm', () => {
  const lost = { ...layer, view: 'front' as const, x: 38.54, y: -101.57, width: 9, ratio: 6.63 / 9 }
  const recovered = recoverLostLayer(lost, area, 'basic')
  expect(outsidePrintArea(recovered, area, 'basic')).toBe(false)
  expect(recovered).toEqual({ ...lost, x: area.w / 2, y: area.h / 3 })
  expect(recoverLostLayer(recovered, area, 'basic')).toBe(recovered)
  expect(lost.y).toBe(-101.57)
})

it('preserva arte que ainda está parcialmente visível', () => {
  const partial = { ...layer, x: 5, y: 1, angle: 45 }
  expect(recoverLostLayer(partial, area, 'basic')).toBe(partial)
})
