import { describe, expect, it } from 'vitest'
import { cameraPercent, distributeLayers, fitToPaper, hemCenter, moveLayerOrder, paperSize, placementArea, resizePlacement, snapPlacement, studioPhotoHeightScale, torsoProjection, wornTorsoProjection } from './physicalScene'
import { newDraft } from './draft'
import { sizeFor } from './garments'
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
    expect(fitToPaper(2, { format: 'A4', landscape: false }, 90)).toBeCloseTo(10.5)
  })

  it('preserva a medida e o deslocamento do eixo ao mudar de peça ou largura útil', () => {
    const draft = newDraft()
    const before = draft.sizes.basic
    const targets = [draft.sizes.baby, { ...before, width: 60, sleeveWidth: 16 }]
    for (const view of ['front', 'left'] as const) {
      const layer = { id: 'a', name: 'arte', view, x: sizeFor(before, view).w / 2 + 2, y: 6, width: 9, angle: 15, ratio: .5, artwork: '' }
      for (const next of targets) {
        const moved = resizePlacement(layer, before, next, false)
        expect(moved.x - sizeFor(next, view).w / 2).toBeCloseTo(2)
        expect(moved).toMatchObject({ y: 6, width: 9, angle: 15 })
      }
    }
  })
})

describe('movimento e zoom independentes da escala física', () => {
  it('usa toda a altura real da peça, inclusive a barra além da guia', () => {
    const m = { width: 55, height: 76, sleeve: 19, backNeckGap: 2 }
    const area = placementArea(m, 'back')
    expect(area.x).toBeCloseTo(-4.4)
    expect(area.h).toBe(74)
    expect(hemCenter(area, 10)).toBe(68)
    expect(hemCenter(area, 10)).toBeGreaterThan(sizeFor(m, 'back').h)
    expect(placementArea(m, 'back', true).h).toBe(sizeFor(m, 'back').h)
  })
  it('calibra a fotografia da peça sem alterar a proporção da estampa', () => {
    for (const width of [43, 55, 60, 76]) {
      const m = { width, height: 76, sleeve: 19 }
      const body = { x: 91, y: 37, w: 264, h: 535 }
      const neck = 58, factor = studioPhotoHeightScale(m, body, neck)
      const p = torsoProjection(m, 'back', { ...body, y: body.y * factor, h: body.h * factor }, neck * factor)
      expect(p.sx).toBe(p.sy)
      expect(28 * p.sx / body.w).toBeCloseTo(28 / width)
      expect(p.y + placementArea(m, 'back').h * p.sy).toBeCloseTo((body.y + body.h) * factor)
      const worn = wornTorsoProjection(m, 'back', body, neck, 572)
      expect(worn.sy * worn.correction).toBeCloseTo(worn.sx)
      expect(worn.y + placementArea(m, 'back').h * worn.sy).toBeCloseTo(572)
    }
  })
  it('limita a câmera sem alterar medidas', () => {
    expect([cameraPercent(10), cameraPercent(127), cameraPercent(1300)]).toEqual([50, 130, 1200])
  })
})

it('encaixa no eixo apenas dentro da tolerância e permite movimento livre', () => {
  const area = { x: -4, y: 0, w: 55, h: 74 }
  expect(snapPlacement(23.3, 37.2, area, true)).toEqual({ x: 23.5, y: 37 })
  expect(snapPlacement(22, 35, area, true)).toEqual({ x: 22, y: 35 })
  expect(snapPlacement(23.3, 37.2, area, false)).toEqual({ x: 23.3, y: 37.2 })
})
it('reordena somente camadas da mesma vista sem modificar a matriz', () => {
  const item = (id: string, view: 'front' | 'back') => ({ id, view, name: id, x: 20, y: 20, width: 9, ratio: .5, angle: 0, artwork: '' })
  const layers = [item('a','back'), item('b','front'), item('c','back')]
  expect(moveLayerOrder(layers, 'a', 1).map(l => l.id)).toEqual(['c','b','a'])
  expect(moveLayerOrder(layers, 'a', -1)).toBe(layers)
  expect(layers.map(l => l.id)).toEqual(['a','b','c'])
})

it('distribui pelas bordas rotacionadas com espaços iguais e conserva medidas', () => {
  const item = (id: string, x: number, width: number, angle = 0) => ({ id, view:'back' as const, name:id,x,y:20,width,ratio:.5,angle,artwork:'' })
  const layers = [item('a',5,10),item('b',15,8,90),item('c',30,12)]
  const moved = distributeLayers(layers,{x:0,y:0,w:50,h:74},'x')!
  expect(moved.map(l=>l.x)).toEqual([5,24,44])
  expect(moved.map(l=>[l.width,l.ratio,l.angle,l.y])).toEqual(layers.map(l=>[l.width,l.ratio,l.angle,l.y]))
  expect(layers.map(l=>l.x)).toEqual([5,15,30])
  expect(distributeLayers(layers,{x:0,y:0,w:26,h:74},'x')).toBeUndefined()
})
