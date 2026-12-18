import { useMemo } from 'react'
import { useGangSheetStore } from '@/store/useGangSheetStore'
import { calculateConsumption } from '@/lib/consumption'

const number = (value: number, digits = 2) => value.toLocaleString('pt-BR', { maximumFractionDigits: digits })

export default function ConsumptionSummary() {
  const pages = useGangSheetStore(s => s.pages)
  const width = useGangSheetStore(s => s.canvasWidthCm)
  const price = useGangSheetStore(s => s.costPerMeter)
  const pending = useGangSheetStore(s => !!s.packingProgress)
  const billing = useGangSheetStore(s => s.billing)
  const requested = useGangSheetStore(s => s.images.reduce((count, art) => count + art.quantity, 0))
  const stats = useMemo(() => calculateConsumption(pages, width, price, billing), [pages, width, price, billing])
  const unplaced = Math.max(0, requested - stats.units)
  if (!stats.units) return null
  const values = [
    ['Estampas', number(stats.units, 0)],
    ['Consumo', `${number(stats.lengthMeters, 4)} m`],
    ['Aproveitamento', `${number(stats.efficiency, 1)}%`],
    ['Custo estimado', stats.cost.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })],
  ]
  return (
    <section aria-label="Consumo real de DTF" aria-busy={pending} className="shrink-0 border-b bg-card px-3 py-2">
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {values.map(([label, value]) => <div key={label}>
          <dt className="text-[11px] text-muted-foreground">{label}</dt>
          <dd className="text-sm font-semibold">{pending ? '—' : value}</dd>
        </div>)}
      </dl>
      {!pending && unplaced > 0 && <p role="status" className="text-xs text-amber-700 dark:text-amber-300">Consumo parcial · {unplaced} sem posição</p>}
      {!pending && <details className="mt-1 text-[11px] text-muted-foreground">
        <summary className="cursor-pointer">Detalhes da cobrança · {billing.unit === 'sheet'
          ? `${stats.sheetCount} folha(s)` : `${number(stats.billedMeters, 4)} m`}</summary>
        Área das imagens {number(stats.imageAreaCm2)} cm² · Desperdício estimado pelos contornos {number(stats.wasteAreaCm2)} cm² · Margem final 0,1 cm por folha.
      </details>}
    </section>
  )
}
