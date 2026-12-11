import type { Draft } from './draft'
import { PHOTO_WIDTH, PHOTO_HEIGHT } from './garments'

export const DEFAULT_BACKGROUND = '#d6d7d9'
export const MODEL_PROOF_SCALE = .8

export function presentationBackground(draft: Pick<Draft, 'presentationBackground'>) {
  const value = draft.presentationBackground
  return value === 'transparent' || (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)) ? value : DEFAULT_BACKGROUND
}

// Only the known neutral backdrop connected to a photo-cell boundary is removed.
// Never run this on customer artwork or alter the photographed garment's RGB.
export function clearModelBackdrop(data: Uint8ClampedArray, width: number, height: number, cellWidth: number, cellHeight: number) {
  if (width % cellWidth || height % cellHeight || data.length !== width * height * 4) throw new Error('Base fotográfica incompatível.')
  const queue = new Int32Array(cellWidth * cellHeight)
  const visited = new Uint8Array(queue.length)
  for (let top = 0; top < height; top += cellHeight) {
    for (let left = 0; left < width; left += cellWidth) {
      visited.fill(0)
      let start = 0, end = 0
      const ref = [0, 0, 0]
      // Sample background at four corners; the cropped models are centered.
      const samples = [[4, 4], [cellWidth - 5, 4], [4, cellHeight - 5], [cellWidth - 5, cellHeight - 5]]
      for (const [x, y] of samples) {
        const offset = ((top + y) * width + left + x) * 4
        for (let c = 0; c < 3; c++) ref[c] += data[offset + c] / samples.length
      }
      const enqueue = (x: number, y: number) => {
        if (x < 0 || x >= cellWidth || y < 0 || y >= cellHeight) return
        const index = y * cellWidth + x
        if (visited[index]) return
        visited[index] = 1
        const offset = ((top + y) * width + left + x) * 4
        const rgb = [data[offset], data[offset + 1], data[offset + 2]]
        // The source background is pale neutral gray; reject skin, denim and
        // brighter white fabric. Conservative tolerance leaves the garment intact.
        if (Math.max(...rgb) - Math.min(...rgb) > 15 || Math.max(...rgb.map((v, c) => Math.abs(v - ref[c]))) > 11) return
        queue[end++] = index
        data[offset + 3] = 0
      }
      for (let x = 0; x < cellWidth; x++) { enqueue(x, 0); enqueue(x, cellHeight - 1) }
      for (let y = 0; y < cellHeight; y++) { enqueue(0, y); enqueue(cellWidth - 1, y) }
      while (start < end) {
        const index = queue[start++]
        const x = index % cellWidth, y = Math.floor(index / cellWidth)
        enqueue(x - 1, y); enqueue(x + 1, y); enqueue(x, y - 1); enqueue(x, y + 1)
      }
    }
  }
}

let modelCache: { source: string; promise: Promise<string> } | undefined
export function prepareModelPhoto(source: string): Promise<string> {
  if (modelCache?.source === source) return modelCache.promise
  const promise = (async () => {
    const image = new Image()
    image.src = source
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.naturalWidth
    canvas.height = image.naturalHeight
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('Não foi possível preparar o fundo do modelo.')
    ctx.drawImage(image, 0, 0)
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height)
    clearModelBackdrop(pixels.data, canvas.width, canvas.height, PHOTO_WIDTH, PHOTO_HEIGHT)
    ctx.putImageData(pixels, 0, 0)
    const url = canvas.toDataURL('image/png')
    canvas.width = canvas.height = 0
    return url
  })()
  modelCache = { source, promise }
  promise.catch(() => { if (modelCache?.promise === promise) modelCache = undefined })
  return promise
}
