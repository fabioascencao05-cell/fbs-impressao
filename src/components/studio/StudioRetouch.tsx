import { useEffect, useRef, useState } from 'react'
import type { PointerEvent } from 'react'
import { Button } from '@/components/ui/button'
import { canvasToBlob, loadImageFromBlob } from '@/lib/imageTools/imageUtils'
import { toast } from '@/hooks/use-toast'

export default function StudioRetouch({ original, current, recoverable, onSave, onCancel }: {
  original: Blob; current: Blob; recoverable: boolean; onSave: (result: Blob) => Promise<void>; onCancel: () => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const base = useRef<HTMLImageElement>()
  const previous = useRef<{ x: number; y: number }>()
  const [mode, setMode] = useState<'erase' | 'recover'>('erase')
  const [radius, setRadius] = useState(24)
  const [ready, setReady] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let alive = true
    Promise.all([loadImageFromBlob(original), loadImageFromBlob(current)]).then(([source, image]) => {
      if (!alive || !canvas.current) return
      base.current = source
      const target = canvas.current
      target.width = image.naturalWidth
      target.height = image.naturalHeight
      target.getContext('2d')?.drawImage(image, 0, 0)
      setReady(true)
    }, () => toast({ title: 'Não foi possível abrir o retoque', variant: 'destructive' }))
    return () => { alive = false }
  }, [original, current])

  function stroke(event: PointerEvent<HTMLCanvasElement>, start = false) {
    if (!ready || saving || (!start && !previous.current)) return
    const target = event.currentTarget
    const rect = target.getBoundingClientRect()
    const scale = target.width / rect.width
    const position = { x: (event.clientX - rect.left) * scale, y: (event.clientY - rect.top) * target.height / rect.height }
    if (start) target.setPointerCapture(event.pointerId)
    const from = previous.current ?? position
    previous.current = position
    const ctx = target.getContext('2d')
    if (!ctx) return
    const sampleCount = Math.max(1, Math.ceil(Math.hypot(position.x - from.x, position.y - from.y) / (radius * scale * .25)))
    ctx.save()
    ctx.beginPath()
    for (let sample = 1; sample <= sampleCount; sample++) {
      const x = from.x + (position.x - from.x) * sample / sampleCount
      const y = from.y + (position.y - from.y) * sample / sampleCount
      ctx.moveTo(x + radius * scale / 2, y)
      ctx.arc(x, y, radius * scale / 2, 0, Math.PI * 2)
    }
    if (mode === 'erase') {
      ctx.globalCompositeOperation = 'destination-out'
      ctx.fill()
    } else if (base.current) {
      ctx.clip()
      ctx.clearRect(0, 0, target.width, target.height)
      ctx.drawImage(base.current, 0, 0, target.width, target.height)
    }
    ctx.restore()
  }

  async function save() {
    if (!canvas.current) return
    setSaving(true)
    try { await onSave(await canvasToBlob(canvas.current)) }
    catch (error) { toast({ title: 'Não foi possível salvar o retoque', description: String(error), variant: 'destructive' }) }
    finally { setSaving(false) }
  }

  return <div className="grid w-full min-w-0 place-items-center gap-3">
    <div className="flex flex-wrap items-center justify-center gap-2 rounded-lg border bg-card px-2 py-1.5">
      <Button size="sm" variant={mode === 'erase' ? 'default' : 'outline'} onClick={() => setMode('erase')}>Apagar</Button>
      <Button size="sm" variant={mode === 'recover' ? 'default' : 'outline'} disabled={!recoverable} title={recoverable ? undefined : 'Restaure a arte antes de recuperar pixels após recortar.'} onClick={() => setMode('recover')}>Recuperar original</Button>
      <label className="flex items-center gap-1 px-1 text-xs">Pincel <input type="range" min="4" max="90" value={radius} onChange={event => setRadius(Number(event.target.value))} /></label>
    </div>
    <canvas ref={canvas} className="max-h-[51vh] max-w-full touch-none cursor-crosshair object-contain"
      aria-label="Pincel de retoque da transparência" onPointerDown={event => stroke(event, true)}
      onPointerMove={event => stroke(event)} onPointerUp={() => { previous.current = undefined }} onPointerCancel={() => { previous.current = undefined }} />
    <div className="flex gap-2">
      <Button size="sm" variant="outline" disabled={saving} onClick={onCancel}>Cancelar</Button>
      <Button size="sm" disabled={!ready || saving} onClick={() => void save()}>Aplicar retoque</Button>
    </div>
  </div>
}
