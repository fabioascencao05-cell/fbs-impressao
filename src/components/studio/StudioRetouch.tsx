import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { Circle, Crop, Eraser, Redo2, Undo2, Paintbrush, PenTool } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { canvasToBlob, loadImageFromBlob } from '@/lib/imageTools/imageUtils'
import { clamp, cut, cutPolygon, polygonBounds, fit, select, type Area, type Point } from './selection'
import './retouch.css'

const tools = [
  ['box', Crop, 'Cortar'], ['circle', Circle, 'Círculo'], ['polygon', PenTool, 'Recorte livre'],
  ['erase', Eraser, 'Borracha'], ['paint', Paintbrush, 'Pintar'], ['recover', Undo2, 'Recuperar original'],
] as const
export type Tool = typeof tools[number][0]
type Stroke = { recover: boolean; color?: string; diameter: number; points: Point[] }
type Gesture = { id: number; start: Point; move?: Area; stroke?: Stroke; old?: Area }

function paint(target: HTMLCanvasElement, source: HTMLImageElement | undefined, line: Stroke, from: Point, to: Point) {
  const ctx = target.getContext('2d')!
  const radius = line.diameter / 2
  ctx.save()
  ctx.beginPath()
  const angle = Math.atan2(to.y - from.y, to.x - from.x)
  ctx.arc(from.x, from.y, radius, angle + Math.PI / 2, angle + 1.5 * Math.PI)
  ctx.arc(to.x, to.y, radius, angle - Math.PI / 2, angle + Math.PI / 2)
  ctx.closePath()
  if (line.recover && source) {
    ctx.clip()
    ctx.clearRect(0, 0, target.width, target.height)
    ctx.drawImage(source, 0, 0, target.width, target.height)
  } else if (line.color) {
    ctx.globalCompositeOperation = 'source-over'
    ctx.fillStyle = line.color
    ctx.fill()
  } else {
    ctx.globalCompositeOperation = 'destination-out'
    ctx.fill()
  }
  ctx.restore()
}

export default function StudioRetouch({ original, current, recoverable, onSave, onCancel, initial, printWidth }: {
  original: Blob; current: Blob; recoverable: boolean; onSave: (result: Blob, ratio: number, cropped: boolean) => Promise<void>
  onCancel: () => void; initial: Tool; printWidth: number
}) {
  const modal = useRef<HTMLDialogElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const cursor = useRef<HTMLDivElement>(null)
  const originalImage = useRef<HTMLImageElement>()
  const baseline = useRef<HTMLImageElement>()
  const gesture = useRef<Gesture>()
  const lines = useRef<Stroke[]>([])
  const [step, setStep] = useState(0)
  const [mode, setMode] = useState(initial)
  const [diameter, setDiameter] = useState(48)
  const [zoom, setZoom] = useState(100)
  const [zoomLocked, setZoomLocked] = useState(false)
  const [paintColor, setPaintColor] = useState('#202025')
  const [area, setArea] = useState<Area>()
  const [polygon, setPolygon] = useState<Point[]>([])
  const [closed, setClosed] = useState(false)
  const free = mode === 'polygon'
  const polygonArea = free && closed ? polygonBounds(polygon) : undefined
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const brush = mode === 'erase' || mode === 'recover' || mode === 'paint'

  useEffect(() => {
    let live = true
    const dialog = modal.current!
    dialog.showModal()
    Promise.all([loadImageFromBlob(current), recoverable && original !== current ? loadImageFromBlob(original) : undefined])
      .then(([image, source]) => {
        if (!live) return
        const target = canvas.current!
        baseline.current = image
        originalImage.current = source ?? image
        target.width = image.naturalWidth
        target.height = image.naturalHeight
        const ctx = target.getContext('2d')
        if (!ctx || !target.width || !target.height) throw Error()
        ctx.drawImage(image, 0, 0)
        setSize({ w: target.width, h: target.height })
      }).catch(() => { if (live) setError('Não foi possível abrir esta imagem no editor.') })
    return () => { live = false; dialog.close() }
  }, [current, original, recoverable])

  function replay(index: number) {
    if (!baseline.current || !canvas.current || index < 0 || index > lines.current.length) return
    const target = canvas.current
    const ctx = target.getContext('2d')!
    ctx.clearRect(0, 0, target.width, target.height)
    ctx.drawImage(baseline.current, 0, 0)
    for (const line of lines.current.slice(0, index)) {
      line.points.forEach((p, i) => paint(target, originalImage.current, line, line.points[i - 1] ?? p, p))
    }
    setStep(index)
  }

  function pointer(e: PointerEvent<HTMLDivElement>, start = false) {
    if (saving || !size.w || (start && (e.button !== 0 || gesture.current))) return
    const target = canvas.current!
    const rect = target.getBoundingClientRect()
    const p = { x: clamp((e.clientX - rect.left) * size.w / rect.width, 0, size.w),
      y: clamp((e.clientY - rect.top) * size.h / rect.height, 0, size.h) }
    if (cursor.current) Object.assign(cursor.current.style, { left: 100 * p.x / size.w + '%', top: 100 * p.y / size.h + '%' })
    if (free) {
      if (start && !closed) { setPolygon(points => points.length < 500 ? [...points, p] : points); setError('') }
      return
    }
    if (start) {
      e.currentTarget.setPointerCapture(e.pointerId)
      const g: Gesture = { id: e.pointerId, start: p, old: area }
      const corner = (e.target as HTMLElement).dataset.corner
      if (brush) g.stroke = { recover: mode === 'recover', color: mode === 'paint' ? paintColor : undefined, diameter, points: [] }
      else if (area && corner) {
        g.start = { x: area.x + (corner.includes('l') ? area.w : 0), y: area.y + (corner.includes('t') ? area.h : 0) }
      } else if (area && (e.target as HTMLElement).dataset.move) g.move = area
      gesture.current = g
      setError('')
    }
    const g = gesture.current
    if (!g || g.id !== e.pointerId) return
    if (g.stroke) {
      const points = g.stroke.points
      if (points.length && points.at(-1)?.x === p.x && points.at(-1)?.y === p.y) return
      paint(target, originalImage.current, g.stroke, points.at(-1) ?? p, p)
      points.push(p)
    } else if (g.move) {
      setArea(fit({ ...g.move, x: g.move.x + p.x - g.start.x, y: g.move.y + p.y - g.start.y }, size.w, size.h))
    } else if (!start) {
      const box = select(g.start, p, mode === 'circle')
      if (box.w && box.h) setArea(box)
    }
  }

  function finish(e: PointerEvent<HTMLDivElement>, cancel = false) {
    const g = gesture.current
    if (!g || g.id !== e.pointerId) return
    if (cancel) {
      setArea(g.old)
      if (g.stroke) replay(step)
    } else {
      if (!g.stroke || e.pointerType === 'mouse') pointer(e)
      if (g.stroke) {
        lines.current = [...lines.current.slice(0, step), g.stroke]
        setStep(lines.current.length)
      }
    }
    gesture.current = undefined
  }

  async function save() {
    const source = canvas.current!
    setSaving(true)
    try {
      const result = free ? cutPolygon(source, polygon) : area ? cut(source, area) : source
      const blob = await canvasToBlob(result)
      await onSave(blob, result.width / size.w, !!area || !!polygonArea)
    } catch { setError('Não foi possível aplicar. O original foi preservado.') }
    finally { setSaving(false) }
  }
  const factor = Math.min(1, (window.innerWidth - 70) / (size.w || 1), Math.max(220, window.innerHeight - 290) / (size.h || 1)) * zoom / 100
  const maxBrush = Math.max(100, Math.min(2000, Math.max(size.w, size.h)))
  return <dialog ref={modal} className="retouch" aria-label="Tratar imagem" onCancel={e => { e.preventDefault(); if (!saving) onCancel() }}
    onKeyDown={e => {
      e.stopPropagation()
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !saving && !gesture.current) {
        e.preventDefault()
        if (free) { if (!e.shiftKey) { if (closed) setClosed(false); else setPolygon(points => points.slice(0, -1)) } }
        else replay(step + (e.shiftKey ? 1 : -1))
      }
    }}>
    <div className="rt-bar">
      <strong>Tratar imagem</strong>
      {tools.map(([key, Icon, title]) => <button key={key} type="button" aria-pressed={mode === key}
        disabled={saving || (key === 'recover' && !recoverable)} onClick={() => {
          if (key === 'polygon' && !free) { setArea(undefined); setPolygon([]); setClosed(false) }
          if (free && key !== 'polygon') { setPolygon([]); setClosed(false) }
          setMode(key)
          if (!brush && (key === 'box' || key === 'circle') && area) {
            const w = key === 'circle' ? Math.min(area.w, area.h) : area.w
            setArea({ ...area, w, h: key === 'circle' ? w : area.h, round: key === 'circle' })
          } else if (brush && area && (key === 'box' || key === 'circle')) setArea(fit({ ...area, round: key === 'circle' }, size.w, size.h))
        }}><Icon size={17}/>{title}</button>)}
      <button aria-label={free ? 'Desfazer ponto' : 'Desfazer pincelada'} disabled={saving || (free ? !polygon.length : !step)} onClick={() => free ? (closed ? setClosed(false) : setPolygon(points => points.slice(0,-1))) : replay(step - 1)}><Undo2 size={17}/></button>
      <button aria-label="Refazer pincelada" disabled={free || step >= lines.current.length || saving} onClick={() => replay(step + 1)}><Redo2 size={17}/></button>
    </div>
    <div className="rt-bar rt-options">
      {free ? <><span>Clique nos pontos do contorno da arte. Feche o contorno para recortar.</span>
        <button disabled={closed || !polygonBounds(polygon) || saving} onClick={() => setClosed(true)}>Fechar contorno</button>
        <button disabled={!polygon.length || saving} onClick={() => {setPolygon([]);setClosed(false)}}>Limpar contorno</button>
        <span>{polygon.length} pontos</span></> : brush ? <label>Diâmetro
        <input type="range" aria-label="Diâmetro do pincel ou borracha" min={1} max={maxBrush} value={diameter} onChange={e => setDiameter(+e.target.value)} />
        <input aria-label="Diâmetro em pixels" type="number" min={1} max={maxBrush} value={diameter} onChange={e => setDiameter(clamp(+e.target.value, 1, maxBrush))} /> px
        {printWidth > 0 && size.w > 0 && <span>≈ {(10 * printWidth * diameter / (area?.w ?? size.w)).toFixed(2)} mm na largura informada</span>}
      </label> : area ? <>
        {(['x','y','w','h'] as const).map(key => area.round && key === 'h' ? null : <label key={key}>
          {{ x:'X', y:'Y', w:area.round ? 'Diâmetro' : 'Largura', h:'Altura' }[key]}
          <input type="number" min={key === 'x' || key === 'y' ? 0 : 1} value={area[key]}
            onChange={e => setArea(fit({ ...area, [key]: +e.target.value }, size.w, size.h))} /> px
        </label>)}
      </> : <span>Arraste na imagem para selecionar. Ajuste pelos cantos ou mova pelo centro.</span>}
      {mode === 'paint' && <label>Cor do pincel <input type="color" aria-label="Cor do pincel" value={paintColor} onChange={e=>setPaintColor(e.target.value)} /></label>}
      {area && <button onClick={() => setArea(undefined)}>Limpar seleção</button>}
    </div>
    <div className="rt-stage">
      <div className={'rt-surface' + (brush ? ' is-brush' : '')} style={{ width: size.w * factor, height: size.h * factor }}
        onPointerDown={e => pointer(e, true)} onPointerMove={e => pointer(e)} onPointerUp={e => finish(e)}
        onLostPointerCapture={e => finish(e, true)} onPointerCancel={e => finish(e, true)}>
        <canvas ref={canvas} />
        {free && polygon.length > 0 && <svg className="rt-polygon" viewBox={`0 0 ${size.w} ${size.h}`}>
          {closed ? <polygon points={polygon.map(p => `${p.x},${p.y}`).join(' ')} fill="#40e6d42b" stroke="#62eaff" vectorEffect="non-scaling-stroke" strokeWidth="2" /> : <polyline points={polygon.map(p => `${p.x},${p.y}`).join(' ')} fill="none" stroke="#62eaff" vectorEffect="non-scaling-stroke" strokeWidth="2" />}
          {polygon.map((p,i) => <circle key={i} cx={p.x} cy={p.y} r={3 / Math.max(.01,factor)} fill="#fff" stroke="#006a83" vectorEffect="non-scaling-stroke" />)}
        </svg>}
        {area && <div className="rt-area" data-move="yes" style={{ left: area.x * factor, top: area.y * factor,
          width: area.w * factor, height: area.h * factor, borderRadius: area.round ? '50%' : 0 }}>
          {!brush && ['tl','tr','bl','br'].map(c => <i key={c} data-corner={c}/>)}
        </div>}
        {brush && <div className="rt-cursor" ref={cursor} style={{ width: diameter * factor, height: diameter * factor }}/>}
      </div>
    </div>
    <div className="rt-bar">
      <label>Zoom <input type="range" aria-label="Zoom do retoque" min={50} max={800} step={25} value={zoom} disabled={zoomLocked} onChange={e => setZoom(+e.target.value)} /> {zoom}%</label>
      <button type="button" onClick={()=>setZoom(100)}>Cancelar zoom</button><button type="button" aria-pressed={zoomLocked} onClick={()=>setZoomLocked(v=>!v)}>{zoomLocked?'Destravar zoom':'Travar zoom'}</button>
      <span>{error || (size.w ? (area?.w ?? size.w) + ' × ' + (area?.h ?? size.h) + ' px' : 'Carregando…')}</span>
      <Button variant="outline" className="ml-auto" disabled={saving} onClick={onCancel}>Cancelar</Button>
      <Button disabled={saving || !size.w || (free ? !polygonArea : !area && !step)} onClick={() => void save()}>{saving ? 'Aplicando…' : area || free ? 'Aplicar corte' : 'Aplicar retoque'}</Button>
    </div>
  </dialog>
}
