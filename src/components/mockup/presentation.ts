import type { Draft } from './draft'
import { PHOTO_URL } from './garments'

export const DEFAULT_BACKGROUND = '#d6d7d9'
export const MODEL_PROOF_SCALE = .8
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
    ctx.drawImage(matte, 0, 0)
    const url = canvas.toDataURL('image/png')
    canvas.width = canvas.height = 0
    return url
  })()
  modelPhoto = promise
  promise.catch(() => { if (modelPhoto === promise) modelPhoto = undefined })
  return promise
}
