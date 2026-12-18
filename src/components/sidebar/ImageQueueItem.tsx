import { useMemo } from 'react'
import { Trash2 } from 'lucide-react'
import SheetNumber from './SheetNumber'
import { Button } from '@/components/ui/button'
import { useGangSheetStore } from '@/store/useGangSheetStore'
import { defaultPrintWidthCm, isPrintReadyDpi, minimumEffectivePrintDpi } from '@/lib/printQuality'
import type { GangImage } from '@/types'

export default function ImageQueueItem({ image }: { image: GangImage }) {
  const updateQuantity = useGangSheetStore((s) => s.updateQuantity)
  const updateWidthCm = useGangSheetStore((s) => s.updateWidthCm)
  const removeImage = useGangSheetStore((s) => s.removeImage)
  const pages = useGangSheetStore((s) => s.pages)
  const isVector = image.file.type === 'image/svg+xml'
  const placedWidthsCm = useMemo(
    () => pages.flatMap((page) => page.items.filter((item) => item.sourceImageId === image.id).map((item) => item.widthCm)),
    [image.id, pages]
  )
  const effectiveDpi = minimumEffectivePrintDpi(
    image.contentWidthPx,
    placedWidthsCm.length > 0 ? placedWidthsCm : [image.widthCm]
  )
  const sourcePpi = image.effectivePpi === undefined ? undefined : image.effectivePpi * image.widthCm / Math.max(...placedWidthsCm, image.widthCm)
  const isPrintReady = sourcePpi !== undefined ? isPrintReadyDpi(sourcePpi) : isVector || isPrintReadyDpi(effectiveDpi)
  const qualityLabel = sourcePpi !== undefined
    ? `${Math.round(sourcePpi)} PPI efetivos na matriz${isPrintReady ? '' : ' · nitidez limitada'}`
    : isVector
    ? 'SVG · PNG final a 300+ DPI'
    : isPrintReady
      ? `Original preservado · ${Math.round(effectiveDpi)} DPI`
      : `Original: ${Math.round(effectiveDpi)} DPI · nitidez limitada`
  const qualityHelp = isVector
    ? 'O SVG é renderizado no PNG transparente final, com mínimo de 300 DPI.'
    : 'O PNG usa o arquivo original e a maior densidade das artes da folha, com mínimo de 300 DPI. O programa avisa se for necessário reduzir o DPI da folha. Uma imagem original pequena não ganha detalhes ao ser ampliada.'

  return (
    <div className="fbs-queue-item flex min-w-0 gap-2 rounded-xl border bg-card/60 p-2.5 transition-colors hover:border-primary/40">
      <img
        src={image.previewUrl}
        alt={image.file.name}
        className="h-12 w-12 shrink-0 rounded-md border object-contain bg-[conic-gradient(#f0f0f0_0deg_90deg,#fff_90deg_180deg,#f0f0f0_180deg_270deg,#fff_270deg_360deg)] bg-[length:10px_10px]"
      />

      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <p className="truncate text-xs font-medium" title={image.file.name}>
            {image.file.name}
          </p>
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6 shrink-0 text-muted-foreground hover:text-destructive"
            onClick={() => removeImage(image.id)}
            title="Apagar esta imagem e todas as suas cópias"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <SheetNumber id={`qty-${image.id}`} label="Quantidade" min={1} integer value={image.quantity}
            onCommit={value => updateQuantity(image.id, value)} />
          <SheetNumber id={`width-${image.id}`} label="Largura (cm)" min={0.1} value={image.widthCm}
            onCommit={value => updateWidthCm(image.id, value)} />
        </div>
        <div className="flex flex-wrap gap-1">
          {([['Manga', 8], ['Peito', 9], ['Costas', 28]] as const).map(([name, width]) =>
            <button key={name} type="button" aria-pressed={image.widthCm === width}
              className="rounded-md border px-1.5 py-1 text-[11px] hover:border-primary aria-pressed:bg-accent"
              onClick={() => updateWidthCm(image.id, width)}>{name} {width}</button>)}
        </div>
        <p className="text-[11px] text-muted-foreground" title={`${image.naturalWidthPx} × ${image.naturalHeightPx} px`}>
          Altura {image.heightCm.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} cm
          {!isVector && !image.sourceDpi && !image.transferKey && image.widthCm === defaultPrintWidthCm(image.contentWidthPx) && ' · confira a largura sugerida'}
        </p>
        <p
          className={`text-[11px] ${isPrintReady ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}
          title={qualityHelp}
        >
          {qualityLabel}
        </p>
      </div>
    </div>
  )
}
