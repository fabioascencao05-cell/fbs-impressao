import DOMPurify from 'dompurify'
import { computeContentBox } from '@/lib/trimImage'
import { rotatedAabbCm } from '@/lib/geometry'
import type { Layer, Font, TextAlignment } from './draft'
import { loadCustomFont } from './localFonts'
import { GARMENTS, POLO_PLACKET, VIEWS, type Garment, type Rect, type View } from './garments'
import inter from '@fontsource/inter/files/inter-latin-700-normal.woff?url'
import regular from '@fontsource/inter/files/inter-latin-400-normal.woff?url'
import heavy from '@fontsource/inter/files/inter-latin-900-normal.woff?url'
import slanted from '@fontsource/inter/files/inter-latin-700-italic.woff?url'
import serifItalic from '@fontsource/playfair-display/files/playfair-display-latin-700-italic.woff?url'
import archivo from '@fontsource/archivo-black/files/archivo-black-latin-400-normal.woff?url'
import playfair from '@fontsource/playfair-display/files/playfair-display-latin-700-normal.woff?url'

export const SVG_NS = 'http://www.w3.org/2000/svg'
export const ACCEPT_ART = '.png,.jpg,.jpeg,.webp,.svg'
const IMAGE_URI = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/i
const FONT_URLS = { inter, regular, heavy, slanted, archivo, playfair, serifItalic }
const FONT_CACHE = new Map<Font, Promise<import('opentype.js').Font>>()

export function dataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

export function artUrl(svg: string) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

function parseSvg(svg: string) {
  const root = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement
  if (root.localName !== 'svg' || root.namespaceURI !== SVG_NS) throw new Error('Arquivo SVG inválido.')
  return root
}

function cleanSvg(text: string) {
  const source = new DOMParser().parseFromString(text, 'image/svg+xml')
  const allowed = new Set(['fill', 'stroke', 'stop-color', 'color', 'opacity', 'fill-opacity', 'stroke-opacity',
    'stop-opacity', 'stroke-width', 'fill-rule', 'clip-rule', 'stroke-linecap', 'stroke-linejoin'])
  for (const style of source.querySelectorAll('style')) {
    const css = (style.textContent ?? '').replace(/\/\*[\s\S]*?\*\//g, '')
    for (const rule of css.matchAll(/(?:^|(?<=}))\s*(\.[\w-]+(?:\s*,\s*\.[\w-]+)*)\s*\{([^{}]*)\}/g)) {
      const classes = rule[1].split(',').map(selector => selector.trim().slice(1))
      for (const element of source.querySelectorAll('[class]')) {
        if (!classes.some(name => element.classList.contains(name))) continue
        for (const declaration of rule[2].split(';')) {
          const [property, value] = declaration.split(':').map(part => part.trim())
          if (!allowed.has(property) || !value) continue
          if (/^(?:#[0-9a-f]{3,8}|[a-z-]+|[\d.]+%?|rgba?\([\d.,%\s]+\)|url\(#[\w-]+\))$/i.test(value)
            && !element.getAttribute('style')?.split(';').some(part => part.split(':')[0].trim() === property)) {
            element.setAttribute(property, value)
          }
        }
      }
    }
  }
  const safe = DOMPurify.sanitize(new XMLSerializer().serializeToString(source), {
    USE_PROFILES: { svg: true, svgFilters: true },
    FORBID_TAGS: ['style', 'animate', 'set', 'animateTransform', 'animateMotion', 'foreignObject'],
  })
  const root = parseSvg(safe.replace(/<svg(?=\s|>)(?![^>]*\bxmlns=)/, `<svg xmlns="${SVG_NS}"`))
  for (const node of [root, ...root.querySelectorAll('*')]) {
    for (const attribute of [...node.attributes]) {
      const value = attribute.value.trim()
      if (attribute.localName === 'href' && !(value.startsWith('#') || (node.localName === 'image' && IMAGE_URI.test(value))))
        node.removeAttributeNode(attribute)
      if (/url\s*\(/i.test(value) && /url\s*\(\s*["']?(?!#)[^)]/i.test(value.replace(/url\(\s*["']?#[^)]*\)/gi, '')))
        node.removeAttribute(attribute.name)
    }
  }
  return root
}

function svgWithBounds(content: string, box: Rect) {
  return `<svg xmlns="${SVG_NS}" width="${box.w}" height="${box.h}" viewBox="${box.x} ${box.y} ${box.w} ${box.h}">${content}</svg>`
}

export async function importArtwork(original: File): Promise<Pick<Layer, 'name' | 'artwork' | 'ratio' | 'pixels' | 'rasterInSvg' | 'trimWarning' | 'sourceFile'>> {
  if (original.size > 20_000_000) throw new Error('Use uma arte de até 20 MB por camada.')
  const extension = original.name.split('.').pop()?.toLowerCase()
  const typeFromName = extension === 'jpg' || extension === 'jpeg' ? 'image/jpeg'
    : extension === 'png' || extension === 'webp' ? `image/${extension}` : ''
  const isSvg = original.type === 'image/svg+xml' || extension === 'svg'
  const rasterType = /^image\/(png|jpeg|webp)$/.test(original.type) ? original.type : typeFromName
  if (!isSvg && !rasterType) throw new Error('Use PNG, JPG, WebP ou SVG.')
  const vector = isSvg ? cleanSvg(await original.text()) : null
  // SVG files from a drawing editor often have only a viewBox, or a physical
  // width in millimetres. Use a consistent window to locate the visible art.
  let vectorRatio: number | undefined
  if (vector) {
    const dimensions = vector.getAttribute('viewBox')?.trim().split(/[\s,]+/).map(Number)
    if (dimensions?.length === 4 && dimensions[2] > 0 && dimensions[3] > 0) {
      vectorRatio = dimensions[3] / dimensions[2]
      const scale = 1800 / Math.max(dimensions[2], dimensions[3])
      vector.setAttribute('width', String(Math.max(1, Math.round(dimensions[2] * scale))))
      vector.setAttribute('height', String(Math.max(1, Math.round(dimensions[3] * scale))))
    }
  }
  const file = vector
    ? new File([new XMLSerializer().serializeToString(vector)], original.name, { type: 'image/svg+xml' })
    : new File([original], original.name, { type: rasterType })
  const box = await computeContentBox(file)
  if (box.scanFailed) throw new Error('Não foi possível medir a área visível. Abra a arte no Studio e confira a transparência antes de importar.')
  if (box.empty || box.widthPx <= 0 || box.heightPx <= 0) throw new Error('A imagem está sem área visível.')
  const inner = vector
    ? new XMLSerializer().serializeToString(vector)
    : `<image width="${box.naturalWidthPx}" height="${box.naturalHeightPx}" href="${await dataUrl(file)}"/>`
  const fillsViewport = box.widthPx === box.naturalWidthPx && box.heightPx === box.naturalHeightPx
  const ratio = fillsViewport && vectorRatio ? vectorRatio : box.heightPx / box.widthPx
  return {
    name: original.name,
    sourceFile: original,
    artwork: svgWithBounds(inner, { x: box.xPx, y: box.yPx, w: box.widthPx, h: box.heightPx }),
    ratio,
    pixels: isSvg ? undefined : box.widthPx,
    rasterInSvg: vector?.querySelector('image, feImage') != null,
    trimWarning: !vector && fillsViewport ? 'A imagem ocupa todo o quadro. Se houver fundo opaco, remova-o no Studio; ele também entra na medida.' : undefined,
  }
}

// Reframe the original wrapper without resampling or regenerating customer art.
// Repeated changes always start at the same source, never at a previous crop.
export async function reframeArtwork(layer: Layer, alphaThreshold = 0): Promise<Partial<Layer>> {
  const source = layer.originalArtwork ?? layer.artwork
  const file = new File([source], 'original.svg', { type: 'image/svg+xml' })
  const box = await computeContentBox(file, alphaThreshold)
  if (box.scanFailed || box.empty) throw new Error('Não foi possível identificar a área visível neste limite. Preserve todos os pixels ou confira a imagem no Studio.')
  const root = parseSvg(source)
  const vb = root.getAttribute('viewBox')?.split(/[\s,]+/).map(Number)
  if (!vb || vb.length !== 4) throw new Error('A origem desta arte precisa ser reimportada para medir o recorte.')
  const x = vb[0] + box.xPx / box.naturalWidthPx * vb[2]
  const y = vb[1] + box.yPx / box.naturalHeightPx * vb[3]
  const w = box.widthPx / box.naturalWidthPx * vb[2]
  const h = box.heightPx / box.naturalHeightPx * vb[3]
  root.setAttribute('viewBox', `${x} ${y} ${w} ${h}`)
  root.setAttribute('width', String(w))
  root.setAttribute('height', String(h))
  const originalPixels = layer.originalPixels ?? layer.pixels
  return { artwork: new XMLSerializer().serializeToString(root), ratio: h / w,
    originalArtwork: source, originalPixels, trimAlpha: alphaThreshold,
    pixels: originalPixels === undefined ? undefined : originalPixels * box.widthPx / box.naturalWidthPx,
    trimWarning: alphaThreshold > 0 ? 'Recorte por opacidade aplicado às bordas. Confira detalhes finos; o arquivo original está preservado.' : undefined,
  }
}

export async function vectorText(value: string, font: Font, color: string, alignment: TextAlignment = 'left', lineSpacing = 1.2) {
  const text = value.trim()
  if (!text) throw new Error('Digite o texto da estampa.')
  let pending = FONT_CACHE.get(font)
  if (!pending) {
    const bytes = font.startsWith('local:') ? loadCustomFont(font) : fetch(FONT_URLS[font as keyof typeof FONT_URLS]).then(response => response.arrayBuffer())
    pending = Promise.all([import('opentype.js'), bytes])
      .then(([opentype, bytes]) => opentype.parse(bytes))
    FONT_CACHE.set(font, pending)
    pending.catch(() => FONT_CACHE.delete(font))
  }
  const face = await pending
  if ([...text].some(letter => !/\s/.test(letter) && face.charToGlyphIndex(letter) === 0))
    throw new Error('A fonte escolhida não tem um dos caracteres digitados.')
  const lines = text.split('\n')
  const widths = lines.map(line => face.getAdvanceWidth(line, 100))
  const maxWidth = Math.max(...widths)
  const paths = lines.map((line, index) => {
    const remaining = maxWidth - widths[index]
    const offset = alignment === 'center' ? remaining / 2 : alignment === 'right' ? remaining : 0
    return face.getPath(line, offset, index * 100 * lineSpacing, 100)
  })
  const boxes = paths.map(path => path.getBoundingBox())
  const x = Math.min(...boxes.map(box => box.x1))
  const y = Math.min(...boxes.map(box => box.y1))
  const w = Math.max(...boxes.map(box => box.x2)) - x
  const h = Math.max(...boxes.map(box => box.y2)) - y
  if (!(w > 0 && h > 0)) throw new Error('Digite texto com caracteres visíveis.')
  const safeColor = /^#[\da-f]{6}$/i.test(color) ? color : '#17171a'
  return {
    name: text.split('\n')[0], artwork: svgWithBounds(paths.map(path => `<path fill="${safeColor}" d="${path.toPathData(4)}"/>`).join(''), { x, y, w, h }),
    ratio: h / w, text: { value, font, color: safeColor, alignment, lineSpacing },
  }
}

export function layerBounds(layer: Layer): Rect {
  const height = layer.width * layer.ratio
  const bounds = rotatedAabbCm(layer.width, height, layer.angle)
  return { x: layer.x - bounds.wCm / 2, y: layer.y - bounds.hCm / 2, w: bounds.wCm, h: bounds.hCm }
}

export function layerPpi(layer: Layer) {
  return layer.pixels === undefined ? undefined : layer.pixels * 2.54 / layer.width
}

export function outsidePrintArea(layer: Layer, size: Pick<Rect, 'w' | 'h'>, garment: Garment) {
  const { x, y, w, h } = layerBounds(layer)
  const outside = x < -0.01 || y < -0.01 || x + w > size.w + 0.01 || y + h > size.h + 0.01
  const poloPlacket = garment === 'polo' && layer.view === 'front'
    && x < size.w * POLO_PLACKET.right && x + w > size.w * POLO_PLACKET.left && y < size.h * POLO_PLACKET.depth
  return outside || poloPlacket
}

export function guidedPosition(layer: Layer, size: Pick<Rect, 'w' | 'h'>, garment: Garment,
  x: number, y: number): Pick<Layer, 'x' | 'y'> {
  const bounds = layerBounds(layer)
  const halfWidth = bounds.w / 2
  const halfHeight = bounds.h / 2
  const clamp = (value: number, half: number, extent: number) =>
    half * 2 <= extent ? Math.min(extent - half, Math.max(half, value)) : extent / 2
  const next = { x: clamp(x, halfWidth, size.w), y: clamp(y, halfHeight, size.h) }
  if (garment === 'polo' && layer.view === 'front'
    && next.x - halfWidth < size.w * POLO_PLACKET.right && next.x + halfWidth > size.w * POLO_PLACKET.left) {
    const belowPlacket = size.h * POLO_PLACKET.depth + halfHeight + .02
    if (belowPlacket <= size.h - halfHeight) next.y = Math.max(belowPlacket, next.y)
  }
  return next
}

export function recoverLostLayer(layer: Layer, size: Pick<Rect, 'w' | 'h'>, garment: Garment) {
  const box = layerBounds(layer)
  if (box.x < size.w && box.x + box.w > 0 && box.y < size.h && box.y + box.h > 0) return layer
  return { ...layer, ...guidedPosition(layer, size, garment, size.w / 2, size.h / 3) }
}

function namespacedMarkup(layer: Layer) {
  const svg = parseSvg(layer.artwork)
  const ids = new Map<string, string>()
  for (const item of svg.querySelectorAll('[id]')) {
    const id = item.id
    const replacement = `fbs-${layer.id}-${ids.size}`
    ids.set(id, replacement)
    item.id = replacement
  }
  for (const item of svg.querySelectorAll('*')) {
    for (const attr of [...item.attributes]) {
      if (attr.localName === 'href' && attr.value.startsWith('#') && ids.has(attr.value.slice(1))) {
        attr.value = '#' + ids.get(attr.value.slice(1))
      } else if (attr.value.includes('url(')) {
        attr.value = attr.value.replace(/url\(\s*['"]?#([^'")\s]+)['"]?\s*\)/g, (reference, id: string) =>
          ids.has(id) ? `url(#${ids.get(id)})` : reference)
      }
    }
  }
  const height = layer.width * layer.ratio
  svg.setAttribute('x', String(-layer.width / 2))
  svg.setAttribute('y', String(-height / 2))
  svg.setAttribute('width', String(layer.width))
  svg.setAttribute('height', String(height))
  return new XMLSerializer().serializeToString(svg)
}

function greatestCommonDivisor(a: number, b: number): number {
  return b === 0 ? a : greatestCommonDivisor(b, a % b)
}

export function composeTransfer(layers: Layer[], view: View, garment: Garment, ppi: number) {
  const boxes = layers.map(layerBounds)
  const flatSingle = layers.length === 1 && layers[0].angle % 360 === 0 ? boxes[0] : undefined
  // When combining applications, round the outside to avoid clipping the ink.
  const x = flatSingle?.x ?? Math.floor((Math.min(...boxes.map(box => box.x)) + 1e-9) * 100) / 100
  const y = flatSingle?.y ?? Math.floor((Math.min(...boxes.map(box => box.y)) + 1e-9) * 100) / 100
  const w = flatSingle ? Math.max(.01, Math.round(flatSingle.w * 100) / 100)
    : Math.round((Math.ceil((Math.max(...boxes.map(box => box.x + box.w)) - 1e-9) * 100) / 100 - x) * 100) / 100
  const h = flatSingle ? Math.max(.01, Math.round(flatSingle.h * 100) / 100)
    : Math.round((Math.ceil((Math.max(...boxes.map(box => box.y + box.h)) - 1e-9) * 100) / 100 - y) * 100) / 100
  const pxPerCm = ppi / 2.54
  const widthPx = Math.ceil(w * pxPerCm)
  const heightPx = Math.ceil(h * pxPerCm)
  if (widthPx * heightPx > 60_000_000 || widthPx > 15000 || heightPx > 15000) throw new Error('A arte excede o tamanho de exportação. Confira as medidas ou selecione 300 PPI.')
  const content = layers.map(layer => `<g transform="translate(${layer.x} ${layer.y}) rotate(${layer.angle})">${namespacedMarkup(layer)}</g>`).join('')
  const svg = `<svg xmlns="${SVG_NS}" width="${widthPx}" height="${heightPx}" viewBox="${x} ${y} ${flatSingle?.w ?? w} ${flatSingle?.h ?? h}" preserveAspectRatio="none">${content}</svg>`
  const name = `${GARMENTS[garment].label} - ${VIEWS[view]} - ${w}x${h}cm`
  const resolutions = layers.map(layerPpi).filter((dpi): dpi is number => dpi !== undefined)
  const unitsW = Math.round(w * 100), unitsH = Math.round(h * 100)
  const divisor = greatestCommonDivisor(unitsW, unitsH)
  const referenceScale = Math.ceil(pxPerCm * divisor / 100)
  const queueSvg = svg.replace(`width="${widthPx}" height="${heightPx}"`,
    `width="${unitsW / divisor * referenceScale}" height="${unitsH / divisor * referenceScale}"`)
  return { svg, w, h, x, y, widthPx, heightPx, name, view, effectivePpi: resolutions.length ? Math.min(...resolutions) : undefined,
    file: new File([queueSvg], `${name}.svg`, { type: 'image/svg+xml' }) }
}

export type Transfer = ReturnType<typeof composeTransfer>


// Native vector primitives: keep their physical width and ratio independent of zoom.
export function shapeArtwork(shape: NonNullable<Layer['shape']>, color: string) {
  const fill = /^#[0-9a-f]{6}$/i.test(color) ? color : '#202025'
  const h = shape === 'rectangle' ? 60 : 100
  const content = shape === 'circle' ? `<circle cx="50" cy="50" r="50" fill="${fill}"/>` :
    `<rect x="0" y="0" width="100" height="${h}" fill="${fill}"/>`
  return { name: {circle:'Círculo',square:'Quadrado',rectangle:'Retângulo'}[shape], shape, shapeColor: fill,
    artwork: svgWithBounds(content, {x:0,y:0,w:100,h}), ratio:h/100 }
}

// Render only the visible SVG viewport. For raster imports the source-pixel
// count determines the output; vector conversion is an explicit separate choice.
export async function rasterForRetouch(layer: Layer) {
  const { loadImageFromBlob, canvasToBlob } = await import('@/lib/imageTools/imageUtils')
  const root = parseSvg(layer.artwork)
  const w = Math.max(1, Math.round(layer.pixels ?? layer.width * 600 / 2.54))
  const h = Math.max(1, Math.round(w * layer.ratio))
  if (w*h > 48_000_000 || Math.max(w,h)>12000) throw new Error('Arte acima de 48 MP ou 12.000 px por lado. O original foi preservado.')
  root.setAttribute('width',String(w)); root.setAttribute('height',String(h))
  const source = await loadImageFromBlob(new Blob([new XMLSerializer().serializeToString(root)],{type:'image/svg+xml'}))
  const canvas = document.createElement('canvas');canvas.width=w;canvas.height=h
  const ctx = canvas.getContext('2d')
  if(!ctx) throw new Error('Não foi possível abrir o editor de pixels.')
  ctx.drawImage(source,0,0,w,h)
  return { blob: await canvasToBlob(canvas), width: w }
}


// Replace one explicit vector color at a time. Never rasterize or replace
// unrelated fills/strokes, gradient references, transparent paint or geometry.
const VECTOR_PAINT = ['fill','stroke','stop-color','color'] as const
function colorKey(value: string) {
  const raw = value.trim().toLowerCase()
  if (/^#[0-9a-f]{3}$/.test(raw)) return '#' + [...raw.slice(1)].map(c=>c+c).join('')
  if (/^#[0-9a-f]{6}$/.test(raw)) return raw
  if (/^(none|transparent|inherit|currentcolor)$/.test(raw) || !raw || raw.startsWith('url(')) return undefined
  // Browser normalizes CSS named colors and rgb() without changing alpha.
  if (typeof document === 'undefined') return undefined
  const ctx = document.createElement('canvas').getContext('2d')
  if (!ctx) return undefined
  ctx.fillStyle = '#010203'; ctx.fillStyle = raw
  const first = ctx.fillStyle
  ctx.fillStyle = '#040506'; ctx.fillStyle = raw
  return first === ctx.fillStyle && /^#[0-9a-f]{6}$/i.test(first) ? first.toLowerCase() : undefined
}
export function vectorColors(svg: string) {
  const root = parseSvg(svg)
  const colors = new Set<string>()
  for (const node of [root,...root.querySelectorAll('*')]) {
    for (const attr of VECTOR_PAINT) {
      const key = colorKey(node.getAttribute(attr) ?? '')
      if (key) colors.add(key)
    }
    for (const declaration of (node.getAttribute('style') ?? '').split(';')) {
      const i=declaration.indexOf(':')
      if(i<0 || !VECTOR_PAINT.some(p=>p===declaration.slice(0,i).trim().toLowerCase())) continue
      const key=colorKey(declaration.slice(i+1)); if(key) colors.add(key)
    }
  }
  if (!root.hasAttribute('fill') && !/\bfill\s*:/.test(root.getAttribute('style')??'')) colors.add('#000000')
  return [...colors]
}
export function recolorVector(svg: string, from: string, to: string) {
  if (!/^#[0-9a-f]{6}$/i.test(to)) throw new Error('Escolha uma cor válida.')
  const root = parseSvg(svg)
  if (root.querySelector('image,feImage')) throw new Error('A arte contém pixels. Use o retoque para editar a imagem.')
  if (from === '#000000' && !root.hasAttribute('fill') && !/\bfill\s*:/.test(root.getAttribute('style')??'')) root.setAttribute('fill', to)
  for (const node of [root,...root.querySelectorAll('*')]) {
    for (const attr of VECTOR_PAINT) if (colorKey(node.getAttribute(attr)??'')===from) node.setAttribute(attr,to)
    const style=node.getAttribute('style')
    if(style) node.setAttribute('style',style.split(';').map(declaration=>{
      const i=declaration.indexOf(':')
      return i>=0 && VECTOR_PAINT.some(p=>p===declaration.slice(0,i).trim().toLowerCase()) && colorKey(declaration.slice(i+1))===from
        ? declaration.slice(0,i+1)+to : declaration
    }).join(';'))
  }
  return new XMLSerializer().serializeToString(root)
}

export async function downloadSelectedArtwork(layer: Layer, mode: 'original'|'native'|'svg'|'print', garment: Garment, ppi: number) {
  const { downloadBlob } = await import('@/lib/imageTools/imageUtils')
  const name=layer.name.replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]/g,'-') || 'arte'
  if (mode==='original') {
    if(!layer.sourceFile) throw new Error('O arquivo exato não foi guardado nesta importação antiga. Use a arte atual.')
    downloadBlob(layer.sourceFile,layer.sourceFile.name)
  } else if(mode==='native') {
    const result=await rasterForRetouch(layer)
    downloadBlob(result.blob,name+' - pixels atuais.png')
  } else if(mode==='svg') {
    const root=parseSvg(layer.artwork)
    root.setAttribute('width',`${layer.width*10}mm`)
    root.setAttribute('height',`${layer.width*layer.ratio*10}mm`)
    downloadBlob(new Blob([new XMLSerializer().serializeToString(root)],{type:'image/svg+xml'}),name+' - escala real.svg')
  } else {
    const { downloadPrint }=await import('./downloads')
    const transfer=composeTransfer([{...layer,x:0,y:0,angle:0}],layer.view,garment,ppi)
    await downloadPrint({...transfer,name},ppi,false)
  }
}
