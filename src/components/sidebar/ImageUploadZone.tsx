import { useRef, useState } from 'react'
import { ImagePlus } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useGangSheetStore } from '@/store/useGangSheetStore'
import { toast } from '@/hooks/use-toast'

export default function ImageUploadZone({ compact = false, onAdded }: { compact?: boolean; onAdded?: () => void }) {
  const addImages = useGangSheetStore(s => s.addImages)
  const [dragging, setDragging] = useState(false)
  const [loading, setLoading] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  async function importFiles(files: File[]) {
    if (!files.length || loading || useGangSheetStore.getState().packingProgress) return
    setLoading(true)
    try {
      const { added, skipped } = await addImages(files)
      if (added) onAdded?.()
      if (skipped) toast({
        variant: 'destructive',
        title: `${skipped} arquivo(s) não entraram na fila`,
        description: 'Confira o formato e se há pixels visíveis. Use PNG, JPG, WebP ou SVG.',
      })
    } catch {
      toast({ variant: 'destructive', title: 'Não foi possível importar as artes.' })
    } finally {
      setLoading(false)
    }
  }

  return <>
    <button type="button" disabled={loading}
      className={cn('fbs-upload-zone flex w-full items-center justify-center gap-2 rounded-xl border border-dashed text-center hover:border-primary',
        compact ? 'p-3 text-sm' : 'max-w-md flex-col gap-4 border-2 px-5 py-12 shadow-sm',
        dragging ? 'border-primary ring-2 ring-primary/40' : 'border-muted-foreground/40')}
      onClick={() => input.current?.click()}
      onDragOver={e => { e.preventDefault(); setDragging(true) }}
      onDragLeave={() => setDragging(false)}
      onDrop={e => { e.preventDefault(); setDragging(false); void importFiles(Array.from(e.dataTransfer.files)) }}>
      <span className={compact ? '' : 'rounded-2xl bg-primary/20 p-4'}><ImagePlus size={compact ? 17 : 30} /></span>
      <span className="font-semibold">{loading ? 'Lendo imagens…' : compact ? 'Adicionar artes' : 'Arraste as artes ou clique para escolher'}</span>
      {!compact && <span className="text-xs text-muted-foreground">PNG, JPG, WebP ou SVG</span>}
    </button>
    <input ref={input} type="file" hidden aria-label={compact ? 'Adicionar arquivos à fila' : 'Importar artes da folha'}
      accept="image/png,image/jpeg,image/webp,image/svg+xml" multiple
      onChange={e => { void importFiles(Array.from(e.target.files ?? [])); e.target.value = '' }} />
  </>
}
