import type { Draft } from './draft'
import { isSleeve, sizeFor, sleeveMeasurements, type View } from './garments'
import { studioProduct } from './studioPhotos'

export interface PhotoPoint { x: number; y: number }
export type PhotoCorners = [PhotoPoint, PhotoPoint, PhotoPoint]

export interface ReferencePhoto {
  source: string
  width: number
  height: number
  corners: PhotoCorners
  capture: string
  reference: string
}

export function captureKey(draft: Draft) {
  const profile = draft.sizes.polo
  const colors = draft.colors.polo
  const trim = colors.trim ?? colors.collar
  return JSON.stringify([profile.width, profile.height, colors.body, colors.left, colors.right, colors.collar,
    trim, colors.cuffs ?? trim, colors.buttons ?? trim])
}

export function referenceKey(draft: Draft, view: View) {
  const profile = draft.sizes.polo
  const area = sizeFor(profile, view)
  const hemGap = isSleeve(view) ? sleeveMeasurements(profile, view).hemGap : undefined
  const neckGap = view === 'front' ? profile.frontNeckGap : view === 'back' ? profile.backNeckGap : undefined
  return JSON.stringify([captureKey(draft), area.w, area.h, hemGap, neckGap])
}

export function referencePhotoFor(draft: Draft, view: View, modeled: boolean) {
  if (!modeled || studioProduct(draft) !== 'polo') return
  const photo = draft.referencePhotos?.[view]
  return photo?.reference === referenceKey(draft, view) ? photo : undefined
}

export function photoProjection(corners: PhotoCorners, w: number, h: number) {
  const [topLeft, topRight, bottomLeft] = corners
  const a = (topRight.x - topLeft.x) / w
  const b = (topRight.y - topLeft.y) / w
  const c = (bottomLeft.x - topLeft.x) / h
  const d = (bottomLeft.y - topLeft.y) / h
  return {
    transform: `matrix(${a} ${b} ${c} ${d} ${topLeft.x} ${topLeft.y})`,
    point: (x: number, y: number) => ({
      x: topLeft.x + a * x + c * y,
      y: topLeft.y + b * x + d * y,
    }),
  }
}

export function validPhotoCorners(points: PhotoPoint[], width: number, height: number): points is PhotoCorners {
  if (points.length !== 3) return false
  const [a, b, c] = points
  const dx = b.x - a.x, dy = b.y - a.y
  const ex = c.x - a.x, ey = c.y - a.y
  const fourth = { x: b.x + ex, y: b.y + ey }
  const inside = [...points, fourth].every(p =>
    Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= 0 && p.x <= width && p.y >= 0 && p.y <= height)
  // Reject coincident, mirrored and near-collinear points. The texture surface
  // is a local approximation, so the fourth corner must stay on the photo.
  return inside && dx >= width * .025 && ey >= height * .025 && dx * ey - dy * ex >= width * height * .001
}

export async function loadReferencePhoto(file: File) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('Escolha uma foto em JPG, PNG ou WebP.')
  if (file.size > 24 * 1024 * 1024) throw new Error('A foto deve ter até 24 MB.')
  const bitmap = await createImageBitmap(file)
  try {
    if (Math.min(bitmap.width, bitmap.height) < 300) throw new Error('Use uma foto com pelo menos 300 pixels no lado menor.')
    const scale = Math.min(1, 2200 / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    const width = canvas.width = Math.round(bitmap.width * scale)
    const height = canvas.height = Math.round(bitmap.height * scale)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Não foi possível abrir a foto.')
    ctx.drawImage(bitmap, 0, 0, width, height)
    return { source: canvas.toDataURL('image/webp', .93), width, height }
  } finally {
    bitmap.close()
  }
}
