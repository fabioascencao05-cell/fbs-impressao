import { memo, useMemo } from 'react'
import type { PointerEvent } from 'react'
import { artUrl, layerBounds } from './artwork'
import type { Draft, Layer } from './draft'
import { POLO_PLACKET, sizeFor, type Rect, type View } from './garments'
import { paperSize, type PaperGuide } from './physicalScene'

export interface ArtworkControls {
  selected?: string
  guides?: boolean
  paper?: PaperGuide
  onPointerDown?: (event: PointerEvent<SVGElement>, layer: Layer, handle?: boolean) => void
}

const Artwork = memo(function Artwork({ layer }: { layer: Layer }) {
  const href = useMemo(() => artUrl(layer.artwork), [layer.artwork])
  return <image href={href} x={-layer.width / 2} y={-layer.width * layer.ratio / 2} width={layer.width} height={layer.width * layer.ratio} preserveAspectRatio="none" />
})

function layerTransform(layer: Layer) {
  return `translate(${layer.x} ${layer.y}) rotate(${layer.angle})`
}

export function ArtworkPaint({ layers, transform, inkFilter }: { layers: Layer[]; transform: string; inkFilter?: string }) {
  if (!layers.length) return null
  return <g filter={inkFilter} pointerEvents="none">
    <g transform={transform}>
      {layers.map(layer => <g key={layer.id} transform={layerTransform(layer)}><Artwork layer={layer} /></g>)}
    </g>
  </g>
}

export function ArtworkEditor({ layerItems, view, draft, transform, selected, guides, paper, onPointerDown }: ArtworkControls & {
  layerItems: Layer[]; view: View; draft: Draft; transform: string
}) {
  const size = sizeFor(draft.sizes[draft.garment], view)
  const sheet = paper ? paperSize(paper) : undefined
  const target = layerItems.find(layer => layer.id === selected)
  const sheetX = (target?.x ?? size.w / 2) - (sheet?.w ?? 0) / 2
  const sheetY = (target?.y ?? size.h / 2) - (sheet?.h ?? 0) / 2
  return <g transform={transform} data-print-area={view}>
    {guides && sheet && paper && <g data-paper={paper.format} data-width-cm={sheet.w} data-height-cm={sheet.h} pointerEvents="none">
      <rect x={sheetX} y={sheetY} width={sheet.w} height={sheet.h} fill="#fff" fillOpacity=".12" stroke="#0784bc" strokeWidth=".16" strokeDasharray=".7 .35" />
      <text x={sheetX + .5} y={sheetY + 1.1} fill="#00608e" stroke="#fff" strokeWidth=".07" paintOrder="stroke" fontSize=".9" fontFamily="sans-serif">{paper.format} · {sheet.w} × {sheet.h} cm</text>
    </g>}
    {guides && <g fill="none" stroke="#747988" strokeWidth=".17" opacity=".8" strokeDasharray=".6 .6" pointerEvents="none">
      <rect x="0" y="0" width={size.w} height={size.h} rx=".35" />
      <path d={`M${size.w / 2} 0 V${size.h}`} />
      {draft.garment === 'polo' && view === 'front' &&
        <rect x={size.w * POLO_PLACKET.left} y="0" width={size.w * (POLO_PLACKET.right - POLO_PLACKET.left)} height={size.h * POLO_PLACKET.depth} stroke="#a84a0d" />}
    </g>}
    {onPointerDown && layerItems.map(layer => {
      const height = layer.width * layer.ratio
      const active = selected === layer.id
      const handle = Math.min(1.05, size.w / 18)
      return <g key={layer.id} transform={layerTransform(layer)}>
        <rect data-layer={layer.id} x={-layer.width / 2} y={-height / 2} width={layer.width} height={height}
          fill="transparent" stroke={active ? '#ce830c' : 'none'} strokeWidth=".22"
          className="cursor-move" onPointerDown={event => onPointerDown(event, layer)} />
        {active && <circle cx={layer.width / 2} cy={height / 2} r={handle} fill="#ffbd28" stroke="#6a4500" strokeWidth=".2"
          className="cursor-nwse-resize" onPointerDown={event => onPointerDown(event, layer, true)} />}
      </g>
    })}
  </g>
}

export function ArtworkMarkers({ layers, project, frame }: {
  layers: Layer[]; project: (x: number, y: number) => { x: number; y: number }; frame: Rect
}) {
  const r = Math.min(frame.w, frame.h) * .024
  return <g aria-hidden="true" pointerEvents="none">
    {layers.map((layer, index) => {
      const bounds = layerBounds(layer)
      const at = project(bounds.x, bounds.y)
      const x = Math.min(frame.x + frame.w - r * 1.2, Math.max(frame.x + r * 1.2, at.x - r * 1.15))
      const y = Math.min(frame.y + frame.h - r * 1.2, Math.max(frame.y + r * 1.2, at.y - r * .9))
      return <g key={layer.id}>
        <line x1={x} y1={y} x2={at.x} y2={at.y} stroke="#ec9d26" strokeWidth={r * .15} />
        <circle cx={x} cy={y} r={r} fill="#182137" stroke="#fff" strokeWidth={r * .1} />
        <text x={x} y={y + r * .36} fill="#fff" fontSize={r * .99} fontWeight="700" textAnchor="middle" fontFamily="sans-serif">{index + 1}</text>
      </g>
    })}
  </g>
}
