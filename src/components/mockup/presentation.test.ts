import { describe, expect, it } from 'vitest'
import { DEFAULT_BACKGROUND, MODEL_PROOF_SCALE, presentationBackground } from './presentation'

describe('fundo e escala da apresentação', () => {
  it('aceita rascunhos antigos e valida cores', () => {
    expect(presentationBackground({})).toBe(DEFAULT_BACKGROUND)
    expect(presentationBackground({ presentationBackground: '#123456' })).toBe('#123456')
    expect(presentationBackground({ presentationBackground: 'transparent' })).toBe('transparent')
    expect(presentationBackground({ presentationBackground: 'url(invalid)' })).toBe(DEFAULT_BACKGROUND)
    expect(MODEL_PROOF_SCALE).toBe(.8)
  })
})
