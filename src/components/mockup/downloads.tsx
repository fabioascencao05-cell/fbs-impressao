import { BASIC_PHOTO, basicPhoto } from './basicPhoto'
import { canvasToBlob, downloadBlob, loadImageFromBlob } from '@/lib/imageTools/imageUtils'
import { changeDpiBlob } from 'changedpi'
import { dataUrl, layerBounds, layerPpi, type Transfer } from './artwork'
import type { Draft } from './draft'
import { presentationBackground, prepareModelPhoto } from './presentation'
import { referencePhotoFor } from './referencePhoto'
import { GarmentPreview } from './GarmentPreview'
import { sleevePhotoPath } from './physicalScene'
import { prepareSleeves } from './sleeveAssets'
import { chartSize, GARMENTS, isSleeve, PHOTO_URL, sizeFor, VIEW_KEYS, VIEWS, type View } from './garments'
import { photoPaths, studioProduct, type PhotoAssets, type PhotoDetail } from './studioPhotos'

import { approvalViews, proofDetails, placementNotes, type ProofAudience } from './proofLayout'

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

async function canvasFromSvg(svg: string, width: number, height: number) {
  const image = await loadImageFromBlob(new Blob([svg], { type: 'image/svg+xml' }))
  const { canvas, ctx } = makeCanvas(width, height)
  ctx.drawImage(image, 0, 0, width, height)
  return canvas
}

function proofLabel({ view, detail }: ProofView) {
  if (typeof detail === 'object') return detail.label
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
    if (referencePhotoFor(draft, view, modeled)) continue
    if (isSleeve(view)) urls.add(sleevePhotoPath(draft))
    else if (modeled) urls.add(draft.garment === 'basic' && !draft.femaleModel ? BASIC_PHOTO + view : PHOTO_URL)
    else {
      const { photo, trim } = photoPaths(draft, view)
      urls.add(photo)
      if (trim) urls.add(trim)
    }
  }
  const entries = await Promise.all([...urls].map(async url => {
    if (url.startsWith(BASIC_PHOTO)) return [url, await basicPhoto(url.endsWith('front') ? 'front' : 'back', draft.colors.basic)]
    if (url === PHOTO_URL) return [url, await prepareModelPhoto()]
    const response = await fetch(url)
    const blob = await response.blob()
    if (!response.ok || !blob.type.startsWith('image/')) throw new Error('A foto do mockup não carregou. Tente baixar novamente.')
    return [url, await dataUrl(blob)]
  }))
  return { ...Object.fromEntries(entries), ...(proofs.some(proof => isSleeve(proof.view) && !referencePhotoFor(draft, proof.view, modeled)) ? await prepareSleeves(draft) : {}) }
}

async function renderPhoto(draft: Draft, proof: ProofView, modeled: boolean, assets: PhotoAssets, width: number, numbered = false, aspect?: number) {
  const { renderToStaticMarkup } = await import('react-dom/server')
  const markup = renderToStaticMarkup(<GarmentPreview draft={draft} view={proof.view} modeled={modeled} detail={proof.detail} assets={assets} numbered={numbered} aspect={aspect} />)
  const viewport = markup.match(/viewBox="([^"]+)"/)?.[1].split(' ').map(Number)
  if (!viewport || !viewport.every(Number.isFinite) || viewport[2] <= 0 || viewport[3] <= 0) throw new Error('A área da foto é inválida.')
  const height = Math.round(width * viewport[3] / viewport[2])
  return canvasFromSvg(markup.replace('<svg ', `<svg width="${width}" height="${height}" `), width, height)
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
  const detail = proof.detail
  return draft.layers.filter(layer => layer.view === proof.view && (typeof detail !== 'object' || layer.id === detail.layerId)).map((layer, index) =>
    `${index + 1}. ${fmt.format(layer.width)} × ${fmt.format(layer.width * layer.ratio)} cm`)
}

function drawPanel(ctx: CanvasRenderingContext2D, photo: HTMLCanvasElement, proof: ProofView, lines: string[],
  x: number, y: number, width: number, height: number, labelSize = 34, background = '#f2f3f6') {
  ctx.fillStyle = '#182137'
  ctx.font = `700 ${labelSize}px sans-serif`
  ctx.fillText(proofLabel(proof), x, y, width)
  const photoY = y + 30
  const scale = Math.min(width / photo.width, height / photo.height)
  const photoWidth = photo.width * scale
  const photoHeight = photo.height * scale
  if (background !== 'transparent') {
    ctx.fillStyle = background
    ctx.fillRect(x, photoY, width, height)
  }
  ctx.drawImage(photo, x + (width - photoWidth) / 2, photoY + (height - photoHeight) / 2, photoWidth, photoHeight)
  photo.width = photo.height = 0
  ctx.font = '28px sans-serif'
  ctx.fillStyle = '#20273b'
  lines.forEach((line, index) => ctx.fillText(line, x + 4, photoY + height + 46 + index * 40, width - 8))
}

async function proofCard(draft: Draft, proof: ProofView, modeled: boolean, assets: PhotoAssets) {
  const photo = await renderPhoto(draft, proof, modeled, assets, 1800, true)
  const width = 1800
  const bodyWidth = width - 144
  const bodyHeight = Math.round(Math.min(1770, bodyWidth * photo.height / photo.width))
  const lines = labelLines(draft, proof)
  const { canvas, ctx } = makeCanvas(width, 320 + bodyHeight + lines.length * 40)
  if (presentationBackground(draft) !== 'transparent') {
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
  }
  drawHeading(ctx, draft, width)
  drawPanel(ctx, photo, proof, lines, 72, 243, bodyWidth, bodyHeight, 34, presentationBackground(draft))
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
  views.push(...detailProofs(draft).slice(2))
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

function detailProofs(draft: Draft): ProofView[] {
  const proofs: ProofView[] = [{ view: 'left' }, { view: 'right' }]
  for (const { layer, label } of proofDetails(draft)) proofs.push({ view: layer.view, detail: { layerId: layer.id, label } })
  if (draft.garment === 'polo' && !draft.hideDetails) proofs.push({ view: 'front', detail: 'collar' })
  return proofs
}

function drawPlacement(ctx: CanvasRenderingContext2D, draft: Draft, view: View, x: number, y: number, width: number) {
  const profile = draft.sizes[draft.garment]
  const size = sizeFor(profile, view)
  const sleeve = isSleeve(view)
  const scale = Math.min((width - 185) / size.w, 275 / size.h)
  const w = size.w * scale
  const h = size.h * scale
  const left = x + (width - w - 72) / 2
  const top = y + 90 + (275 - h) / 2
  ctx.fillStyle = '#152439'
  ctx.font = '700 42px sans-serif'
  ctx.fillText(VIEWS[view], x + 28, y + 51, width - 56)
  ctx.fillStyle = '#e8eef0'
  ctx.strokeStyle = '#7c909a'
  ctx.lineWidth = 3
  ctx.beginPath()
  if (sleeve) {
    ctx.moveTo(left - 28, top + h + 14)
    ctx.lineTo(left - 13, top - 12)
    ctx.quadraticCurveTo(left + w * .5, top - 59, left + w + 24, top + 5)
    ctx.lineTo(left + w + 18, top + h + 14)
  } else {
    ctx.moveTo(left - 18, top + h + 17)
    ctx.lineTo(left - 18, top + h * .34)
    ctx.lineTo(left - 61, top + h * .30)
    ctx.lineTo(left - 47, top + h * .09)
    ctx.lineTo(left + w * .31, top - 25)
    ctx.quadraticCurveTo(left + w * .5, top + 20, left + w * .69, top - 25)
    ctx.lineTo(left + w + 47, top + h * .09)
    ctx.lineTo(left + w + 61, top + h * .30)
    ctx.lineTo(left + w + 18, top + h * .34)
    ctx.lineTo(left + w + 18, top + h + 17)
  }
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  ctx.setLineDash([8, 6])
  ctx.strokeRect(left, top, w, h)
  ctx.beginPath()
  ctx.moveTo(left + w / 2, top)
  ctx.lineTo(left + w / 2, top + h)
  ctx.stroke()
  ctx.setLineDash([])
  draft.layers.filter(layer => layer.view === view).forEach((layer, index) => {
    const points = layerBounds(layer)
    const px = left + points.x * scale
    const py = top + points.y * scale
    ctx.strokeStyle = '#07776b'
    ctx.strokeRect(px, py, points.w * scale, points.h * scale)
    if (index >= 5) return
    const row = y + 110 + index * 50
    const labelX = x + width - 100
    ctx.beginPath()
    ctx.moveTo(px + points.w * scale, py + points.h * scale / 2)
    ctx.lineTo(labelX - 12, row - 9)
    ctx.stroke()
    ctx.fillStyle = '#07574e'
    ctx.font = '700 27px sans-serif'
    ctx.fillText(artCode(view, index), labelX, row)
  })
}

const artCode = (view: View, index: number) => `${({ front: 'F', back: 'C', left: 'ME', right: 'MD' })[view]}${index + 1}`
const colorNames: Record<string, string> = {
  '#f7f7f7': 'Branco', '#ffffff': 'Branco', '#19191a': 'Preto', '#102343': 'Marinho', '#1a2b4a': 'Marinho',
  '#10d4d5': 'Turquesa', '#eee4ce': 'Off-white', '#573727': 'Marrom',
  '#214535': 'Verde escuro', '#e7b82a': 'Amarelo', '#ad263c': 'Vermelho',
}

export async function renderApproval(draft: Draft, modeled: boolean, audience: ProofAudience = 'client') {
  const designer = audience === 'designer'
  const visible = designer ? VIEW_KEYS : approvalViews(draft)
  const body = visible.filter(view => !isSleeve(view))
  const main: ProofView[] = (body.length ? body : visible).map(view => ({ view }))
  const all = !designer && draft.enlargeAll
  const panels: ProofView[] = all
    ? [...(body.length ? visible.filter(isSleeve).map(view => ({ view })) : []),
        ...visible.flatMap(view => draft.layers.filter(l => l.view === view).map((layer, i) => ({
          view, detail: { layerId: layer.id, label: VIEWS[view] + ' · Arte ' + (i + 1) },
        })))]
    : detailProofs(draft).filter(p => visible.includes(p.view) && (!isSleeve(p.view) || body.length > 0))
  const enlarged = all || panels.some(p => p.view === 'back') ? panels.filter(p => typeof p.detail === 'object') : []
  const details = panels.filter(p => !enlarged.includes(p))
  const assets = await embedPhotos(draft, [...main, ...panels], modeled)
  const measurements = draft.sizes[draft.garment]
  const colors = draft.colors[draft.garment]
  const width = 4000
  const margin = 56
  const contentWidth = width - margin * 2
  const gap = 14
  const photoTop = 316
  const photoHeight = 2050
  const railEnd = photoTop + 30 + photoHeight
  const columns = Math.min(enlarged.length || 1, enlarged.length > 6 ? 4 : enlarged.length > 4 ? 3 : 2)
  const detailRows = Math.ceil(enlarged.length / columns)
  const detailHeight = Math.min(1480, Math.floor(3900 / Math.max(1, detailRows)) - 110)
  const photoSectionEnd = railEnd + detailRows * (detailHeight + 110)
  const diagramY = photoSectionEnd + 270
  const measuresY = diagramY + (designer ? 520 : 0)
  const rows = visible.flatMap(view => draft.layers.filter(layer => layer.view === view).map((layer, index) => ({
    code: artCode(view, index),
    view,
    title: layer.name.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/\s+/g, ' ').trim().slice(0, designer ? 55 : 32),
    dimensions: `${fmt.format(layer.width)} × ${fmt.format(layer.width * layer.ratio)} cm`,
    notes: placementNotes(draft, layer),
    angle: fmt.format(layer.angle),
    resolution: layerPpi(layer),
  })))
  const rowHeight = designer ? 147 : 81
  const lines = (draft.observation?.trim() || '').split(/\r?\n/).flatMap(line =>
    line.match(/.{1,78}(?:\s+|$)|.{1,78}/gu) ?? [''])
  const notes = draft.observation?.trim() ? lines : []
  const height = notes.length * 76 + Math.max(3000, measuresY + Math.max(1, designer ? rows.length : Math.ceil(rows.length / 2)) * rowHeight + 115)
  if (height > 9000) throw new Error('Há artes demais nesta prancha. Divida o pedido em projetos menores.')
  const { canvas, ctx } = makeCanvas(width, height)
  if (presentationBackground(draft) !== 'transparent') {
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, width, height)
  }
  ctx.fillStyle = '#17364b'
  ctx.fillRect(margin, 79, 96, 11)
  ctx.font = '700 34px sans-serif'
  ctx.fillText(designer ? 'FICHA DO DESIGNER' : 'APROVAÇÃO DO CLIENTE', margin + 130, 96)
  ctx.font = '700 80px sans-serif'
  ctx.fillText(jobTitle(draft), margin, 198, 3200)
  ctx.font = '50px sans-serif'
  const style = draft.garment === 'polo' ? (studioProduct(draft) === 'polo' ? ' feminina' : ' masculina') : ''
  ctx.fillText(`${GARMENTS[draft.garment].label}${style} · ${chartSize(draft.garment, measurements)?.replace(/^Feminina /, '') ?? 'Personalizado'} · ${draft.quantity} peça(s) · Peça aberta ${fmt.format(measurements.width)} × ${fmt.format(measurements.height)} cm`, margin, 263, 3520)
  ctx.textAlign = 'right'
  ctx.font = '34px sans-serif'
  ctx.fillText(`Rev. ${draft.revision ?? 1} · ${new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo' }).format(new Date(draft.updatedAt ?? Date.now()))}`, width - margin, 96)
  ctx.textAlign = 'left'

  // Tall front/back photographs and a close-up rail. Match the reference's
  // framing instead of fitting portrait subjects inside wide landscape boxes.
  const railWidth = !details.length ? 0 : main.length === 1 ? 1800 : 920
  const mainWidth = Math.floor((contentWidth - railWidth - gap * (main.length - (railWidth ? 0 : 1))) / main.length)
  for (const [index, proof] of main.entries()) {
    const photo = await renderPhoto(draft, proof, modeled, assets, mainWidth, false, mainWidth / photoHeight)
    drawPanel(ctx, photo, proof, [], margin + index * (mainWidth + gap), photoTop, mainWidth, photoHeight, 46, presentationBackground(draft))
  }
  const filled = details.filter(proof => !isSleeve(proof.view) || draft.layers.some(layer => layer.view === proof.view))
  filled.sort((a, b) => (isSleeve(a.view) ? 0 : a.detail && a.detail !== 'collar' ? 1 : 2) - (isSleeve(b.view) ? 0 : b.detail && b.detail !== 'collar' ? 1 : 2))
  const empty = details.filter(proof => isSleeve(proof.view) && !draft.layers.some(layer => layer.view === proof.view))
  const railX = margin + main.length * (mainWidth + gap)
  const emptyHeight = empty.length * 68
  const detailGap = 56
  const tileHeight = Math.min(railWidth > 1000 ? 2080 : 1060, (photoHeight + 30 - emptyHeight - Math.max(0, filled.length - 1) * detailGap) / Math.max(1, filled.length))
  for (const [index, proof] of filled.entries()) {
    const h = tileHeight - 30
    const photo = await renderPhoto(draft, proof, modeled, assets, railWidth, false, railWidth / h)
    drawPanel(ctx, photo, proof, [], railX, photoTop + index * (tileHeight + detailGap), railWidth, h, 40, presentationBackground(draft))
  }
  ctx.fillStyle = '#516578'
  ctx.font = '36px sans-serif'
  empty.forEach((proof, index) => ctx.fillText(`${VIEWS[proof.view]} · Sem estampa`, railX, railEnd - emptyHeight + 48 + index * 68, railWidth))

  if (enlarged.length) {
    const tile = Math.floor((contentWidth - gap * (columns - 1)) / columns)
    for (const [i, proof] of enlarged.entries()) {
      const photo = await renderPhoto(draft, proof, modeled, assets, tile, false, tile / detailHeight)
      drawPanel(ctx, photo, proof, [], margin + (i % columns) * (tile + gap), railEnd + 80 + Math.floor(i / columns) * (detailHeight + 110), tile, detailHeight, 44, presentationBackground(draft))
    }
  }
  const swatches: [string, string][] = [['Corpo', colors.body], ['Gola', colors.collar], ['Manga esq.', colors.left], ['Manga dir.', colors.right]]
  if (draft.garment === 'polo') {
    const polo = draft.colors.polo
    swatches.push(['Punhos', polo.cuffs ?? polo.trim ?? colors.collar], ['Frisos', polo.trim ?? colors.collar], ['Botões', polo.buttons ?? polo.trim ?? colors.collar])
  }
  for (const [index, [label, hex]] of swatches.entries()) {
    const x = margin + index * Math.floor(contentWidth / swatches.length)
    const y = photoSectionEnd + 55
    ctx.fillStyle = hex
    ctx.fillRect(x, y, 53, 53)
    ctx.strokeStyle = '#9da7ad'
    ctx.strokeRect(x, y, 53, 53)
    ctx.fillStyle = '#182137'
    ctx.font = '700 43px sans-serif'
    ctx.fillText(label, x + 71, y + 19, 432)
    ctx.font = '38px sans-serif'
    ctx.fillText(colorNames[hex.toLowerCase()] ?? hex.toUpperCase(), x + 71, y + 66, 432)
  }

  if (designer) {
    ctx.fillStyle = '#182137'
    ctx.font = '700 48px sans-serif'
    ctx.fillText('Posições na peça aberta', margin, diagramY - 95)
    ctx.font = '34px sans-serif'
    ctx.fillText('Vistas esquemáticas · Tracejado delimita a área útil do editor · Esquerda e direita de quem veste', margin, diagramY - 44)
    VIEW_KEYS.forEach((view, index) => drawPlacement(ctx, draft, view, margin + index * 960, diagramY, 920))
  }
  ctx.fillStyle = '#182137'
  ctx.font = '700 48px sans-serif'
  ctx.fillText('Medidas das estampas', margin, measuresY - 83)
  ctx.font = '35px sans-serif'
  ctx.fillText(designer ? 'Dimensão da arte visível · A matriz por vista inclui o espaçamento entre aplicações · Cotas pendentes exigem medição da peça' : 'Largura × altura · Esquerda e direita de quem veste', margin, measuresY - 34, contentWidth)
  if (!rows.length) ctx.fillText('Sem estampa', margin, measuresY + 44)
  rows.forEach((row, index) => {
    if (!designer) {
      const x = margin + (index % 2) * (contentWidth + gap) / 2
      const w = (contentWidth - gap) / 2
      const y = measuresY + Math.floor(index / 2) * rowHeight
      ctx.fillStyle = '#edf2f5'
      ctx.fillRect(x, y, w, rowHeight - 5)
      ctx.fillStyle = '#17364b'
      ctx.font = '600 50px sans-serif'
      const same = rows.filter(item => item.view === row.view)
      ctx.fillText(VIEWS[row.view] + (same.length > 1 ? ' ' + (same.indexOf(row) + 1) : ''), x + 26, y + 55, w * .47)
      ctx.textAlign = 'right'
      ctx.fillText(row.dimensions, x + w - 26, y + 55, w * .49)
      ctx.textAlign = 'left'
      return
    }
    const y = measuresY + rowHeight * index
    ctx.fillStyle = index % 2 ? '#fff' : '#f2f5f6'
    ctx.fillRect(margin, y, contentWidth, rowHeight - 2)
    ctx.fillStyle = '#182137'
    ctx.font = `700 ${designer ? 42 : 54}px sans-serif`
    ctx.fillText(`${designer ? row.code + '  ·  ' : ''}${VIEWS[row.view]}`, margin + 23, y + 55, 770)
    ctx.font = `${designer ? 42 : 54}px sans-serif`
    ctx.fillText(row.title, margin + 840, y + 55, 1900)
    ctx.fillText(row.dimensions, margin + 2930, y + 55)
    if (designer) {
      ctx.font = '36px sans-serif'
      ctx.fillText(`${row.notes[0]} · ${row.notes[1]}`, margin + 23, y + 94, contentWidth - 46)
      ctx.fillText(`Matriz DTF: ${VIEWS[row.view]} · Rotação ${row.angle}° · ${draft.quantity} peça(s)${row.resolution === undefined ? '' : ` · Origem raster ${Math.round(row.resolution)} PPI efetivos`}`, margin + 23, y + 134, contentWidth - 46)
    }
  })
  ctx.fillStyle = '#516578'
  ctx.font = '36px sans-serif'
  ctx.font = '600 58px sans-serif'
  notes.forEach((line, i) => ctx.fillText(line, margin, height - 116 - (notes.length - 1 - i) * 76, contentWidth))
  ctx.font = '36px sans-serif'
  const pictured = [...new Set([...main, ...filled].map(proof => proof.view))]
  const own = pictured.filter(view => referencePhotoFor(draft, view, modeled))
  const footer = own.length
    ? `Fotos próprias: ${own.map(view => VIEWS[view]).join(', ')} · ${own.length === pictured.length ? 'Aplicação simulada sobre a peça' : 'Demais vistas ilustrativas'}`
    : modeled && studioProduct(draft) === 'polo'
      ? 'Simulação com modelo · Base de polo genérica, modelagem feminina pendente'
      : 'Simulação de aplicação · Laterais ilustrativas · Calibração física da peça pendente'
  ctx.fillText(footer + (own.length ? '' : ' · Escala visual padrão · Medidas da arte plana'), margin, height - 45, contentWidth)
  return { png: await canvasToBlob(canvas), width, height, audience }
}

export async function downloadApproval(draft: Draft, modeled: boolean, pdf: boolean, proof?: Awaited<ReturnType<typeof renderApproval>>, audience: ProofAudience = 'client') {
  const { png, width, height, audience: format } = proof ?? await renderApproval(draft, modeled, audience)
  await saveProofPng(png, width, height, filename(`${jobTitle(draft)} - ${format === 'designer' ? 'ficha do designer' : 'mockup completo'}`), pdf)
}

async function printPng(transfer: Transfer, ppi: number) {
  return changeDpiBlob(await canvasToBlob(await canvasFromSvg(transfer.svg, transfer.widthPx, transfer.heightPx)), ppi)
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

// Photo-only output uses the same garment renderer as the screen. Compose
// sequentially so four views never need four full resolution canvases in RAM.
export async function downloadMockupPhotos(draft: Draft, views: View[]) {
  if (!views.length) throw new Error('Escolha pelo menos uma foto.')
  const modeled = !!draft.modeled
  const assets = await embedPhotos(draft, views.map(view => ({ view })), modeled)
  const columns = Math.min(2, views.length)
  const rows = Math.ceil(views.length / columns)
  const tile = rows === 2 ? 1440 : 1920
  const height = rows === 2 ? 1680 : 2400
  const { canvas, ctx } = makeCanvas(tile * columns, height * rows)
  const background = presentationBackground(draft)
  if (background !== 'transparent') {
    ctx.fillStyle = background
    ctx.fillRect(0, 0, canvas.width, canvas.height)
  }
  for (const [i, view] of views.entries()) {
    const photo = await renderPhoto(draft, { view }, modeled, assets, tile)
    const scale = Math.min(tile / photo.width, height / photo.height)
    const w = photo.width * scale
    const h = photo.height * scale
    const offset = views.length === 3 && i === 2 ? tile / 2 : 0
    ctx.drawImage(photo, offset + (i % columns) * tile + (tile - w) / 2, Math.floor(i / columns) * height + (height - h) / 2, w, h)
    photo.width = photo.height = 0
  }
  const name = filename(jobTitle(draft) + ' - ' + views.map(v => VIEWS[v]).join(' e '))
  downloadBlob(await canvasToBlob(canvas), name + '.png')
}
