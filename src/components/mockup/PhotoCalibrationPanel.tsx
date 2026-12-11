import { useRef, useState } from 'react'
import type { MouseEvent } from 'react'
import { Button } from '@/components/ui/button'
import type { Draft } from './draft'
import { isSleeve, sizeFor, sleeveMeasurements, VIEWS, type View } from './garments'
import { captureKey, loadReferencePhoto, referenceKey, validPhotoCorners, type PhotoPoint, type ReferencePhoto } from './referencePhoto'

const MARKS = ['Canto superior esquerdo', 'Canto superior direito', 'Canto inferior esquerdo']

interface Props {
  draft: Draft
  view: View
  onSave: (photo?: ReferencePhoto) => void
}

export function PhotoCalibrationPanel({ draft, view, onSave }: Props) {
  const [photo, setPhoto] = useState<Pick<ReferencePhoto, 'source' | 'width' | 'height'>>()
  const [points, setPoints] = useState<PhotoPoint[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const panel = useRef<HTMLDetailsElement>(null)
  const stored = draft.referencePhotos?.[view]
  const capture = captureKey(draft)
  const key = referenceKey(draft, view)
  const active = stored?.reference === key
  const area = sizeFor(draft.sizes.polo, view)
  const measure = isSleeve(view) ? sleeveMeasurements(draft.sizes.polo, view) : undefined
  const pending = measure && (measure.width === undefined || measure.height === undefined || measure.hemGap === undefined)
  const valid = photo && validPhotoCorners(points, photo.width, photo.height)
  const fourth = points.length === 3 ? { x: points[1].x + points[2].x - points[0].x, y: points[1].y + points[2].y - points[0].y } : undefined
  const edit = (base: Pick<ReferencePhoto, 'source' | 'width' | 'height'>, marks: PhotoPoint[] = []) => {
    setPhoto(base)
    setPoints(marks)
    setError('')
  }

  function mark(event: MouseEvent<SVGSVGElement>) {
    if (!photo || points.length >= 3) return
    const transform = event.currentTarget.getScreenCTM()
    if (!transform) return
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(transform.inverse())
    if (point.x >= 0 && point.x <= photo.width && point.y >= 0 && point.y <= photo.height) {
      setPoints(previous => [...previous, { x: point.x, y: point.y }])
    }
  }

  return <details ref={panel} className="mockup-reference">
    <summary>Foto própria · {VIEWS[view]}{active ? ' · em uso' : ''}</summary>
    <p>Escolha a foto desta vista, com as cores da peça configuradas no pedido. Use a peça fotografada de frente para a câmera nesta vista, com os cantos da área de aplicação marcados.</p>
    {isSleeve(view) && <p>O lado é o de quem veste. Fotografe a face externa da manga com a barra e a costura visíveis.</p>}
    {pending && <p>Preencha a largura, a altura e a distância à barra em Medidas de referência para calibrar esta manga.</p>}
    {stored && !active && <p>{stored.capture === capture ? 'A área mudou. Recalibre os pontos para voltar a usar a foto.' : 'A foto ficou reservada para o tamanho e as cores cadastradas. Importe uma foto da peça atual.'}</p>}
    <div className="mockup-inline">
      <input ref={input} type="file" hidden accept="image/jpeg,image/png,image/webp" aria-label="Arquivo da foto própria"
        onChange={event => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (!file) return
          setLoading(true)
          void loadReferencePhoto(file).then(base => edit(base), cause => setError(cause instanceof Error ? cause.message : 'Não foi possível abrir a foto.')).finally(() => setLoading(false))
        }} />
      <Button size="sm" variant="outline" disabled={loading || !!pending} onClick={() => input.current?.click()}>{loading ? 'Abrindo foto…' : 'Importar foto desta vista'}</Button>
      {stored && stored.capture === capture && <Button size="sm" variant="outline" disabled={loading || !!pending} onClick={() => edit(stored, active ? stored.corners : [])}>Recalibrar</Button>}
      {stored && <Button size="sm" variant="ghost" onClick={() => { setPhoto(undefined); setPoints([]); onSave(undefined) }}>Remover foto</Button>}
    </div>
    {error && <p role="alert">{error}</p>}
    {photo && <>
      <p role="status">Área de {area.w.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} × {area.h.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} cm. {points.length < 3
        ? `Marque: ${MARKS[points.length].toLowerCase()} como aparece na foto.`
        : valid ? 'Confira se o contorno coincide com a área marcada na peça.' : 'Os cantos precisam formar uma área dentro da foto. Revise a ordem e o quarto canto.'}</p>
      <svg viewBox={`0 0 ${photo.width} ${photo.height}`} className="mockup-reference-canvas" aria-label="Foto para marcar os cantos" onClick={mark}>
        <image href={photo.source} width={photo.width} height={photo.height} />
        {fourth && <polygon points={[points[0], points[1], fourth, points[2]].map(point => `${point.x},${point.y}`).join(' ')} fill="#00a5b5" fillOpacity=".2" stroke={valid ? '#007087' : '#a52222'} strokeWidth={Math.max(photo.width, photo.height) / 170} />}
        {points.map((point, index) => <g key={index}>
          <circle cx={point.x} cy={point.y} r={Math.max(photo.width, photo.height) / 100} fill="#063d51" stroke="#fff" strokeWidth={photo.width / 300} />
          <text x={point.x} y={point.y} dy=".35em" textAnchor="middle" fontSize={Math.max(photo.width, photo.height) / 80} fill="#fff">{index + 1}</text>
        </g>)}
      </svg>
      <div className="mockup-inline">
        <Button size="sm" disabled={!valid || !!pending} onClick={() => {
          if (!validPhotoCorners(points, photo.width, photo.height)) return
          onSave({ ...photo, corners: points, capture, reference: key })
          setPhoto(undefined)
          setPoints([])
          if (panel.current) panel.current.open = false
        }}>Usar foto calibrada</Button>
        <Button size="sm" variant="outline" disabled={!points.length} onClick={() => setPoints(previous => previous.slice(0, -1))}>Desfazer ponto</Button>
        <Button size="sm" variant="ghost" onClick={() => { setPhoto(undefined); setPoints([]) }}>Cancelar</Button>
      </div>
    </>}
  </details>
}
