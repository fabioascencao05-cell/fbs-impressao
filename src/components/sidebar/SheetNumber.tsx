import { useState } from 'react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

// Apply only the finished value. Temporary digits must not discard placed copies.
export default function SheetNumber({ id, label, value, min, integer, onCommit }: {
  id: string; label: string; value: number; min: number; integer?: boolean; onCommit: (value: number) => void
}) {
  const [draft, setDraft] = useState<string>()
  const displayed = Number(value.toFixed(4)).toLocaleString('pt-BR', { useGrouping: false, maximumFractionDigits: 4 })
  const parsed = Number(draft?.trim().replace(',', '.'))
  const valid = draft !== undefined && /^(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(draft.trim()) && Number.isFinite(parsed) && parsed >= min && (!integer || Number.isSafeInteger(parsed))
  return <div className="min-w-0 space-y-1">
    <Label htmlFor={id}>{label}</Label>
    <Input id={id} value={draft ?? displayed} inputMode={integer ? 'numeric' : 'decimal'}
      aria-invalid={draft !== undefined && !valid} className="aria-invalid:border-destructive"
      onFocus={e => e.currentTarget.select()}
      onChange={e => setDraft(e.target.value)}
      onKeyDown={e => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'Escape') setDraft(undefined)
      }}
      onBlur={() => {
        if (valid && parsed !== value) onCommit(parsed)
        setDraft(undefined)
      }} />
    {draft !== undefined && !valid && <p className="text-xs text-destructive">Mínimo {min.toLocaleString('pt-BR')}{integer && ', inteiro'}</p>}
  </div>
}
