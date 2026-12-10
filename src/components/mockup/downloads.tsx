import { canvasToBlob, downloadBlob, loadImageFromBlob } from '@/lib/imageTools/imageUtils'
import { changeDpiBlob } from 'changedpi'
import { dataUrl, type Transfer } from './artwork'
import type { Draft } from './draft'
import { GarmentPreview } from './GarmentPreview'
import { chartSize, GARMENTS, isSleeve, PHOTO_URL, VIEW_KEYS, VIEWS, type View } from './garments'

async function pngFromSvg(svg: string, width: number, height: number) {
  const image = await loadImageFromBlob(new Blob([svg], { type: 'image/svg+xml' }))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { alpha: true })
  if (!context) throw new Error('O navegador não abriu o renderizador de imagens.')
  context.imageSmoothingQuality = 'high'
  context.drawImage(image, 0, 0, width, height)
  return canvasToBlob(canvas)
}

async function approvalImage(draft: Draft, view: View, modeled: boolean, photo?: string) {
  const { renderToStaticMarkup } = await import('react-dom/server')
  const markup = renderToStaticMarkup(<GarmentPreview draft={draft} view={view} modeled={modeled} photo={photo} />)
  const viewport = markup.match(/viewBox="([^"]+)"/)?.[1].split(' ').map(Number)
  const ratio = viewport ? viewport[3] / viewport[2] : 529 / 418
  const width = 1200
  const height = Math.round(width * ratio)
  // Set intrinsic dimensions so the browser resolves SVG paths directly on
  // the export grid even when the preview was small.
  return pngFromSvg(markup.replace('<svg ', `<svg width="${width}" height="${height}" `), width, height)
}

async function modelPhoto() {
  const response = await fetch(PHOTO_URL)
  if (!response.ok) throw new Error('Não foi possível carregar a foto do modelo.')
  return dataUrl(await response.blob())
}

export async function downloadApproval(draft: Draft, modeled: boolean, pdf: boolean) {
  const title = draft.title.trim() || GARMENTS[draft.garment].label
  const photo = modeled ? await modelPhoto() : undefined
  const faces = VIEW_KEYS.filter(face => !isSleeve(face) || draft.layers.some(layer => layer.view === face))
  const images = await Promise.all(faces.map(async face => loadImageFromBlob(await approvalImage(draft, face, modeled, photo))))
  const canvas = document.createElement('canvas')
  canvas.width = 2000
  canvas.height = faces.length > 2 ? 1560 : 1230
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Renderizador de imagem indisponível.')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  const size = chartSize(draft.garment, draft.sizes[draft.garment]) ?? 'medida personalizada'
  ctx.fillStyle = '#1d212a'
  ctx.font = 'bold 56px sans-serif'
  ctx.fillText(title, 80, 90, 1840)
  ctx.font = '32px sans-serif'
  ctx.fillText(`${GARMENTS[draft.garment].label} · ${size} · ${draft.quantity} peça(s)`, 80, 145, 1840)
  const format = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 })
  faces.forEach((face, index) => {
    const x = 80 + index % 2 * 940
    const y = index < 2 ? 198 : 1180
    const image = images[index]
    const maxHeight = index < 2 ? 800 : 250
    const scale = Math.min(900 / image.naturalWidth, maxHeight / image.naturalHeight)
    const w = image.naturalWidth * scale
    ctx.font = 'bold 29px sans-serif'
    ctx.fillText(VIEWS[face], x, y)
    ctx.drawImage(image, x + (900 - w) / 2, y + 24, w, image.naturalHeight * scale)
    const measures = draft.layers.filter(layer => layer.view === face)
      .map(layer => `${format.format(layer.width)} × ${format.format(layer.width * layer.ratio)} cm`)
    ctx.font = '25px sans-serif'
    ctx.fillText(measures.join(' · '), x, y + maxHeight + 63, 900)
  })
  const png = await canvasToBlob(canvas)
  if (!pdf) {
    downloadBlob(png, `${title} - mockup completo.png`)
    return
  }
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'landscape' })
  const height = 190
  const width = height * canvas.width / canvas.height
  const fittedWidth = Math.min(277, width)
  const fittedHeight = fittedWidth * canvas.height / canvas.width
  doc.addImage(await dataUrl(png), 'PNG', (297 - fittedWidth) / 2, (210 - fittedHeight) / 2, fittedWidth, fittedHeight, undefined, 'FAST')
  doc.save(`${title} - mockup completo.pdf`)
}

export async function downloadPrint(transfer: Transfer, ppi: number, pdf: boolean) {
  if (!pdf) {
    const png = await pngFromSvg(transfer.svg, transfer.widthPx, transfer.heightPx)
    downloadBlob(await changeDpiBlob(png, ppi), `${transfer.name} - ${ppi}ppi.png`)
    return
  }
  const { jsPDF } = await import('jspdf')
  await import('svg2pdf.js')
  const width = transfer.w * 10
  const height = transfer.h * 10
  const doc = new jsPDF({ unit: 'mm', format: [width, height], orientation: width > height ? 'landscape' : 'portrait', precision: 8 })
  const svg = new DOMParser().parseFromString(transfer.svg, 'image/svg+xml').documentElement
  await doc.svg(svg, { x: 0, y: 0, width, height })
  doc.save(`${transfer.name} - escala real.pdf`)
}
