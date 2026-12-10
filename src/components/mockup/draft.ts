import { DEFAULT_COLORS, GARMENTS, type Colors, type Garment, type Measurements, type PoloColors, type View } from './garments'

export const FONT_LABELS = { inter: 'Inter', archivo: 'Archivo Black', playfair: 'Playfair Display' } as const
export type Font = keyof typeof FONT_LABELS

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
  pixels?: number
  rasterInSvg?: boolean
  text?: { value: string; font: Font; color: string }
}

export interface Draft {
  id: string
  title: string
  garment: Garment
  poloFit?: 'regular' | 'fitted'
  sizes: Record<Garment, Measurements>
  colors: Record<Garment, Colors> & { polo: PoloColors }
  quantity: number
  layers: Layer[]
}

export function newDraft(): Draft {
  return {
    id: crypto.randomUUID(), title: '', garment: 'basic', quantity: 1, layers: [],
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

export async function readDraft() {
  const db = await openDrafts()
  try {
    return await new Promise<Draft | undefined>((resolve, reject) => {
      const request = db.transaction('drafts').objectStore('drafts').get('active')
      request.onsuccess = () => resolve(request.result as Draft | undefined)
      request.onerror = () => reject(request.error)
    })
  } finally {
    db.close()
  }
}

export async function saveDraft(draft: Draft) {
  const db = await openDrafts()
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('drafts', 'readwrite')
      tx.objectStore('drafts').put(draft, 'active')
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
let incoming: { file: File; sourceRatio?: number } | undefined
export function passArtToMockup(file: File, sourceRatio?: number) { incoming = { file, sourceRatio } }
export function takeStudioArt() {
  const file = incoming
  incoming = undefined
  return file
}
