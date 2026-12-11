import { describe, expect, it } from 'vitest'
import { clearModelBackdrop, DEFAULT_BACKGROUND, MODEL_PROOF_SCALE, presentationBackground } from './presentation'

describe('fundo e escala da apresentação', () => {
  it('aceita rascunhos antigos e valida cores', () => {
    expect(presentationBackground({})).toBe(DEFAULT_BACKGROUND)
    expect(presentationBackground({ presentationBackground: '#123456' })).toBe('#123456')
    expect(presentationBackground({ presentationBackground: 'transparent' })).toBe('transparent')
    expect(presentationBackground({ presentationBackground: 'url(invalid)' })).toBe(DEFAULT_BACKGROUND)
    expect(MODEL_PROOF_SCALE).toBe(.8)
  })
  it('remove somente fundo conectado à borda sem modificar RGB ou o interior do modelo', () => {
    const w = 15, h = 15
    const pixels = new Uint8ClampedArray(w * h * 4)
    const set = (x: number, y: number, color: number[]) => pixels.set([...color, 255], (y * w + x) * 4)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) set(x, y, [214, 215, 217])
    for (let y = 5; y < 10; y++) for (let x = 5; x < 10; x++) set(x, y, [248, 248, 248])
    set(7, 7, [214, 215, 217])
    clearModelBackdrop(pixels, w, h, w, h)
    expect(Array.from(pixels.slice(0, 4))).toEqual([214, 215, 217, 0])
    expect(pixels[(7 * w + 7) * 4 + 3]).toBe(255)
    expect(pixels[(5 * w + 5) * 4 + 3]).toBe(255)
  })
})
