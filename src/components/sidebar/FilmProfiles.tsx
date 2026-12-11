import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useGangSheetStore } from '@/store/useGangSheetStore'
import type { FilmProfile } from '@/lib/filmBilling'
import { toast } from '@/hooks/use-toast'

type SavedProfile = FilmProfile & { name: string }
const STORAGE_KEY = 'fbs-film-profiles'

function loadProfiles(): SavedProfile[] {
  try {
    const values = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]')
    return Array.isArray(values) ? values.filter(profile => profile && typeof profile.name === 'string' &&
      Number.isFinite(profile.widthCm) && Number.isFinite(profile.heightCm) && profile.billing) : []
  } catch {
    return []
  }
}

export default function FilmProfiles() {
  const [profiles, setProfiles] = useState(loadProfiles)
  const [name, setName] = useState('')
  const widthCm = useGangSheetStore(state => state.canvasWidthCm)
  const heightCm = useGangSheetStore(state => state.maxHeightCm)
  const gapCm = useGangSheetStore(state => state.itemGapCm)
  const rate = useGangSheetStore(state => state.costPerMeter)
  const billing = useGangSheetStore(state => state.billing)
  const fullWidth = useGangSheetStore(state => state.fullWidth)
  const allowsExtension = useGangSheetStore(state => state.allowsExtension)
  const apply = useGangSheetStore(state => state.applyFilmProfile)
  const profile = { widthCm, heightCm, gapCm, rate, billing, fullWidth, allowsExtension }
  function save() {
    const label = name.trim()
    if (!label) return
    const next = [...profiles.filter(item => item.name !== label), { ...profile, name: label }]
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
      setProfiles(next)
      toast({ title: 'Perfil de fornecedor salvo' })
    } catch {
      toast({ title: 'O navegador não conseguiu salvar o perfil', variant: 'destructive' })
    }
  }

  return <details className="rounded-lg border bg-background p-2 text-xs">
    <summary className="cursor-pointer font-semibold">Perfil do fornecedor</summary>
    <div className="mt-2 grid gap-2">
      {profiles.length > 0 && <label className="grid gap-1">Carregar perfil
        <select aria-label="Carregar perfil" className="rounded-md border bg-card p-1.5" value={profiles.some(item => item.name === name) ? name : ''} onChange={event => {
          const saved = profiles.find(item => item.name === event.target.value)
          if (!saved) return
          apply(saved)
          setName(saved.name)
        }}>
          <option value="">Selecionar</option>
          {profiles.map(item => <option key={item.name} value={item.name}>{item.name}</option>)}
        </select>
      </label>}
      <label className="grid gap-1">Nome do fornecedor
        <Input className="h-7 text-xs" value={name} onChange={event => setName(event.target.value)} maxLength={80} />
      </label>
      <label className="grid gap-1">Cobrança
        <select className="rounded-md border bg-card p-1.5" aria-label="Cobrança" value={billing.unit} onChange={event => {
          const unit = event.target.value === 'sheet' ? 'sheet' : 'meter'
          apply({ ...profile, billing: { ...billing, unit }, allowsExtension: unit === 'meter' && allowsExtension })
        }}>
          <option value="meter">Por metro linear</option>
          <option value="sheet">Por folha</option>
        </select>
      </label>
      {billing.unit === 'meter' && <div className="grid grid-cols-2 gap-2">
        <label className="grid gap-1">Mínimo (cm)
          <Input type="number" min={0} className="h-7 text-xs" value={billing.minimumCm} onChange={event => apply({ ...profile, billing: { ...billing, minimumCm: Math.max(0, Number(event.target.value)) } })} />
        </label>
        <label className="grid gap-1">Múltiplo (cm)
          <Input type="number" min={0} className="h-7 text-xs" value={billing.stepCm} onChange={event => apply({ ...profile, billing: { ...billing, stepCm: Math.max(0, Number(event.target.value)) } })} />
        </label>
      </div>}
      <label className="flex items-center gap-2"><input type="checkbox" checked={allowsExtension} disabled={billing.unit === 'sheet'}
        onChange={event => apply({ ...profile, allowsExtension: event.target.checked })} /> Permite extensão de até 15 cm</label>
      <label className="flex items-center gap-2"><input type="checkbox" checked={fullWidth}
        onChange={event => apply({ ...profile, fullWidth: event.target.checked })} /> PNG com largura total do filme</label>
      <Button type="button" size="sm" variant="outline" disabled={!name.trim()} onClick={save}>Salvar perfil</Button>
    </div>
  </details>
}
