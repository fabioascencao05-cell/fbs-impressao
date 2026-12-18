import { useGangSheetStore as store } from './useGangSheetStore'
import { create } from 'zustand'

type State = ReturnType<typeof store.getState>
export function snapshot(s: State) {
  const { images, pages, maxHeightCm, canvasWidthCm, itemGapCm, unplacedImages, packingStrategy,
    zoom, sheetBackgroundColor, costPerMeter, allowsExtension, fullWidth, billing, trimExportHeight } = s
  return { images, pages, maxHeightCm, canvasWidthCm, itemGapCm, unplacedImages, packingStrategy,
    zoom, sheetBackgroundColor, costPerMeter, allowsExtension, fullWidth, billing, trimExportHeight }
}
type Draft = ReturnType<typeof snapshot>
export const useDraft = create(() => ({ message: 'Buscando montagem…', ready: false, busy: false }))

function openDb() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('fbs-dtf-sheet', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('draft')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export function restore(data: Draft) {
  const images = data.images.map(i => ({ ...i, previewUrl: URL.createObjectURL(i.file) }))
  const byId = new Map(images.map(i => [i.id, i]))
  const pages = data.pages.map(page => ({ ...page, items: page.items.map(item => {
    const src = byId.get(item.sourceImageId)
    if (!src) throw Error('Arquivo ausente')
    return { ...item, previewUrl: src.previewUrl, occupancyMask: src.occupancyMask }
  }) }))
  return { ...data, images, pages }
}

async function start() {
  let dirty = false
  window.addEventListener('beforeunload', e => {
    if (dirty || useDraft.getState().busy || store.getState().packingProgress) {
      e.preventDefault()
      e.returnValue = true
    }
  })
  try {
    const db = await openDb()
    const saved = await new Promise<{ version: string; data: Draft } | undefined>((resolve, reject) => {
      const req = db.transaction('draft').objectStore('draft').get('active')
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    let version = saved?.version
    if (saved && !store.getState().images.length) store.setState(restore(saved.data))
    useDraft.setState({ ready: true, message: saved?.data.images.length ? 'Montagem recuperada neste navegador' : 'Salvamento automático neste navegador' })
    let pending: Draft | undefined
    let writing = false
    const save = () => {
      if (!pending || writing) return
      writing = true
      const data = pending
      pending = undefined
      const next = crypto.randomUUID()
      const tx = db.transaction('draft', 'readwrite')
      const bucket = tx.objectStore('draft')
      const check = bucket.get('version')
      let conflict = false
      check.onsuccess = () => {
        if (check.result !== version) {
          conflict = true
          tx.abort()
          return
        }
        bucket.put({ version: next, data }, 'active')
        bucket.put(next, 'version')
      }
      tx.oncomplete = () => {
        writing = false
        version = next
        if (pending) return save()
        dirty = false
        useDraft.setState({ message: data.images.length ? 'Salvo neste navegador · F5 seguro' : 'Salvamento automático neste navegador' })
      }
      tx.onabort = () => {
        writing = false
        useDraft.setState({ message: conflict ? 'Outra aba alterou a folha. Não atualize esta aba.' : 'Falha ao salvar. Não atualize a página.' })
      }
    }
    store.subscribe((s, old) => {
      const data = snapshot(s)
      if ((Object.keys(data) as (keyof Draft)[]).every(k => data[k] === old[k])) return
      if (!data.images.length && !old.images.length && !version) return
      dirty = true
      pending = data
      useDraft.setState({ message: 'Salvando…' })
      try { save() } catch { useDraft.setState({ message: 'Falha ao salvar. Não atualize a página.' }) }
    })
  } catch {
    dirty = true
    useDraft.setState({ ready: true, message: 'Armazenamento indisponível. Não atualize.' })
  }
}
const ready = typeof window === 'undefined' ? Promise.resolve() : start()

// A direct visit to /mockup, /editor or /studio may be the first route of
// the session. Restore the local queue before merging and saving any transfer.
export async function importToSheet(...args: Parameters<State['addImages']>) {
  await ready
  return store.getState().addImages(...args)
}
