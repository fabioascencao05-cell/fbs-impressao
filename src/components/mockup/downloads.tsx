import { canvasToBlob, downloadBlob, loadImageFromBlob } from '@/lib/imageTools/imageUtils'
import { changeDpiBlob } from 'changedpi'
import { dataUrl, layerBounds, type Transfer } from './artwork'
import type { Draft } from './draft'
import { GarmentPreview } from './GarmentPreview'
import { chartSize, GARMENTS, isSleeve, PHOTO_URL, sizeFor, VIEW_KEYS, VIEWS, type View } from './garments'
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
  for (const { view } of proofs) {
    if (modeled) urls.add(PHOTO_URL)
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

async function renderPhoto(draft: Draft, proof: ProofView, modeled: boolean, assets: PhotoAssets, width: number, numbered = false) {
  const { renderToStaticMarkup } = await import('react-dom/server')
  const markup = renderToStaticMarkup(<GarmentPreview draft={draft} view={proof.view} modeled={modeled} detail={proof.detail} assets={assets} numbered={numbered} />)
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
  x: number, y: number, width: number, height: number, labelSize = 34) {
  ctx.fillStyle = '#182137'
  ctx.font = `700 ${labelSize}px sans-serif`
  ctx.fillText(proofLabel(proof), x, y, width)
  const photoY = y + 30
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
  const photo = await renderPhoto(draft, proof, modeled, assets, 1800, true)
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

export async function renderApproval(draft: Draft, modeled: boolean) {
  const proofs: ProofView[] = VIEW_KEYS.map(view => ({ view }))
  if (draft.layers.some(layer => layer.view === 'front')) proofs.push({ view: 'front', detail: 'chest' })
  if (draft.garment === 'polo') proofs.push({ view: 'front', detail: 'collar' })
  const assets = await embedPhotos(draft, proofs, modeled)
  const measurements = draft.sizes[draft.garment]
  const colors = draft.colors[draft.garment]
  const width = 4000
  const margin = 100
  const header = 285
  const colorRow = 2220
  const firstRow = 2490
  const rows = VIEW_KEYS.flatMap(view => {
    const items = draft.layers.filter(layer => layer.view === view)
    return items.map((layer, index) => {
      const bounds = layerBounds(layer)
      const size = sizeFor(measurements, view)
      const name = layer.name.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/\s+/g, ' ').trim()
      const cuff = isSleeve(view) && measurements.sleeveHeight && measurements.sleeveHemGap !== undefined
        ? measurements.sleeveHemGap + size.h - bounds.y - bounds.h : undefined
      return {
        key: `${({ front: 'F', back: 'C', left: 'ME', right: 'MD' })[view]}${index + 1}`,
        title: `${VIEWS[view]} · ${name.length > 42 ? name.slice(0, 41) + '…' : name}`,
        dimensions: `${fmt.format(layer.width)} × ${fmt.format(layer.width * layer.ratio)} cm`,
        position: `Centro ${fmt.format(layer.x - size.w / 2)} cm do eixo · ${cuff === undefined ? fmt.format(layer.y) + ' cm do topo da área' : fmt.format(cuff) + ' cm da barra'} · ${fmt.format(layer.angle)}°`,
      }
    })
  })
  const height = Math.max(2900, firstRow + 82 * rows.length + 125)
  if (height > 9000) throw new Error('Há artes demais nesta prancha. Divida o pedido em projetos menores.')
  const { canvas, ctx } = makeCanvas(width, height)
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, width, height)
  ctx.fillStyle = '#182137'
  ctx.fillRect(0, 0, width, 24)
  ctx.font = '700 72px sans-serif'
  ctx.fillText(jobTitle(draft), margin, 127, 3000)
  ctx.font = '39px sans-serif'
  const style = draft.garment === 'polo' ? (draft.poloFit === 'fitted' || (!draft.poloFit && chartSize('polo', measurements)?.startsWith('Feminina')) ? ' feminina' : ' masculina') : ''
  ctx.fillText(`${GARMENTS[draft.garment].label}${style} · ${chartSize(draft.garment, measurements)?.replace(/^Feminina /, '') ?? 'Personalizado'} · ${draft.quantity} peça(s) · Peça aberta ${fmt.format(measurements.width)} × ${fmt.format(measurements.height)} cm`, margin, 201, 3500)
  ctx.textAlign = 'right'
  ctx.font = '34px sans-serif'
  ctx.fillText(`Rev. ${draft.revision ?? 1} · ${new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo' }).format(new Date(draft.updatedAt ?? Date.now()))}`, width - margin, 124)
  ctx.textAlign = 'left'

  for (const [index, proof] of proofs.entries()) {
    const main = index < 2
    const columns = proofs.length - 2
    const cardWidth = main ? 1870 : Math.floor((width - margin * 2 - (columns - 1) * 48) / columns)
    const x = margin + (main ? index : index - 2) * (cardWidth + (main ? 60 : 48))
    const y = main ? header : 1560
    const bodyHeight = main ? 1135 : 505
    const photo = await renderPhoto(draft, proof, modeled, assets, main ? 1600 : 1050)
    const blank = isSleeve(proof.view) && !draft.layers.some(layer => layer.view === proof.view)
    drawPanel(ctx, photo, proof, blank ? ['Sem estampa'] : [], x, y, cardWidth, bodyHeight, 45)
  }
  const swatches: [string, string][] = [['Corpo', colors.body], ['Gola', colors.collar], ['Manga esq.', colors.left], ['Manga dir.', colors.right]]
  if (draft.garment === 'polo') {
    const polo = draft.colors.polo
    swatches.push(['Punhos', polo.cuffs ?? polo.trim ?? colors.collar], ['Frisos', polo.trim ?? colors.collar], ['Botões', polo.buttons ?? polo.trim ?? colors.collar])
  }
  for (const [index, [label, hex]] of swatches.entries()) {
    const x = margin + index * 530
    ctx.fillStyle = hex
    ctx.fillRect(x, colorRow - 38, 50, 50)
    ctx.strokeStyle = '#bfc4cb'
    ctx.strokeRect(x, colorRow - 38, 50, 50)
    ctx.fillStyle = '#182137'
    ctx.font = '700 34px sans-serif'
    ctx.fillText(label, x + 67, colorRow - 7)
    ctx.font = '31px sans-serif'
    ctx.fillText(hex.toUpperCase(), x + 67, colorRow + 34)
  }
  ctx.fillStyle = '#182137'
  ctx.font = '700 47px sans-serif'
  ctx.fillText('Medidas das estampas', margin, 2360)
  ctx.font = '33px sans-serif'
  ctx.fillText('Esquerda e direita de quem veste · Posição a partir das referências do editor' + (measurements.sleeveWidth && measurements.sleeveHeight ? '' : ' · Área da manga estimada'), margin, 2415, width - margin * 2)
  rows.forEach((row, index) => {
    const y = firstRow + 82 * index
    ctx.fillStyle = index % 2 ? '#fff' : '#f3f5f7'
    ctx.fillRect(margin, y - 43, width - margin * 2, 78)
    ctx.fillStyle = '#182137'
    ctx.font = '700 36px sans-serif'
    ctx.fillText(row.key, margin + 24, y + 5)
    ctx.font = '36px sans-serif'
    ctx.fillText(row.title, margin + 155, y + 5, 1340)
    ctx.fillText(row.dimensions, 1770, y + 5)
    ctx.fillText(row.position, 2470, y + 5, 1400)
  })
  return { png: await canvasToBlob(canvas), width, height }
}

export async function downloadApproval(draft: Draft, modeled: boolean, pdf: boolean, proof?: Awaited<ReturnType<typeof renderApproval>>) {
  const { png, width, height } = proof ?? await renderApproval(draft, modeled)
  await saveProofPng(png, width, height, filename(`${jobTitle(draft)} - mockup completo`), pdf)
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
