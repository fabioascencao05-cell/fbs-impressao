import { canvasToBlob, downloadBlob, loadImageFromBlob } from '@/lib/imageTools/imageUtils'
import { changeDpiBlob } from 'changedpi'
import { dataUrl, type Transfer } from './artwork'
import type { Draft } from './draft'
import { GarmentPreview } from './GarmentPreview'
import { chartSize, GARMENTS, isSleeve, PHOTO_URL, VIEW_KEYS, VIEWS, type View } from './garments'
import { photoPaths, type PhotoAssets, type PhotoDetail } from './studioPhotos'

interface ProofView { view: View; detail?: PhotoDetail }
const fmt = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 })

function makeCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { alpha: true })
  if (!ctx) throw new Error('O navegador não abriu o renderizador de imagens.')
  ctx.imageSmoothingQuality = 'high'
  return { canvas, ctx }
}

async function pngFromSvg(svg: string, width: number, height: number) {
  const image = await loadImageFromBlob(new Blob([svg], { type: 'image/svg+xml' }))
  const { canvas, ctx } = makeCanvas(width, height)
  ctx.drawImage(image, 0, 0, width, height)
  return canvasToBlob(canvas)
}

function proofLabel({ view, detail }: ProofView) {
  if (detail === 'chest') return 'Detalhe do peito'
  if (detail === 'collar') return 'Detalhe da gola'
  return VIEWS[view]
}

function jobTitle(draft: Draft) {
  return draft.title.trim() || GARMENTS[draft.garment].label
}

function filename(label: string) {
  return label.normalize('NFC').replace(/[\\/:*?"<>|]/g, '-').replace(/\s+/g, ' ').trim() || 'FBS'
}

async function embedPhotos(draft: Draft, proofs: ProofView[], modeled: boolean): Promise<PhotoAssets> {
  const urls = new Set<string>()
  for (const { view, detail } of proofs) {
    if (modeled && !detail && !isSleeve(view)) urls.add(PHOTO_URL)
    else {
      const { photo, trim } = photoPaths(draft, view)
      urls.add(photo)
      if (trim) urls.add(trim)
    }
  }
  const entries = await Promise.all([...urls].map(async url => {
    const response = await fetch(url)
    const blob = await response.blob()
    if (!response.ok || !blob.type.startsWith('image/')) throw new Error('A foto do mockup não carregou. Tente baixar novamente.')
    return [url, await dataUrl(blob)]
  }))
  return Object.fromEntries(entries)
}

async function renderPhoto(draft: Draft, proof: ProofView, modeled: boolean, assets: PhotoAssets, width: number) {
  const { renderToStaticMarkup } = await import('react-dom/server')
  const markup = renderToStaticMarkup(<GarmentPreview draft={draft} view={proof.view} modeled={modeled} detail={proof.detail} assets={assets} numbered />)
  const viewport = markup.match(/viewBox="([^"]+)"/)?.[1].split(' ').map(Number)
  if (!viewport || !viewport.every(Number.isFinite) || viewport[2] <= 0 || viewport[3] <= 0) throw new Error('A área da foto é inválida.')
  const height = Math.round(width * viewport[3] / viewport[2])
  return loadImageFromBlob(await pngFromSvg(markup.replace('<svg ', `<svg width="${width}" height="${height}" `), width, height))
}

function drawHeading(ctx: CanvasRenderingContext2D, draft: Draft, width: number) {
  const sizes = draft.sizes[draft.garment]
  const size = chartSize(draft.garment, sizes) ?? 'Personalizado'
  ctx.fillStyle = '#182137'
  ctx.font = '700 52px sans-serif'
  ctx.fillText(jobTitle(draft), 72, 86, width - 144)
  ctx.fillStyle = '#47506a'
  ctx.font = '30px sans-serif'
  ctx.fillText(`${GARMENTS[draft.garment].label} · ${size} · ${draft.quantity} peça(s)`, 72, 137, width - 144)
  ctx.fillText(`Peça aberta · ${fmt.format(sizes.width)} × ${fmt.format(sizes.height)} cm · largura × altura`, 72, 180, width - 144)
}

function labelLines(draft: Draft, proof: ProofView) {
  if (proof.detail === 'collar') return []
  return draft.layers.filter(layer => layer.view === proof.view).map((layer, index) =>
    `${index + 1}. ${layer.name}    ${fmt.format(layer.width)} × ${fmt.format(layer.width * layer.ratio)} cm`)
}

function drawPanel(ctx: CanvasRenderingContext2D, photo: HTMLImageElement, proof: ProofView, lines: string[],
  x: number, y: number, width: number, height: number) {
  ctx.fillStyle = '#182137'
  ctx.font = '700 34px sans-serif'
  ctx.fillText(proofLabel(proof), x, y, width)
  const photoY = y + 25
  const scale = Math.min(width / photo.naturalWidth, height / photo.naturalHeight)
  const photoWidth = photo.naturalWidth * scale
  const photoHeight = photo.naturalHeight * scale
  ctx.fillStyle = '#f2f3f6'
  ctx.fillRect(x, photoY, width, height)
  ctx.drawImage(photo, x + (width - photoWidth) / 2, photoY + (height - photoHeight) / 2, photoWidth, photoHeight)
  ctx.font = '28px sans-serif'
  ctx.fillStyle = '#20273b'
  lines.forEach((line, index) => ctx.fillText(line, x + 4, photoY + height + 46 + index * 40, width - 8))
}

async function proofCard(draft: Draft, proof: ProofView, modeled: boolean, assets: PhotoAssets) {
  const photo = await renderPhoto(draft, proof, modeled, assets, 1800)
  const width = 1800
  const bodyWidth = width - 144
  const bodyHeight = Math.round(Math.min(1770, bodyWidth * photo.naturalHeight / photo.naturalWidth))
  const lines = labelLines(draft, proof)
  const { canvas, ctx } = makeCanvas(width, 320 + bodyHeight + lines.length * 40)
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  drawHeading(ctx, draft, width)
  drawPanel(ctx, photo, proof, lines, 72, 243, bodyWidth, bodyHeight)
  return { png: await canvasToBlob(canvas), width: canvas.width, height: canvas.height }
}

async function saveProofPng(png: Blob, width: number, height: number, name: string, pdf: boolean) {
  if (!pdf) {
    downloadBlob(png, `${name}.png`)
    return
  }
  const { jsPDF } = await import('jspdf')
  const landscape = width >= height
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: landscape ? 'landscape' : 'portrait' })
  const pageWidth = doc.internal.pageSize.getWidth()
  const pageHeight = doc.internal.pageSize.getHeight()
  const scale = Math.min((pageWidth - 20) / width, (pageHeight - 20) / height)
  doc.addImage(await dataUrl(png), 'PNG', (pageWidth - width * scale) / 2, (pageHeight - height * scale) / 2, width * scale, height * scale, undefined, 'FAST')
  doc.save(`${name}.pdf`)
}

export async function downloadApprovalView(draft: Draft, view: View, modeled: boolean, pdf: boolean) {
  const proof = { view }
  const { png, width, height } = await proofCard(draft, proof, modeled, await embedPhotos(draft, [proof], modeled))
  await saveProofPng(png, width, height, filename(`${jobTitle(draft)} - ${VIEWS[view]}`), pdf)
}

export async function downloadApprovalZip(draft: Draft, modeled: boolean) {
  const views: ProofView[] = VIEW_KEYS.map(view => ({ view }))
  if (draft.layers.some(layer => layer.view === 'front')) views.push({ view: 'front', detail: 'chest' })
  if (draft.garment === 'polo') views.push({ view: 'front', detail: 'collar' })
  const assets = await embedPhotos(draft, views, modeled)
  const { default: Zip } = await import('jszip')
  const zip = new Zip()
  // Render one view at a time to keep the browser memory bounded.
  for (const view of views) {
    const { png } = await proofCard(draft, view, modeled, assets)
    zip.file(`${filename(proofLabel(view))}.png`, await png.arrayBuffer())
  }
  downloadBlob(await zip.generateAsync({ type: 'blob' }), `${filename(jobTitle(draft))} - mockups com medidas.zip`)
}

export async function downloadApproval(draft: Draft, modeled: boolean, pdf: boolean) {
  const proofs: ProofView[] = VIEW_KEYS.filter(face => !isSleeve(face) || draft.layers.some(layer => layer.view === face)).map(view => ({ view }))
  const assets = await embedPhotos(draft, proofs, modeled)
  const images = await Promise.all(proofs.map(proof => renderPhoto(draft, proof, modeled, assets, 980)))
  const legends = proofs.map(proof => labelLines(draft, proof))
  const rowOneHeight = 864 + 40 * Math.max(legends[0].length, legends[1].length)
  const rowTwoHeight = proofs.length > 2 ? 420 + 40 * Math.max(legends[2].length, legends[3]?.length ?? 0) : 0
  const { canvas, ctx } = makeCanvas(2000, 330 + rowOneHeight + rowTwoHeight)
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  drawHeading(ctx, draft, canvas.width)
  proofs.forEach((proof, index) => drawPanel(ctx, images[index], proof, legends[index], 72 + index % 2 * 946,
    index < 2 ? 246 : 246 + rowOneHeight, 910, index < 2 ? 752 : 305))
  await saveProofPng(await canvasToBlob(canvas), canvas.width, canvas.height, filename(`${jobTitle(draft)} - mockup completo`), pdf)
}

async function printPng(transfer: Transfer, ppi: number) {
  return changeDpiBlob(await pngFromSvg(transfer.svg, transfer.widthPx, transfer.heightPx), ppi)
}

export async function downloadPrintZip(transfers: Transfer[], ppi: number, title: string) {
  const { default: Zip } = await import('jszip')
  const zip = new Zip()
  for (const transfer of transfers) {
    const png = await printPng(transfer, ppi)
    zip.file(`${filename(transfer.name)} - ${ppi}ppi.png`, await png.arrayBuffer())
  }
  downloadBlob(await zip.generateAsync({ type: 'blob' }), `${filename(title)} - artes DTF.zip`)
}

export async function downloadPrint(transfer: Transfer, ppi: number, pdf: boolean) {
  if (!pdf) {
    downloadBlob(await printPng(transfer, ppi), `${filename(transfer.name)} - ${ppi}ppi.png`)
    return
  }
  const { jsPDF } = await import('jspdf')
  await import('svg2pdf.js')
  const width = transfer.w * 10
  const height = transfer.h * 10
  const doc = new jsPDF({ unit: 'mm', format: [width, height], orientation: width > height ? 'landscape' : 'portrait', precision: 8 })
  const svg = new DOMParser().parseFromString(transfer.svg, 'image/svg+xml').documentElement
  await doc.svg(svg, { x: 0, y: 0, width, height })
  doc.save(`${filename(transfer.name)} - escala real.pdf`)
}
