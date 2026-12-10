import { canvasToBlob, downloadBlob, loadImageFromBlob } from '@/lib/imageTools/imageUtils'
import { changeDpiBlob } from 'changedpi'
import { dataUrl, type Transfer } from './artwork'
import type { Draft } from './draft'
import { GarmentPreview } from './GarmentPreview'
import { GARMENTS, isSleeve, PHOTO_URL, VIEW_KEYS, VIEWS, type View } from './garments'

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
  const ratio = isSleeve(view) ? 360 / 388 : modeled ? 620 / 418 : 529 / 418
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

export async function downloadApproval(draft: Draft, view: View, modeled: boolean, pdf: boolean) {
  const title = draft.title.trim() || GARMENTS[draft.garment].label
  const photo = modeled && (pdf || !isSleeve(view)) ? await modelPhoto() : undefined
  if (!pdf) {
    downloadBlob(await approvalImage(draft, view, modeled, photo), `${title} - ${VIEWS[view]}.png`)
    return
  }
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  for (const [index, face] of VIEW_KEYS.entries()) {
    if (index) doc.addPage()
    doc.setFontSize(12)
    doc.text('FBS Impressão', 15, 17)
    doc.setFontSize(22)
    doc.text(doc.splitTextToSize(title, 180).slice(0, 2), 15, 31)
    doc.setFontSize(11)
    doc.text(`${GARMENTS[draft.garment].label} · ${VIEWS[face]} · ${draft.quantity} peça(s)`, 15, 53)
    const png = await approvalImage(draft, face, modeled, photo)
    const dims = doc.getImageProperties(await dataUrl(png))
    const height = Math.min(150, 177 * dims.height / dims.width)
    const width = height * dims.width / dims.height
    doc.addImage(await dataUrl(png), 'PNG', (210 - width) / 2, 58, width, height, undefined, 'FAST')
    let y = 216
    for (const layer of draft.layers.filter(item => item.view === face).slice(0, 12)) {
      const dimsText = `${layer.width.toFixed(2)} × ${(layer.width * layer.ratio).toFixed(2)} cm`
      doc.text(`${layer.name.slice(0, 50)}   ${dimsText}`, 15, y)
      y += 5.5
    }
    doc.setFontSize(9)
    doc.text('Prévia para aprovação. Medidas indicam o tamanho da estampa.', 15, 285)
  }
  doc.save(`${title} - aprovação.pdf`)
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
