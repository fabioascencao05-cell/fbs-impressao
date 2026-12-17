import { DEFAULT_COLORS, GARMENTS, type Colors, type Garment, type Measurements, type PoloColors, type View } from './garments'
import type { PaperGuide } from './physicalScene'
import type { ReferencePhoto } from './referencePhoto'

export const FONT_LABELS = { inter: 'Inter Bold', regular: 'Inter Regular', heavy: 'Inter Black', slanted: 'Inter Bold Italic', archivo: 'Archivo Black', playfair: 'Playfair Display', serifItalic: 'Playfair Italic' } as const
export type Font = keyof typeof FONT_LABELS | `local:${string}`

export type TextAlignment = 'left' | 'center' | 'right'

export interface Layer {
  id: string
  view: View
  name: string
  x: number
  y: number
  width: number
  angle: number
  ratio: number
  artwork: string
  sourceFile?: File
  shape?: 'circle' | 'square' | 'rectangle'
  shapeColor?: string
  pixels?: number
  rasterInSvg?: boolean
  originalArtwork?: string
  originalPixels?: number
  trimAlpha?: number
  trimWarning?: string
  text?: { value: string; font: Font; color: string; alignment?: TextAlignment; lineSpacing?: number }
}

export interface Draft {
  id: string
  title: string
  observation?: string
  proofViews?: View[]
  hideDetails?: boolean
  showBackDetail?: boolean
  detailLayers?: Partial<Record<'front' | 'back', string>>
  revision?: number
  updatedAt?: number
  garment: Garment
  modeled?: boolean
  femaleModel?: boolean
  enlargeAll?: boolean
  presentationBackground?: string
  paperGuide?: PaperGuide
  poloFit?: 'regular' | 'fitted'
  referencePhotos?: Partial<Record<View, ReferencePhoto>>
  sizes: Record<Garment, Measurements>
  colors: Record<Garment, Colors> & { polo: PoloColors }
  quantity: number
  layers: Layer[]
}

export function newDraft(): Draft {
  return {
    id: crypto.randomUUID(), title: '', revision: 1, updatedAt: Date.now(), garment: 'basic', quantity: 1, layers: [],
    sizes: {
      basic: { ...GARMENTS.basic }, polo: { ...GARMENTS.polo }, baby: { ...GARMENTS.baby },
    },
    colors: { basic: { ...DEFAULT_COLORS }, polo: { ...DEFAULT_COLORS }, baby: { ...DEFAULT_COLORS } },
  }
}

function openDrafts() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('fbs-impressao-mockup', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('drafts')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export async function readDraft(key = "active") {
  await pendingSave.catch(() => undefined)
  return readLocalProject<Draft>(key)
}

export async function readLocalProject<T>(key: string) {
  const db = await openDrafts()
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const request = db.transaction('drafts').objectStore('drafts').get(key)
      request.onsuccess = () => resolve(request.result as T | undefined)
      request.onerror = () => reject(request.error)
    })
  } finally {
    db.close()
  }
}

let pendingSave: Promise<void> = Promise.resolve()
export function saveDraft(draft: Draft, key = "active") {
  pendingSave = pendingSave.catch(() => undefined).then(() => saveLocalProject(key, draft))
  return pendingSave
}

export async function saveLocalProject<T>(key: string, draft: T) {
  const db = await openDrafts()
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('drafts', 'readwrite')
      tx.objectStore('drafts').put(draft, key)
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(tx.error)
      tx.onerror = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}

// Studio and Mockup are lazy routes. A one-shot browser-local transfer avoids
// uploading customer art or serializing it into the router history.
let incoming: { file: File; sourceRatio?: number; widthCm?: number; view: View } | undefined
export function passArtToMockup(file: File, sourceRatio?: number, widthCm?: number, view: View = 'front') { incoming = { file, sourceRatio, widthCm, view } }
export function takeStudioArt() {
  const file = incoming
  incoming = undefined
  return file
}


// One-shot handoff to the independent graphics desk, not part of a mockup.
export type GraphicOrigin = { orderKey:string; layerId:string; artwork:string; width:number }
let graphicInput: { layer:Layer; origin:GraphicOrigin } | undefined
export function passLayerToGraphic(layer:Layer,orderKey:string) {
  graphicInput={layer,origin:{orderKey,layerId:layer.id,artwork:layer.artwork,width:layer.width}}
}
export function takeGraphicInput(){const next=graphicInput;graphicInput=undefined;return next}
let graphicReturn: {layers:Layer[];view:View}|undefined
export function passGraphicLayers(layers:Layer[],view:View){graphicReturn={layers,view}}
export function takeGraphicLayers(){const next=graphicReturn;graphicReturn=undefined;return next}
