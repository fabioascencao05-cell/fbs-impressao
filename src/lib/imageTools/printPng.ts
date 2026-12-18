import { screenStrip, type ShirtScreen } from "./shirtScreen"
import { encodeRgbaPng } from '../pngWriter'
import type { ContentBox } from '../trimImage'
import { loadImageFromBlob } from './imageUtils'

export function printSize(box: ContentBox, ppi: number, cm?: number, fallback = box.widthPx) {
  if (box.empty || box.scanFailed) throw new Error('Confira a área visível da arte antes de imprimir.')
  const width = cm ? Math.max(1, Math.round(cm * ppi / 2.54)) : fallback
  const height = Math.max(1, Math.round(width * box.heightPx / box.widthPx))
  if (width * height > 100_000_000 || Math.max(width, height) > 16000)
    throw new Error('Reduza a medida ou escolha 300 PPI para exportar.')
  return { width, height }
}

// Render strips at the final scale, so even a 28 × 42 cm back print at 600 PPI
// does not need a full-size output canvas. All strips share the same transform.
export async function printPng(file: File, box: ContentBox, width: number, height: number, ppi: number, solid: boolean, screen?: ShirtScreen) {
  const image = await loadImageFromBlob(file)
  async function* strips() {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = Math.min(256, height)
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('Renderizador de imagem indisponível.')
    ctx.imageSmoothingQuality = 'high'
    let visible = false
    for (let top = 0; top < height; top += canvas.height) {
      const rows = Math.min(canvas.height, height - top)
      ctx.clearRect(0, 0, width, rows)
      ctx.drawImage(image, box.xPx, box.yPx, box.widthPx, box.heightPx, 0, -top, width, height)
      const rgba = ctx.getImageData(0, 0, width, rows).data
      if (screen) {
        screenStrip(rgba, width, top, ppi, screen)
        await new Promise(resolve => setTimeout(resolve, 0))
      }
      for (let i = 3; i < rgba.length; i += 4) {
        if (solid) rgba[i] = rgba[i] >= 128 ? 255 : 0
        if (rgba[i]) visible = true
      }
      yield { rgba, rows }
    }
    if (!visible) throw new Error('O resultado ficou vazio. Confira a transparência e o tamanho.')
  }
  return encodeRgbaPng(width, height, ppi, strips())
}
