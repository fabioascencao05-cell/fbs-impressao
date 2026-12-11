import { describe, expect, it } from 'vitest'
import { torsoProjection } from './physicalScene'
import { visualWidth, DEFAULT_BACKGROUND, MODEL_PROOF_SCALE, presentationBackground } from './presentation'

describe('fundo e escala da apresentação', () => {
  it('aceita rascunhos antigos e valida cores', () => {
    expect(presentationBackground({})).toBe(DEFAULT_BACKGROUND)
    expect(presentationBackground({ presentationBackground: '#123456' })).toBe('#123456')
    expect(presentationBackground({ presentationBackground: 'transparent' })).toBe('transparent')
    expect(presentationBackground({ presentationBackground: 'url(invalid)' })).toBe(DEFAULT_BACKGROUND)
    expect(MODEL_PROOF_SCALE).toBe(.8)
  })
})

it('mantém uma base visual por corte sem alterar as dimensões ou o eixo da matriz', () => {
  const panel = { x: 10, y: 0, w: 264, h: 463 }
  for (const width of [52, 55, 60]) {
    const profile = { width, height: 76, sleeve: 19 }
    const result = torsoProjection(profile, 'front', panel, 109, visualWidth('basic', false))
    expect(result.sx * 9).toBeCloseTo(54)
    expect(result.x + width * .42 * result.sx).toBeCloseTo(142)
    expect(profile.width).toBe(width)
  }
  expect(visualWidth('polo', true)).toBeCloseTo(34.4)
  expect(visualWidth('polo', false)).toBeCloseTo(44)
  expect(visualWidth('baby', false)).toBeCloseTo(34.4)
})
