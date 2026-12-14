import { describe, expect, it } from 'vitest'
import { newDraft, type Layer } from './draft'
import { approvalViews, expandFrame, frontDetails, proofDetails, placementNotes } from './proofLayout'
import { sizeFor } from './garments'

const logo: Layer = {
  id: 'peito', view: 'front', name: 'Logo', artwork: '', x: 26, y: 14, width: 9, ratio: .5, angle: 0,
}

describe('prancha FBS', () => {
  it('isola as aplicações afastadas do peito e da barra', () => {
    const draft = { ...newDraft(), layers: [logo, { ...logo, id: 'barra', y: 57 }] }
    expect(frontDetails(draft).map(item => [item.layer.id, item.label])).toEqual([
      ['peito', 'Detalhe do peito'], ['barra', 'Detalhe da barra'],
    ])
    draft.layers.shift()
    expect(frontDetails(draft).map(item => item.label)).toEqual(['Detalhe da barra'])
  })

  it('mantém toda a área de uma aplicação ao adaptar o recorte', () => {
    const crop = expandFrame({ x: 10, y: 30, w: 50, h: 100 }, 1.5)
    expect(crop).toEqual({ x: -40, y: 30, w: 150, h: 100 })
  })

  it('identifica o lado de quem veste e exige referência para a cota vertical', () => {
    const draft = newDraft()
    const x = sizeFor(draft.sizes.basic, 'front').w / 2 + 3
    expect(placementNotes(draft, { ...logo, x })).toEqual([
      'Centro da arte a 3 cm à esquerda de quem veste', 'Cota desde a gola pendente',
    ])
    draft.sizes.basic.backNeckGap = 0
    expect(placementNotes(draft, { ...logo, x, view: 'back' })).toEqual([
      'Centro da arte a 3 cm à direita de quem veste', '11,75 cm da gola à borda superior da arte',
    ])
  })

  it('usa a margem informada na manga, inclusive quando é zero', () => {
    const draft = newDraft()
    expect(placementNotes(draft, { ...logo, view: 'left' })[1]).toBe('Cota até a barra pendente')
    Object.assign(draft.sizes.basic, { sleeveWidth: 14, sleeveHeight: 12, sleeveHemGap: 0 })
    expect(placementNotes(draft, { ...logo, view: 'left', x: 9, y: 6 })[1]).toBe('3,75 cm da barra da manga até a borda inferior')
  })
})
it('filtra só a aprovação, sem remover artes de produção', () => {
  const draft = { ...newDraft(), layers: [logo, { ...logo, id: 'esq', view: 'left' as const }] }
  expect(approvalViews(draft)).toEqual(['front', 'left'])
  expect(approvalViews({ ...draft, proofViews: ['left'] })).toEqual(['left'])
  expect(draft.layers).toHaveLength(2)
  expect(approvalViews(newDraft())).toEqual(['front'])
})

it('seleciona a arte das costas sem mudar a matriz nem depender da frente', () => {
  const a = { ...logo, id: 'a', view: 'back' as const }
  const b = { ...a, id: 'b', y: 50 }
  const draft = { ...newDraft(), layers: [logo, a, b], hideDetails: true }
  expect(proofDetails(draft)).toHaveLength(0)
  const chosen = { ...draft, showBackDetail: true, detailLayers: { back: 'b' } }
  expect(proofDetails(chosen)).toEqual([{ layer: b, label: 'Detalhe das costas' }])
  expect(proofDetails({ ...chosen, layers: [a] })[0].layer).toBe(a)
  expect(proofDetails({ ...chosen, hideDetails: false })).toHaveLength(2)
  expect(chosen.layers).toEqual([logo, a, b])
})
