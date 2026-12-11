import { describe, expect, it } from 'vitest'
import { guidedPosition, outsidePrintArea } from './artwork'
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
