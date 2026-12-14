import JSZip from 'jszip'
import { useState, useRef } from 'react'
import { snapshot, restore, useDraft } from '@/store/sheetDraft'
import { useGangSheetStore as store } from '@/store/useGangSheetStore'

type Draft = ReturnType<typeof snapshot>
type Picker = (options: { suggestedName: string }) => Promise<FileSystemFileHandle>

async function archive(data: Draft) {
  const zip = new JSZip()
  const files = data.images.map(({ file, occupancyMask }, index) => {
    zip.file('images/' + index, file)
    if (occupancyMask) zip.file('masks/' + index, occupancyMask.data)
    return { name: file.name, type: file.type, size: file.size }
  })
  zip.file('sheet.json', JSON.stringify({ version: 1, files, data }, (key, value) =>
    ['previewUrl', 'file'].includes(key) || value instanceof Uint8Array ? undefined : value))
  return zip.generateAsync({ type: 'blob', compression: 'STORE' })
}

async function read(file: File) {
  const zip = await JSZip.loadAsync(file, { checkCRC32: true })
  const json = await zip.file('sheet.json')?.async('string')
  if (!json) throw Error()
  const { data, files, version } = JSON.parse(json)
  if (version !== 1 || !data.images?.length || !Array.isArray(data.pages) || data.images.length !== files.length) throw Error()
  const draft = snapshot(store.getState())
  for (const key of Object.keys(draft) as (keyof Draft)[]) {
    if (!Object.hasOwn(data, key)) throw Error()
    Object.assign(draft, { [key]: data[key] })
  }
  if (![draft.canvasWidthCm, draft.maxHeightCm, draft.zoom].every(v => Number.isFinite(v) && v > 0)) throw Error()
  for (const [i, image] of draft.images.entries()) {
    const meta = files[i]
    const blob = await zip.file('images/' + i)?.async('blob')
    if (!blob || blob.size !== meta.size || !/^image\/(png|jpeg|webp|svg\+xml)$/.test(meta.type)) throw Error()
    image.file = new File([blob], meta.name, { type: meta.type })
    if (image.occupancyMask) {
      const bytes = await zip.file('masks/' + i)?.async('uint8array')
      if (!bytes || bytes.length !== image.occupancyMask.rows * image.occupancyMask.cols) throw Error()
      image.occupancyMask.data = bytes
    }
  }
  return restore(draft)
}

export default function SheetBackup() {
  const empty = store(s => !s.images.length)
  const [message, setMessage] = useState('')
  const [working, setWorking] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  async function save() {
    setWorking(true)
    const name = 'FBS-montagem-' + new Date().toISOString().slice(0, 19).replace(/:/g, '-') + '.zip'
    try {
      const data = snapshot(store.getState())
      const picker = (window as Window & { showSaveFilePicker?: Picker }).showSaveFilePicker
      const handle = picker && await picker.call(window, { suggestedName: name })
      setMessage('Preparando projeto…')
      const blob = await archive(data)
      if (handle) {
        const stream = await handle.createWritable()
        try { await stream.write(blob); await stream.close() }
        catch (error) { await stream.abort().catch(() => {}); throw error }
        setMessage('Cópia salva. Confira a sincronização na pasta escolhida.')
      } else {
        const link = document.createElement('a')
        link.download = name
        link.href = URL.createObjectURL(blob)
        link.click()
        setTimeout(() => URL.revokeObjectURL(link.href), 60000)
        setMessage('Download solicitado. Guarde o ZIP no Drive.')
      }
    } catch (e) { setMessage(e instanceof DOMException && e.name === 'AbortError' ? '' : 'Falha ao salvar a cópia.') }
    finally { setWorking(false) }
  }
  async function open(file: File) {
    setWorking(true)
    useDraft.setState({ busy: true })
    try {
      const data = await read(file)
      if (store.getState().images.length) throw Error()
      store.setState(data)
      setMessage('Projeto aberto.')
    } catch { setMessage('Não foi possível abrir o projeto FBS. Verifique o ZIP.') }
    finally { setWorking(false); useDraft.setState({ busy: false }) }
  }
  return <div className="text-xs space-y-1">
    <input ref={input} hidden type="file" accept=".zip" onChange={e => {
      const file = e.target.files?.[0]
      e.target.value = ''
      if (file) void open(file)
    }} />
    <button type="button" className="text-primary font-semibold" disabled={working}
      onClick={() => empty ? input.current?.click() : void save()}>
      {empty ? 'Abrir projeto FBS (.zip)' : 'Salvar cópia do projeto (.zip)'}
    </button>
    <p className="text-muted-foreground">{message || (empty ? 'Restaure artes e posições de uma cópia.' : 'Para guardar online, escolha uma pasta sincronizada do Drive ou OneDrive.')}</p>
  </div>
}
