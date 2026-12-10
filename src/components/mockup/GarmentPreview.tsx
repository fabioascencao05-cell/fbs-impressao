import { memo, useId, useMemo } from 'react'
import type { PointerEvent } from 'react'
import { artUrl } from './artwork'
import type { Draft, Layer } from './draft'
import { GARMENTS, isSleeve, panelFor, PHOTO_HEIGHT, PHOTO_URL, PHOTO_WIDTH, sizeFor, TEMPLATE_MEASURES, VIEWS, type Rect, type View } from './garments'

const SLEEVE = 'M85 194 Q208 171 324 226 L354 416 Q229 483 62 439Z'
const SLEEVE_AREA: Rect = { x: 94, y: 228, w: 219, h: 188 }

function colorMatrix(hex: string) {
  const colors = [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255)
  return colors.map(color => `${color * 0.2126} ${color * 0.7152} ${color * 0.0722} 0 ${0.055 * (1 - color)}`).join(' ') + ' 0 0 0 1 0'
}

const Art = memo(function Art({ layer }: { layer: Layer }) {
  const href = useMemo(() => artUrl(layer.artwork), [layer.artwork])
  return <image href={href} x={-layer.width / 2} y={-layer.width * layer.ratio / 2} width={layer.width} height={layer.width * layer.ratio} preserveAspectRatio="none" />
})

interface Props {
  draft: Draft
  view: View
  modeled: boolean
  photo?: string
  selected?: string
  guides?: boolean
  onPointerDown?: (event: PointerEvent<SVGElement>, layer: Layer, handle?: boolean) => void
}

export function GarmentPreview({ draft, view, modeled, photo = PHOTO_URL, selected, guides, onPointerDown }: Props) {
  const id = useId().replace(/[^\w-]/g, '')
  const { garment, layers } = draft
  const colors = draft.colors[garment]
  const size = sizeFor(draft.sizes[garment], view)
  const sleeve = isSleeve(view)
  const panel = panelFor(garment, sleeve ? 'front' : view)
  const area = sleeve ? SLEEVE_AREA : panel.area
  const front = view === 'front'
  const inPhoto = modeled && !sleeve
  const sections = sleeve ? [{ path: SLEEVE, color: colors[view] }] : [
    { path: panel.body, color: colors.body },
    { path: panel.screenLeft, color: front ? colors.right : colors.left },
    { path: panel.screenRight, color: front ? colors.left : colors.right },
    { path: panel.collar, color: colors.collar },
  ]
  const photoOffset = { x: -GARMENTS[garment].column * PHOTO_WIDTH, y: front ? 0 : -PHOTO_HEIGHT }
  const project = (box: Rect, face: View, calibratedScale?: number) => {
    const dimensions = sizeFor(draft.sizes[garment], face)
    const scale = calibratedScale ?? Math.min(box.w / dimensions.w, box.h / dimensions.h)
    return { x: box.x + (box.w - dimensions.w * scale) / 2, y: box.y + (box.h - dimensions.h * scale) / 2, scale }
  }
  const reference = TEMPLATE_MEASURES[garment]
  const actual = draft.sizes[garment]
  // The same centimeters-to-pixels scale applies to garment and art.
  const flatPixelsPerCm = 6
  const sx = sleeve ? actual.sleeve / reference.sleeve : actual.width * flatPixelsPerCm / panel.bodyPixels.width
  const sy = sleeve ? sx : actual.height * flatPixelsPerCm / panel.bodyPixels.height
  const shape = inPhoto ? undefined : `translate(209 52) scale(${sx} ${sy}) translate(-209 -52)`
  function flatBox(box: Rect): Rect {
    return inPhoto ? box : { x: 209 + (box.x - 209) * sx, y: 52 + (box.y - 52) * sy, w: box.w * sx, h: box.h * sy }
  }
  const projection = project(flatBox(area), view, !inPhoto && !sleeve ? flatPixelsPerCm : undefined)
  const otherSleeves = sleeve ? [] : [
    { face: front ? 'right' : 'left', area: panel.leftSleeve },
    { face: front ? 'left' : 'right', area: panel.rightSleeve },
  ] as const

  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox={inPhoto ? '0 0 418 620' : sleeve ? `${209 - 194 * sx} ${52 + 98 * sy} ${388 * sx} ${360 * sy}` : `${209 - 209 * sx} ${52 - 30 * sy} ${418 * sx} ${529 * sy}`}
      role="img" aria-label={`${GARMENTS[garment].label} · ${VIEWS[view]}`} className="fbs-garment-preview">
      <defs>
        <clipPath id={`${id}-photo`}><rect width={418} height={620} /></clipPath>
        {inPhoto && <filter id={`${id}-ink`} x="0" y="0" width="418" height="620" filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
          <feImage href={photo} x={photoOffset.x} y={photoOffset.y} width={1254} height={1254} result="fabricPhoto" />
          <feColorMatrix in="fabricPhoto" type="matrix" values=".16 .16 .16 0 .51 .16 .16 .16 0 .51 .16 .16 .16 0 .51 0 0 0 1 0" result="light" />
          <feComposite in="light" in2="SourceAlpha" operator="in" result="inkLight" />
          <feBlend in="SourceGraphic" in2="inkLight" mode="multiply" />
        </filter>}
        <linearGradient id={`${id}-fabric`} x1="0%" x2="100%" y1="0%" y2="25%">
          <stop stopColor="#09090b" stopOpacity=".16" />
          <stop offset=".47" stopColor="#fff" stopOpacity=".08" />
          <stop offset="1" stopColor="#09090b" stopOpacity=".13" />
        </linearGradient>
        {sections.map(({ path, color }, index) => <g key={index}>
          <clipPath id={`${id}-part-${index}`}><path d={path} /></clipPath>
          <filter id={`${id}-color-${index}`} colorInterpolationFilters="sRGB">
            <feColorMatrix type="matrix" values={colorMatrix(color)} />
          </filter>
        </g>)}
      </defs>
      <rect x="-2000" y="-2000" width="4000" height="4000" fill="#eef0f3" />
      {inPhoto && <image href={photo} x={photoOffset.x} y={photoOffset.y} width={1254} height={1254} clipPath={`url(#${id}-photo)`} />}
      {sections.map(({ path, color }, index) => inPhoto
        ? <g key={index} clipPath={`url(#${id}-part-${index})`}>
            <image href={photo} x={photoOffset.x} y={photoOffset.y} width={1254} height={1254} filter={`url(#${id}-color-${index})`} />
          </g>
        : <g key={index} transform={shape} stroke="#141821" strokeOpacity=".22" strokeWidth="1.1">
            <path d={path} fill={color} />
            <path d={path} fill={`url(#${id}-fabric)`} stroke="none" />
          </g>)}
      {!inPhoto && !sleeve && <path transform={shape} d={`M${area.x - 12} ${area.y + area.h} Q209 ${area.y + area.h + 15} ${area.x + area.w + 12} ${area.y + area.h}`} fill="none" stroke="#202229" strokeOpacity=".17" />}
      {otherSleeves.map(entry => {
        const p = project(flatBox(entry.area), entry.face)
        return <g key={entry.face} transform={`translate(${p.x} ${p.y}) scale(${p.scale})`} pointerEvents="none">
          {layers.filter(layer => layer.view === entry.face).map(layer =>
            <g key={layer.id} transform={`translate(${layer.x} ${layer.y}) rotate(${layer.angle})`}><Art layer={layer} /></g>)}
        </g>
      })}
      <g filter={inPhoto && !guides ? `url(#${id}-ink)` : undefined}><g transform={`translate(${projection.x} ${projection.y}) scale(${projection.scale})`} data-print-area={view}>
        {guides && <g data-editor="" fill="none" stroke="#71717a" opacity=".7" strokeWidth=".16" strokeDasharray=".65 .65" pointerEvents="none">
          <rect x="0" y="0" width={size.w} height={size.h} rx=".4" />
          <path d={`M${size.w / 2},0 V${size.h}`} />
          {draft.garment === 'polo' && front && <rect x={size.w * .44} y="0" width={size.w * .13} height={size.h * .16} stroke="#a84a0d" />}
        </g>}
        {layers.filter(layer => layer.view === view).map(layer => {
          const height = layer.width * layer.ratio
          const active = selected === layer.id && guides
          return <g key={layer.id} transform={`translate(${layer.x} ${layer.y}) rotate(${layer.angle})`}>
            <g style={inPhoto ? { opacity: .96 } : undefined}><Art layer={layer} /></g>
            {onPointerDown && <rect data-editor="" data-layer={layer.id} x={-layer.width / 2} y={-height / 2} width={layer.width} height={height}
              fill="transparent" stroke={active ? '#b76d00' : 'none'} strokeWidth=".24" className="cursor-move" onPointerDown={event => onPointerDown(event, layer)} />}
            {active && onPointerDown && <circle data-editor="" cx={layer.width / 2} cy={height / 2} r={Math.min(1.1, size.w / 20)} fill="#ffbd28" stroke="#6a4500" strokeWidth=".2"
              className="cursor-nwse-resize" onPointerDown={event => onPointerDown(event, layer, true)} />}
          </g>
        })}
      </g></g>
    </svg>
  )
}
