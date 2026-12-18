import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Download, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { Draft, Layer } from './draft'
import { GarmentPreview } from './GarmentPreview'
import { VIEW_KEYS, VIEWS, type View } from './garments'

type Props = {
  draft: Draft
  current: View
  selected?: Layer
  warnings: Layer[]
  onClose: () => void
}

export default function MockupDownload({ draft, current, selected, warnings, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [onlySelected, setOnlySelected] = useState(false)
  const [views, setViews] = useState<View[]>(() => {
    const printed = VIEW_KEYS.filter(face => draft.layers.some(layer => layer.view === face))
    return printed.length ? printed : [current]
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  const picture = useMemo(() => onlySelected && selected ? { ...draft, layers: [selected] } : draft, [draft, selected, onlySelected])
  const ordered = onlySelected && selected ? [selected.view] : VIEW_KEYS.filter(face => views.includes(face))
  const visible = picture.layers.filter(l => ordered.includes(l.view))
  async function save() {
    if (busy || !ordered.length) return
    setBusy(true)
    setError('')
    try {
      const { downloadMockupPhotos } = await import('./downloads')
      await downloadMockupPhotos(picture, ordered)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível preparar o mockup.')
      setBusy(false)
    }
  }

  return <dialog ref={dialog} aria-label="Baixar mockup" className="photo-picker"
    onCancel={e => { e.preventDefault(); if (!busy) onClose() }}>
    <fieldset disabled={busy}>
      <header className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Baixar mockup</h2>
        <Button size="icon" variant="ghost" aria-label="Fechar" onClick={onClose}><X /></Button>
      </header>
      <p className="mb-4 text-sm text-muted-foreground">Selecione as fotos para juntar em um PNG sem medidas ou textos.</p>
      {selected && draft.layers.length > 1 && <label className="mb-4 flex items-center gap-2 text-sm">
        <input type="checkbox" checked={onlySelected} onChange={e => {
          setOnlySelected(e.target.checked)
        }} />
        <span className="truncate">Só a arte selecionada · {selected.name}</span>
      </label>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {VIEW_KEYS.map(face => <button key={face} className="photo-choice" type="button" aria-pressed={ordered.includes(face)} disabled={onlySelected}
          aria-label={VIEWS[face]} onClick={() => setViews(v => v.includes(face) ? v.filter(f => f !== face) : [...v, face])}>
          <GarmentPreview draft={picture} view={face} modeled={!!draft.modeled} />
          <span>{VIEWS[face]}{ordered.includes(face) && <Check size={15} />}</span>
        </button>)}
      </div>
      {visible.some(l => warnings.includes(l)) && <p role="status" className="mt-3 text-xs text-amber-600 dark:text-amber-300">Arte fora da área ou sobre a gola. Confira a foto antes de baixar.</p>}
      {error && <p className="mt-3 text-sm text-destructive" role="alert">{error}</p>}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <span className="text-xs text-muted-foreground">{ordered.length ? ordered.map(v => VIEWS[v]).join(' · ') : 'Marque pelo menos uma foto.'}</span>
        <Button disabled={!ordered.length} onClick={save}><Download /> {busy ? 'Preparando…' : 'Baixar PNG'}</Button>
      </div>
    </fieldset>
  </dialog>
}
