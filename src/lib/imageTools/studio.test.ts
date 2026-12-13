import { describe, it, expect } from 'vitest'
import { cutout } from './cutout'
import { printSize } from './printPng'
import { tracePalette } from './tracePalette'
import { passArtToMockup, takeStudioArt } from '../../components/mockup/draft'

const options = { tolerance: 16, shadows: false, holes: false }
function fixture() {
  const data = new Uint8ClampedArray(7 * 7 * 4).fill(255)
  for (let y=1; y<6; y++) for (let x=1; x<6; x++) {
    if (x !== 3 || y !== 3) data.set([203,203,203,255], (y * 7 + x) * 4)
  }
  data.set([222,222,222,255], 12)
  return { width: 7, height: 7, data } as ImageData
}

describe('Studio DTF', () => {
  it('preserva cinza e branco interior ao recortar pelas bordas', () => {
    const { data } = cutout(fixture(), options)
    expect(data[3]).toBe(0)
    expect([...data.slice(12,16)]).toEqual([222,222,222,255])
    expect([...data.slice(32,36)]).toEqual([203,203,203,255])
    expect(data[99]).toBe(255)
  })
  it('separa a sombra clara do cinza mais escuro', () => {
    const { data } = cutout(fixture(), { ...options, shadows: true })
    expect(data[15]).toBe(0)
    expect(data[35]).toBe(255)
    expect(data[99]).toBe(255)
  })
  it('abre os vãos somente por opção', () => {
    expect(cutout(fixture(), { ...options, holes: true }).data[99]).toBe(0)
  })
  it('impede apagar tudo e protege arquivos já transparentes', () => {
    const image = fixture()
    image.data.fill(255)
    expect(() => cutout(image, options)).toThrow(/separar/)
    image.data.fill(0)
    expect(() => cutout(image, options)).toThrow(/transparentes/)
  })
  it('preserva um traço branco isolado e separa o fundo transparente', () => {
    const data = new Uint8ClampedArray(40000)
    data.set([255,255,255,255], 112)
    expect(tracePalette(data, 32, true)).toEqual([{r:255,g:255,b:255,a:255},{r:0,g:0,b:0,a:0}])
  })
  it('usa a cor mais comum em vez do primeiro pixel da borda', () => {
    const data = new Uint8ClampedArray([219,13,27,255, 219,12,26,255, 219,12,26,255])
    expect(tracePalette(data, 32, true)[0]).toEqual({r:219,g:12,b:26,a:255})
  })
  const box = { widthPx:600, heightPx:900, naturalWidthPx:1600, naturalHeightPx:1000, xPx:500, yPx:50 }
  it('dimensiona a área real do peito e das costas para 600 PPI', () => {
    expect(printSize(box,600,9)).toEqual({width:2126,height:3189})
    expect(printSize(box,600,28)).toEqual({width:6614,height:9921})
  })
  it('recusa imagens vazias, ilegíveis ou acima do limite', () => {
    expect(() => printSize({...box,empty:true},300)).toThrow()
    expect(() => printSize({...box,scanFailed:true},300)).toThrow()
    expect(() => printSize(box,600,120)).toThrow()
  })
  it('envia a vista e a largura uma única vez ao mockup', () => {
    const file = new Blob(['test']) as File
    passArtToMockup(file, 0.5, 8, 'right')
    expect(takeStudioArt()).toEqual({file, sourceRatio:0.5, widthCm:8, view:'right'})
    expect(takeStudioArt()).toBeUndefined()
  })
})
