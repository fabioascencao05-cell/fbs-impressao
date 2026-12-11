import type { Draft } from './draft'
import { PHOTO_URL, SIZE_CHART, type Garment } from './garments'

export const DEFAULT_BACKGROUND = '#d6d7d9'
export const MODEL_PROOF_SCALE = .8
export function visualWidth(garment: Garment, fitted: boolean) {
  const base = garment === 'polo' && fitted ? SIZE_CHART.polo['Feminina M'] : SIZE_CHART[garment].M
  return base[0] * MODEL_PROOF_SCALE
}
const MODEL_MASK = '/mockup/modelos-mascara.png'

export function presentationBackground(draft: Pick<Draft, 'presentationBackground'>) {
  const value = draft.presentationBackground
  return value === 'transparent' || (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)) ? value : DEFAULT_BACKGROUND
}

async function loadPhoto(source: string) {
  const image = new Image()
  image.src = source
  await image.decode()
  return image
}

let modelPhoto: Promise<string> | undefined

export function prepareModelPhoto() {
  if (modelPhoto) return modelPhoto
  const promise = (async () => {
    // The matte belongs to the six fixed panels in PHOTO_URL. Preserve their
    // texture and color, including white cloth next to the gray backdrop.
    const [photo, matte] = await Promise.all([loadPhoto(PHOTO_URL), loadPhoto(MODEL_MASK)])
    if (photo.naturalWidth !== matte.naturalWidth || photo.naturalHeight !== matte.naturalHeight) {
      throw new Error('A máscara não corresponde à foto do modelo.')
    }
    const canvas = document.createElement('canvas')
    canvas.width = photo.naturalWidth
    canvas.height = photo.naturalHeight
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Não foi possível preparar o fundo do modelo.')
    ctx.drawImage(photo, 0, 0)
    ctx.globalCompositeOperation = 'destination-in'
    ctx.filter = 'blur(0.7px)'
    ctx.drawImage(matte, 0, 0)
    const url = canvas.toDataURL('image/png')
    canvas.width = canvas.height = 0
    return url
  })()
  modelPhoto = promise
  promise.catch(() => { if (modelPhoto === promise) modelPhoto = undefined })
  return promise
}
