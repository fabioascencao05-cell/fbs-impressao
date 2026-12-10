import { useId } from 'react'
import type { Draft } from './draft'
import { ArtworkEditor, ArtworkMarkers, ArtworkPaint, type ArtworkControls } from './ArtworkPreview'
import { GARMENTS, isSleeve, panelFor, PHOTO_HEIGHT, PHOTO_URL, PHOTO_WIDTH, sizeFor, VIEWS, type Rect, type View } from './garments'
import { photoPaths, projectionTransform, STUDIO_HEIGHT, STUDIO_WIDTH, studioPhotoScene, type PhotoAssets, type PhotoDetail, type PrintProjection } from './studioPhotos'

interface PreviewProps extends ArtworkControls {
  draft: Draft
  view: View
  modeled: boolean
  assets?: PhotoAssets
  detail?: PhotoDetail
  numbered?: boolean
}

function toneMatrix(hex: string) {
  // A neutral fabric photo retains the variation in its fibers, even in navy.
  const color = [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255)
  const rows = color.map(channel => {
    const slope = .34 + .78 * channel
    return `${slope * .2126} ${slope * .7152} ${slope * .0722} 0 ${channel - slope * .82}`
  })
  return rows.join(' ') + ' 0 0 0 1 0'
}

function Tint({ id, color }: { id: string; color: string }) {
  return <filter id={id} colorInterpolationFilters="sRGB">
    <feColorMatrix type="matrix" values={toneMatrix(color)} />
  </filter>
}

function InkLighting({ id, photo, frame, image }: { id: string; photo: string; frame: Rect; image: Rect }) {
  return <filter id={id} x={frame.x} y={frame.y} width={frame.w} height={frame.h}
    filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
    <feImage href={photo} x={image.x} y={image.y} width={image.w} height={image.h} preserveAspectRatio="none" result="fabric" />
    <feColorMatrix in="fabric" type="matrix" values=".18 .18 .18 0 .53 .18 .18 .18 0 .53 .18 .18 .18 0 .53 0 0 0 1 0" result="light" />
    <feComposite in="light" in2="SourceAlpha" operator="in" result="inkLight" />
    <feBlend in="SourceGraphic" in2="inkLight" mode="multiply" />
    <feComposite in2="SourceAlpha" operator="in" />
  </filter>
}

function SvgFrame({ id, frame, label, children }: { id: string; frame: Rect; label: string; children: React.ReactNode }) {
  return <svg xmlns="http://www.w3.org/2000/svg" viewBox={`${frame.x} ${frame.y} ${frame.w} ${frame.h}`}
    role="img" aria-label={label} className="fbs-garment-preview">
    <defs>
      <clipPath id={`${id}-viewport`}><rect x={frame.x} y={frame.y} width={frame.w} height={frame.h} /></clipPath>
    </defs>
    <g clipPath={`url(#${id}-viewport)`}>
      <rect x={frame.x} y={frame.y} width={frame.w} height={frame.h} fill="#f2f3f6" />
      {children}
    </g>
  </svg>
}

function labelFor(draft: Draft, view: View, detail?: PhotoDetail) {
  const label = detail === 'chest' ? 'Detalhe do peito' : detail === 'collar' ? 'Detalhe da gola' : VIEWS[view]
  return `${GARMENTS[draft.garment].label} · ${label}`
}

function studioPoint(projection: PrintProjection, draft: Draft, x: number, y: number) {
  const size = sizeFor(draft.sizes[draft.garment], projection.view)
  const dx = (x - size.w / 2) * projection.scale
  const dy = (y - size.h / 2) * projection.scale
  const angle = projection.angle * Math.PI / 180
  return { x: projection.x + dx * Math.cos(angle) - dy * Math.sin(angle), y: projection.y + dx * Math.sin(angle) + dy * Math.cos(angle) }
}

function StudioPreview({ draft, view, assets, detail, numbered, ...controls }: PreviewProps) {
  const id = useId().replace(/[^\w-]/g, '')
  const { garment, layers } = draft
  const colors = draft.colors[garment]
  const { panel, image, frame, active, other, face } = studioPhotoScene(draft, view, detail)
  const paths = photoPaths(draft, view)
  const photo = assets?.[paths.photo] ?? paths.photo
  const trim = paths.trim ? assets?.[paths.trim] ?? paths.trim : undefined
  const trimColor = draft.colors.polo.trim ?? colors.collar
  const garmentTransform = `translate(${image.x} ${image.y}) scale(${image.w / STUDIO_WIDTH} ${image.h / STUDIO_HEIGHT})`
  const parts = [
    { path: panel.left.mask, color: face === 'front' ? colors.right : colors.left },
    { path: panel.right.mask, color: face === 'front' ? colors.left : colors.right },
    { path: panel.collar, color: colors.collar },
  ].filter(part => part.color !== colors.body)
  const layerItems = layers.filter(layer => layer.view === view)
  const transform = projectionTransform(active, draft)
  const inkFilter = `url(#${id}-ink)`

  return <SvgFrame id={id} frame={frame} label={labelFor(draft, view, detail)}>
    <defs>
      <Tint id={`${id}-body`} color={colors.body} />
      {parts.map(({ path, color }, index) => <g key={path}>
        <clipPath id={`${id}-part-${index}`}><path d={path} /></clipPath>
        <Tint id={`${id}-tone-${index}`} color={color} />
      </g>)}
      {trim && <Tint id={`${id}-trim`} color={trimColor} />}
      <InkLighting id={`${id}-ink`} photo={photo} frame={frame} image={image} />
    </defs>
    <g transform={garmentTransform}>
      <image href={photo} width={STUDIO_WIDTH} height={STUDIO_HEIGHT} preserveAspectRatio="none" filter={`url(#${id}-body)`} />
      {parts.map(({ path }, index) => <g key={path} clipPath={`url(#${id}-part-${index})`}>
        <image href={photo} width={STUDIO_WIDTH} height={STUDIO_HEIGHT} preserveAspectRatio="none" filter={`url(#${id}-tone-${index})`} />
      </g>)}
      {trim && <image href={trim} width={STUDIO_WIDTH} height={STUDIO_HEIGHT} preserveAspectRatio="none" filter={`url(#${id}-trim)`} />}
    </g>
    {other.map(projection => <ArtworkPaint key={projection.view} layers={layers.filter(layer => layer.view === projection.view)}
      transform={projectionTransform(projection, draft)} inkFilter={inkFilter} />)}
    <ArtworkPaint layers={layerItems} transform={transform} inkFilter={inkFilter} />
    <ArtworkEditor {...controls} layerItems={layerItems} view={view} draft={draft} transform={transform} />
    {numbered && detail !== 'collar' && <ArtworkMarkers layers={layerItems} frame={frame} project={(x, y) => studioPoint(active, draft, x, y)} />}
  </SvgFrame>
}

function WornPreview({ draft, view, assets, numbered, ...controls }: PreviewProps) {
  const id = useId().replace(/[^\w-]/g, '')
  const { garment, layers } = draft
  const profile = draft.sizes[garment]
  const colors = draft.colors[garment]
  const face = view === 'back' ? 'back' : 'front'
  const front = face === 'front'
  const panel = panelFor(garment, face)
  const photo = assets?.[PHOTO_URL] ?? PHOTO_URL
  const image = { x: -GARMENTS[garment].column * PHOTO_WIDTH, y: front ? 0 : -PHOTO_HEIGHT, w: 1254, h: 1254 }
  const frame = { x: 0, y: 0, w: 418, h: 620 }
  const poloTrim = garment === 'polo' ? draft.colors.polo.trim ?? colors.collar : undefined
  const parts = [
    { path: panel.body, color: colors.body },
    { path: panel.screenLeft, color: front ? colors.right : colors.left },
    { path: panel.screenRight, color: front ? colors.left : colors.right },
    { path: panel.collar, color: colors.collar },
  ]
  const project = (box: Rect, currentView: View) => {
    const dimensions = sizeFor(profile, currentView)
    const scale = Math.min(box.w / dimensions.w, box.h / dimensions.h)
    return { x: box.x + (box.w - dimensions.w * scale) / 2, y: box.y + (box.h - dimensions.h * scale) / 2, scale }
  }
  const p = project(panel.area, view)
  const inkFilter = `url(#${id}-ink)`
  const layerItems = layers.filter(layer => layer.view === view)
  const transform = `translate(${p.x} ${p.y}) scale(${p.scale})`
  const sleeves = [
    { view: front ? 'right' : 'left', box: panel.leftSleeve },
    { view: front ? 'left' : 'right', box: panel.rightSleeve },
  ] as const

  return <SvgFrame id={id} frame={frame} label={labelFor(draft, view)}>
    <defs>
      {poloTrim && <>
        <Tint id={`${id}-polo-trim`} color={poloTrim} />
        <mask id={`${id}-polo-trim-mask`} maskUnits="userSpaceOnUse" x="0" y="0" width="418" height="620">
          <path d={front
            ? 'M34 237Q64 244 93 246 M331 246Q364 242 389 236 M146 66Q150 85 161 94 M274 67Q272 82 267 94'
            : 'M29 241Q60 251 95 253 M329 258Q365 254 393 246 M150 55Q219 58 274 56'}
            fill="none" stroke="#fff" strokeWidth="4" />
          {front && <g fill="#fff"><circle cx="200" cy="88" r="3.3" /><circle cx="212" cy="123" r="3.3" /></g>}
        </mask>
      </>}
      <InkLighting id={`${id}-ink`} photo={photo} frame={frame} image={image} />
      {parts.map(({ path, color }, index) => <g key={path}>
        <clipPath id={`${id}-part-${index}`}><path d={path} /></clipPath>
        <Tint id={`${id}-tone-${index}`} color={color} />
      </g>)}
    </defs>
    <image href={photo} x={image.x} y={image.y} width={image.w} height={image.h} />
    {parts.map(({ path }, index) => <g key={path} clipPath={`url(#${id}-part-${index})`}>
      <image href={photo} x={image.x} y={image.y} width={image.w} height={image.h} filter={`url(#${id}-tone-${index})`} />
    </g>)}
    {poloTrim && <image href={photo} x={image.x} y={image.y} width={image.w} height={image.h}
      mask={`url(#${id}-polo-trim-mask)`} filter={`url(#${id}-polo-trim)`} />}
    {sleeves.map(sleeve => {
      const area = project(sleeve.box, sleeve.view)
      return <ArtworkPaint key={sleeve.view} layers={layers.filter(layer => layer.view === sleeve.view)}
        transform={`translate(${area.x} ${area.y}) scale(${area.scale})`} inkFilter={inkFilter} />
    })}
    <ArtworkPaint layers={layerItems} transform={transform} inkFilter={inkFilter} />
    <ArtworkEditor {...controls} layerItems={layerItems} view={view} draft={draft} transform={transform} />
    {numbered && <ArtworkMarkers layers={layerItems} frame={frame} project={(x, y) => ({ x: p.x + x * p.scale, y: p.y + y * p.scale })} />}
  </SvgFrame>
}

export function GarmentPreview(props: PreviewProps) {
  return props.modeled && !props.detail && !isSleeve(props.view) ? <WornPreview {...props} /> : <StudioPreview {...props} />
}
