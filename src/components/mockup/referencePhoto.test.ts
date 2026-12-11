import { describe, expect, it } from 'vitest'
import { newDraft } from './draft'
import { sizeFor, sleeveMeasurements } from './garments'
import { placementNotes } from './proofLayout'
import { captureKey, photoProjection, referenceKey, referencePhotoFor, validPhotoCorners, type PhotoCorners } from './referencePhoto'

describe('fotos próprias da polo feminina', () => {
  const corners: PhotoCorners = [{ x: 150, y: 118 }, { x: 650, y: 135 }, { x: 184, y: 770 }]

  it('mapeia os cantos físicos sem inverter o lado e rejeita uma marcação espelhada', () => {
    expect(validPhotoCorners(corners, 800, 900)).toBe(true)
    expect(validPhotoCorners([corners[1], corners[0], corners[2]], 800, 900)).toBe(false)
    expect(validPhotoCorners([corners[0], corners[1], { x: 340, y: 900 }], 800, 900)).toBe(false)

    const { point } = photoProjection(corners, 32, 50)
    expect(point(0, 0)).toEqual(corners[0])
    expect(point(32, 0)).toEqual(corners[1])
    expect(point(0, 50)).toEqual(corners[2])
    expect(point(16, 25)).toEqual({ x: 417, y: 452.5 })
  })

  it('usa uma foto apenas para a modelagem, as dimensões, a vista e as cores cadastradas', () => {
    const draft = newDraft()
    draft.garment = 'polo'
    draft.poloFit = 'fitted'
    const photo = { source: 'foto', width: 800, height: 900, corners, capture: captureKey(draft), reference: referenceKey(draft, 'front') }
    draft.referencePhotos = { front: photo }

    expect(referencePhotoFor(draft, 'front', true)).toBe(photo)
    expect(referencePhotoFor(draft, 'front', false)).toBeUndefined()
    expect(referencePhotoFor(draft, 'back', true)).toBeUndefined()
    expect(referencePhotoFor({ ...draft, poloFit: 'regular' }, 'front', true)).toBeUndefined()
    draft.sizes.polo.width++
    expect(referencePhotoFor(draft, 'front', true)).toBeUndefined()
    draft.sizes.polo.width--
    draft.colors.polo.left = '#101010'
    expect(referencePhotoFor(draft, 'front', true)).toBeUndefined()
  })

  it('usa as cotas de cada manga e mantém o cadastro compartilhado anterior como referência', () => {
    const draft = newDraft()
    draft.garment = 'polo'
    const profile = draft.sizes.polo
    Object.assign(profile, { sleeveWidth: 13, sleeveHeight: 14, sleeveHemGap: 2,
      sleeveBySide: { left: { width: 12, height: 10, hemGap: 0 } } })
    expect(sizeFor(profile, 'left')).toEqual({ w: 12, h: 10 })
    expect(sizeFor(profile, 'right')).toEqual({ w: 13, h: 14 })
    expect(sleeveMeasurements(profile, 'left').hemGap).toBe(0)
    const art = { id: 'manga', view: 'left' as const, name: 'E', x: 6, y: 6, width: 4, ratio: 1, angle: 0, artwork: '' }
    expect(placementNotes(draft, art)[1]).toMatch(/^2 cm/)

    const left = referenceKey(draft, 'left')
    const right = referenceKey(draft, 'right')
    profile.sleeveBySide!.left!.hemGap = 3
    expect(referenceKey(draft, 'left')).not.toBe(left)
    expect(referenceKey(draft, 'right')).toBe(right)
  })
})
