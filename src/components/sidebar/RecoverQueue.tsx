import { useState } from 'react'
import { useGangSheetStore as store } from '@/store/useGangSheetStore'
import { useDraft } from '@/store/sheetDraft'

export default function RecoverQueue() {
  const [message, setMessage] = useState('')
  const [input, setInput] = useState('')
  const busy = useDraft(s => s.busy)
  const count = store(s => s.images.length)
  if (location.hash !== '#recuperar' || count) return null
  async function recover() {
    useDraft.setState({ busy: true })
    try {
      const rows: { name: string; url: string; width: number; quantity: number }[] = JSON.parse(input)
      if (!Array.isArray(rows) || !rows.length || rows.length > 300) throw Error()
      const files = []
      for (const row of rows) {
        if (!row.url.startsWith('blob:' + location.origin + '/') || !Number.isFinite(row.width) || row.width <= 0 ||
          !Number.isSafeInteger(row.quantity) || row.quantity < 1) throw Error()
        const blob = await (await fetch(row.url)).blob()
        if (!blob.type.startsWith('image/')) throw Error()
        files.push({ file: new File([blob], row.name, { type: blob.type }), widthCm: row.width,
          quantity: row.quantity, transferKey: crypto.randomUUID(), trimToContent: true })
      }
      if (store.getState().images.length) throw Error()
      setMessage('Lendo as artes originais…')
      const result = await store.getState().addImages([], files)
      if (result.skipped) throw Error()
    } catch { setMessage('Não foi possível recuperar a fila. Mantenha a aba original aberta.') }
    finally { useDraft.setState({ busy: false }) }
  }
  return <div className="p-2 text-xs">
    <textarea aria-label="Fila da aba anterior" className="w-full bg-background" value={input} onChange={e => setInput(e.target.value)} />
    <button disabled={busy} onClick={recover}>Recuperar arquivos da outra aba</button>
    <p>{message}</p>
  </div>
}
