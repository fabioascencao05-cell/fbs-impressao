import SheetBackup from './SheetBackup'
import { useDraft } from '@/store/sheetDraft'
import { LayoutGrid, Download, X, Trash2, SlidersHorizontal, ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import SheetNumber from './SheetNumber'
import { Separator } from '@/components/ui/separator'
import ImageUploadZone from './ImageUploadZone'
import FilmProfiles from './FilmProfiles'
import ImageQueueItem from './ImageQueueItem'
import { useGangSheetStore } from '@/store/useGangSheetStore'
import { downloadGangSheets } from '@/lib/exportCanvas'
import { toast } from '@/hooks/use-toast'
import { useMemo, useState } from 'react'
import { validateLayout } from '@/lib/layoutValidation'
import { exportDpi, planUsefulExport } from '@/lib/exportPlan'
import { MAX_AUTO_EXTENSION_CM, packingHeightLimitCm, pageWorkspaceHeightCm } from '@/lib/sheetDimensions'

interface SidebarProps {
  onClose?: () => void
}

export default function Sidebar({ onClose }: SidebarProps) {
  const images = useGangSheetStore((s) => s.images)
  const maxHeightCm = useGangSheetStore((s) => s.maxHeightCm)
  const setMaxHeightCm = useGangSheetStore((s) => s.setMaxHeightCm)
  const canvasWidthCm = useGangSheetStore((s) => s.canvasWidthCm)
  const setCanvasWidthCm = useGangSheetStore((s) => s.setCanvasWidthCm)
  const itemGapCm = useGangSheetStore((s) => s.itemGapCm)
  const setItemGapCm = useGangSheetStore((s) => s.setItemGapCm)
  const billing = useGangSheetStore(state => state.billing)
  const allowsExtension = useGangSheetStore(state => state.allowsExtension)
  const fullWidth = useGangSheetStore(state => state.fullWidth)
  const costPerMeter = useGangSheetStore((s) => s.costPerMeter)
  const setCostPerMeter = useGangSheetStore((s) => s.setCostPerMeter)
  const packingProgress = useGangSheetStore((s) => s.packingProgress)
  const packingError = useGangSheetStore((s) => s.packingError)
  const cancelPacking = useGangSheetStore((s) => s.cancelPacking)
  const generateLayout = useGangSheetStore((s) => s.generateLayout)
  const pages = useGangSheetStore((s) => s.pages)
  const unplacedImages = useGangSheetStore((s) => s.unplacedImages)
  const reset = useGangSheetStore((s) => s.reset)
  const draftMessage = useDraft(s => s.message)
  const [exportResult, setExportResult] = useState<{ pages: typeof pages; text: string }>()
  const [isExporting, setIsExporting] = useState(false)
  const [exportProgress, setExportProgress] = useState(0)
  const layoutIssues = useMemo(() => validateLayout(pages, canvasWidthCm, packingHeightLimitCm(maxHeightCm, allowsExtension), itemGapCm),
    [pages, canvasWidthCm, maxHeightCm, itemGapCm, allowsExtension])

  const hasLayout = pages.some((p) => p.items.length > 0)
  const resolutions = useMemo(() => pages.filter(page => page.items.length > 0).map(page => {
    const native = exportDpi(page)
    try {
      return { native, dpi: planUsefulExport(page, canvasWidthCm, maxHeightCm, fullWidth).dpi }
    } catch {
      // Download reports geometry errors without interrupting the editor.
      return { native, dpi: native }
    }
  }), [pages, canvasWidthCm, maxHeightCm, fullWidth])
  const adjusted = resolutions.some(({ native, dpi }) => dpi < native)
  const dpiValues = resolutions.map(({ dpi }) => dpi)
  const dpiLabel = dpiValues.length ? `${Math.min(...dpiValues)}${Math.max(...dpiValues) === Math.min(...dpiValues) ? '' : `–${Math.max(...dpiValues)}`} DPI` : '300+ DPI'
  const totalUnits = images.reduce((n, img) => n + img.quantity, 0)
  const pendingCopies = Math.max(0, totalUnits - pages.reduce((n, page) => n + page.items.length, 0))
  const blockingIssue = layoutIssues.find(issue => issue.type !== 'insufficient-gap')
  const readyToPrint = hasLayout && !pendingCopies && !blockingIssue
  const price = costPerMeter.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
  const handleGenerateLayout = async () => {
    try { if (!await generateLayout()) return } catch (error) {
      toast({ variant: 'destructive', title: 'Falha ao otimizar', description: error instanceof Error ? error.message : 'Tente novamente.' })
      return
    }
    const skipped = useGangSheetStore.getState().unplacedImages
    if (skipped.length > 0) {
      toast({
        variant: 'destructive',
        title: `${skipped.length} arte(s) não couberam`,
        description: 'Reduza a largura da arte, aumente a folha ou permita uma altura máxima maior.',
      })
    } else {
      const current = useGangSheetStore.getState()
      const count = current.pages.filter((page) => page.items.length > 0).length
      const extended = current.pages.filter(page => pageWorkspaceHeightCm(page, current.maxHeightCm) > current.maxHeightCm)
      const extra = extended.length ? ` Extensão usada em ${extended.length} folha(s), até ${Math.max(...extended.map(page => pageWorkspaceHeightCm(page, current.maxHeightCm))).toFixed(1)} cm.` : ''
      if (extended.length || count > 1) toast({ title: 'Folha otimizada', description: `${count} folha(s).${extra}` })
    }
    onClose?.()
  }

  const handleClearAll = () => {
    if (!window.confirm('Remover todas as imagens e o layout gerado?')) return
    reset()
  }

  const handleDownload = async () => {
    if (pendingCopies > 0) {
      toast({ variant: 'destructive', title: 'Ainda há artes sem posição', description: 'Ajuste as medidas ou a altura máxima e gere o layout de novo antes de baixar.' })
      return
    }
    setExportResult(undefined)
    setIsExporting(true)
    setExportProgress(0)
    try {
      const warnings = await downloadGangSheets(pages, canvasWidthCm, maxHeightCm, itemGapCm,
        (done, total) => setExportProgress(Math.round(done / total * 100)), { allowsExtension, fullWidth })
      setExportResult({ pages, text: 'Exportado · ' + dpiLabel })
      const pageCount = pages.filter((p) => p.items.length > 0).length
      toast({
        title: warnings.length ? 'Arquivo baixado — confira o espaço de corte' : 'Exportação concluída',
        description:
          pageCount > 1
            ? `${pageCount} páginas em PNG transparente, ${dpiLabel}, com medidas preservadas.`
            : `PNG transparente, ${dpiLabel}, com medidas preservadas.`,
      })
    } catch (err) {
      setExportResult({ pages, text: 'Falha na última exportação' })
      toast({
        variant: 'destructive',
        title: 'Falha na exportação',
        description: err instanceof Error ? err.message : 'Erro desconhecido.',
      })
    } finally {
      setIsExporting(false)
    }
  }

  return (
    <aside className="glass-panel fbs-side-panel flex h-full min-h-0 w-full shrink-0 flex-col overflow-hidden border-r md:h-full md:w-[var(--sidebar-w,340px)]">
      <div className="flex items-center justify-between border-b px-4 py-3">
        <div>
          <h1 className="text-sm font-bold">Artes da folha</h1>
          <p className="mt-0.5 text-xs text-muted-foreground" role="status">{draftMessage}</p>
        </div>
        {onClose && (
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Fechar fila" title="Fechar" className="shrink-0 md:hidden">
            <X className="h-4 w-4" />
          </Button>
        )}
      </div>

      <fieldset disabled={isExporting || !!packingProgress} aria-label="Artes e configuração da folha" className="fbs-sidebar-scroll m-0 min-h-0 min-w-0 flex-1 overflow-y-scroll overscroll-contain border-0 p-0">
        <div className="space-y-3 p-3">
          <details className="group rounded-xl border bg-card p-3">
            <summary className="flex cursor-pointer list-none items-center gap-2 text-sm">
              <SlidersHorizontal size={16} />
              <span className="flex-1">
                <strong>{canvasWidthCm} × {maxHeightCm} cm</strong> · {price}/{billing.unit === 'meter' ? 'm' : 'folha'}
                <span className="mt-1 block text-xs text-muted-foreground">Espaço {itemGapCm.toLocaleString('pt-BR')} cm{allowsExtension && ` · até +${MAX_AUTO_EXTENSION_CM} cm`}</span>
              </span>
              <ChevronDown size={16} className="group-open:rotate-180" />
            </summary>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <SheetNumber id="canvas-width" label="Largura (cm)" value={canvasWidthCm} min={1} onCommit={setCanvasWidthCm} />
              <SheetNumber id="max-height" label="Comprimento (cm)" value={maxHeightCm} min={1} onCommit={setMaxHeightCm} />
              <SheetNumber id="item-gap" label="Espaço (cm)" value={itemGapCm} min={0} onCommit={setItemGapCm} />
              <SheetNumber id="cost-meter" label={billing.unit === 'meter' ? 'R$ por metro' : 'R$ por folha'} value={costPerMeter} min={0} onCommit={setCostPerMeter} />
            </div>
            <div className="mt-3"><FilmProfiles /></div>
          </details>
          <ImageUploadZone compact />
          <div className="flex flex-wrap items-center justify-between gap-1">
            <SheetBackup />
            {!!images.length && <Button variant="ghost" size="sm" className="h-7 gap-1 px-1 text-xs text-muted-foreground hover:text-destructive" onClick={handleClearAll}>
              <Trash2 size={14} /> Limpar tudo
            </Button>}
          </div>
          <div className="space-y-2" aria-label="Lista de artes">
            {images.map(img => <ImageQueueItem key={img.id} image={img} />)}
          </div>
        </div>
      </fieldset>
      <Separator />
      {images.length > 0 && <div className="max-h-[48%] shrink-0 space-y-2 overflow-y-auto p-3">
        <p className="flex justify-between text-xs font-semibold">
          <span>{images.length} {images.length === 1 ? 'arte' : 'artes'}</span>
          <span>{totalUnits} {totalUnits === 1 ? 'estampa' : 'estampas'}</span>
        </p>
        {packingError && <p role="alert" className="text-xs text-destructive">{packingError} Tente otimizar novamente.</p>}
        {pendingCopies > 0 && hasLayout && unplacedImages.length === 0 && (
          <p role="status" className="text-center text-xs text-amber-700 dark:text-amber-300">{pendingCopies} cópia(s) aguardando encaixe.</p>
        )}
        {unplacedImages.length > 0 && (
          <p className="rounded-md bg-destructive/10 px-2 py-1 text-center text-[11px] font-medium text-destructive">
            {unplacedImages.length} cópia(s) não couberam na folha atual.
          </p>
        )}
        <Button
          className="w-full" variant={readyToPrint ? 'outline' : 'default'}
          disabled={images.length === 0 || isExporting || !!packingProgress}
          onClick={handleGenerateLayout}
        >
          <LayoutGrid className="h-4 w-4" />
          {packingProgress ? `Otimizando ${Math.round(packingProgress.done / packingProgress.total * 100)}%...` : readyToPrint ? 'Reorganizar folha' : 'Otimizar encaixe'}
        </Button>
        {packingProgress && <Button variant="outline" className="w-full" onClick={cancelPacking}>Cancelar otimização</Button>}
        {layoutIssues.length > 0 && <p className="rounded-md bg-amber-500/10 px-2 py-1 text-[11px] text-amber-700 dark:text-amber-300" role="status">
          {blockingIssue?.message ?? 'Há pouco espaço de corte entre algumas artes. Confira antes de baixar.'}
        </p>}
        {hasLayout && <Button
          className="w-full"
          disabled={!hasLayout || isExporting || !!packingProgress || pendingCopies > 0 || !!blockingIssue}
          onClick={handleDownload}
        >
          <Download className="h-4 w-4" />
          {isExporting ? `Exportando ${exportProgress}%...` : `Baixar PNG · ${dpiLabel}`}
        </Button>}
        {hasLayout && <p className="text-center text-[11px] text-muted-foreground">{exportResult?.pages === pages && <span className="block">{exportResult.text}</span>}{fullWidth ? 'Largura total' : 'Área útil'} · PNG transparente{adjusted && ' · DPI reduzido para caber em um PNG por folha.'}</p>}
      </div>}
    </aside>
  )
}

