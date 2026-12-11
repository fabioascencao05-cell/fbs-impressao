import type { Draft } from './draft'
import { sleevePhotoPath } from './physicalScene'

const tinted = new Map<string, Promise<string>>()
export const sleeveToneKey = (path: string, color: string) => `${path}#${color}`

// Chromium's standalone SVG image renderer can drop filtered sleeve bitmaps.
// Bake ONLY textile tone (never artwork) through the same path in editor/export.
function fabricTone(path: string, hex: string) {
  const key = sleeveToneKey(path, hex)
  const cached = tinted.get(key)
  if (cached) return cached
  const promise = (async () => {
    const image = new Image()
    image.src = path
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.naturalWidth
    canvas.height = image.naturalHeight
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('Não foi possível preparar a cor da manga.')
    ctx.drawImage(image, 0, 0)
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height)
    const color = [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255)
    if (color.some(value => !Number.isFinite(value))) throw new Error('Cor de tecido inválida.')
    for (let at = 0; at < pixels.data.length; at += 4) {
      if (!pixels.data[at + 3]) continue
      const luminance = (pixels.data[at] * .2126 + pixels.data[at + 1] * .7152 + pixels.data[at + 2] * .0722) / 255
      for (let channel = 0; channel < 3; channel++) {
        const value = color[channel]
        pixels.data[at + channel] = 255 * (value * .93 + (.10 + .58 * value) * (luminance - .72))
      }
    }
    ctx.putImageData(pixels, 0, 0)
    const url = canvas.toDataURL('image/png')
    canvas.width = canvas.height = 0
    return url
  })()
  if (tinted.size > 32) tinted.delete(tinted.keys().next().value!)
  tinted.set(key, promise)
  promise.catch(() => tinted.delete(key))
  return promise
}

export async function sleeveColorAssets(path: string, colors: string[]) {
  return Object.fromEntries(await Promise.all([...new Set(colors)].map(async color => [sleeveToneKey(path, color), await fabricTone(path, color)])))
}

export function sleeveColors(draft: Draft) {
  const colors = draft.colors[draft.garment]
  return [colors.body, colors.left, colors.right, draft.colors.polo.cuffs ?? draft.colors.polo.trim ?? colors.collar, draft.colors.polo.trim ?? colors.collar]
}

export const prepareSleeves = (draft: Draft) => sleeveColorAssets(sleevePhotoPath(draft), sleeveColors(draft))
