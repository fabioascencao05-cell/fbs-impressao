import { useId } from 'react'
import type { Draft, Layer } from './draft'
import { layerBounds } from './artwork'
import { expandFrame } from './proofLayout'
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
  aspect?: number
}

function toneMatrix(hex: string) {
  // A neutral fabric photo retains the variation in its fibers, even in navy.
  const color = [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255)
  const rows = color.map(channel => {
    const slope = .23 + .31 * channel
    const referenceLight = .9 - .075 * channel
    return `${slope * .2126} ${slope * .7152} ${slope * .0722} 0 ${channel * .93 - slope * referenceLight}`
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
    <feGaussianBlur in="fabric" stdDeviation="1.1" result="folds" />
    <feColorMatrix in="folds" type="matrix" values=".43 .43 .43 0 -.54 .31 .31 .31 0 -.25 0 0 0 0 .5 0 0 0 0 1" result="surface" />
    <feDisplacementMap in="SourceGraphic" in2="surface" scale="6" xChannelSelector="R" yChannelSelector="G" result="warped" />
    <feColorMatrix in="fabric" type="matrix" values=".14 .14 .14 0 .61 .14 .14 .14 0 .61 .14 .14 .14 0 .61 0 0 0 1 0" result="light" />
    <feComposite in="light" in2="warped" operator="in" result="inkLight" />
    <feBlend in="warped" in2="inkLight" mode="multiply" result="shaded" />
    <feColorMatrix in="fabric" type="matrix" values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 .05 .05 .05 0 -.10" result="sheen" />
    <feComposite in="sheen" in2="warped" operator="in" result="inkSheen" />
    <feComposite in="inkSheen" in2="shaded" operator="over" result="surfaceInk" />
    <feComposite in="surfaceInk" in2="warped" operator="in" />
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
  const label = detail === 'chest' ? 'Detalhe do peito' : detail === 'collar' ? 'Detalhe da gola' : typeof detail === 'object' ? detail.label : VIEWS[view]
  return `${GARMENTS[draft.garment].label} · ${label}`
}

function studioPoint(projection: PrintProjection, draft: Draft, x: number, y: number) {
  const size = sizeFor(draft.sizes[draft.garment], projection.view)
  const dx = (x - size.w / 2) * projection.scale
  const dy = (y - size.h / 2) * projection.scale
  const angle = projection.angle * Math.PI / 180
  return { x: projection.x + dx * Math.cos(angle) - dy * Math.sin(angle), y: projection.y + dx * Math.sin(angle) + dy * Math.cos(angle) }
}

function projectedLayers(draft: Draft, view: View, rear: boolean) {
  const layers = draft.layers.filter(layer => layer.view === view)
  if (!rear || !isSleeve(view)) return layers
  const width = sizeFor(draft.sizes[draft.garment], view).w
  // The same outside edge appears on opposite screen sides as the garment turns.
  return layers.map((layer): Layer => ({ ...layer, x: width - layer.x, angle: -layer.angle }))
}

function StudioPreview({ draft, view, assets, detail, numbered, aspect, ...controls }: PreviewProps) {
  const id = useId().replace(/[^\w-]/g, '')
  const { garment, layers } = draft
  const colors = draft.colors[garment]
  const { panel, image, frame, active, other, face } = studioPhotoScene(draft, view, detail, aspect)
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
      {trim && <>
        <Tint id={`${id}-trim`} color={trimColor} />
        <Tint id={`${id}-cuffs`} color={draft.colors.polo.cuffs ?? trimColor} />
        <Tint id={`${id}-buttons`} color={draft.colors.polo.buttons ?? trimColor} />
        <clipPath id={`${id}-endbands`}><path d={panel.left.mask} /><path d={panel.right.mask} /></clipPath>
        <clipPath id={`${id}-button-band`}><rect x={panel.body.x + panel.body.w / 2 - 18} y="105" width="36" height="115" /></clipPath>
      </>}
      <mask id={`${id}-fabric`} maskUnits="userSpaceOnUse" x={image.x} y={image.y} width={image.w} height={image.h} style={{ maskType: 'alpha' }}>
        <image href={photo} x={image.x} y={image.y} width={image.w} height={image.h} preserveAspectRatio="none" />
      </mask>
      <clipPath id={`${id}-rear-visibility`}><rect x={image.x} y={image.y} width={image.w * .085} height={image.h} /><rect x={image.x + image.w * .915} y={image.y} width={image.w * .085} height={image.h} /></clipPath>
      <clipPath id={`${id}-ink-left`}><path d={panel.left.mask} transform={garmentTransform} /></clipPath>
      <clipPath id={`${id}-ink-right`}><path d={panel.right.mask} transform={garmentTransform} /></clipPath>
      <InkLighting id={`${id}-ink`} photo={photo} frame={frame} image={image} />
    </defs>
    <g transform={garmentTransform}>
      <image href={photo} width={STUDIO_WIDTH} height={STUDIO_HEIGHT} preserveAspectRatio="none" filter={`url(#${id}-body)`} />
      {parts.map(({ path }, index) => <g key={path} clipPath={`url(#${id}-part-${index})`}>
        <image href={photo} width={STUDIO_WIDTH} height={STUDIO_HEIGHT} preserveAspectRatio="none" filter={`url(#${id}-tone-${index})`} />
      </g>)}
      {trim && <image href={trim} width={STUDIO_WIDTH} height={STUDIO_HEIGHT} preserveAspectRatio="none" filter={`url(#${id}-trim)`} />}
      {trim && <g clipPath={`url(#${id}-endbands)`}><image href={trim} width={STUDIO_WIDTH} height={STUDIO_HEIGHT} preserveAspectRatio="none" filter={`url(#${id}-cuffs)`} /></g>}
      {trim && face === 'front' && <g clipPath={`url(#${id}-button-band)`}><image href={trim} width={STUDIO_WIDTH} height={STUDIO_HEIGHT} preserveAspectRatio="none" filter={`url(#${id}-buttons)`} /></g>}
    </g>
    <g mask={`url(#${id}-fabric)`}>
      {[...other, active].map(projection => <g key={projection.view} clipPath={isSleeve(projection.view) ? `url(#${id}-ink-${(projection.view === 'left') === (face === 'back') ? 'left' : 'right'})` : undefined}><g clipPath={face === 'back' && isSleeve(projection.view) ? `url(#${id}-rear-visibility)` : undefined}><ArtworkPaint layers={projectedLayers(draft, projection.view, face === 'back')}
        transform={projectionTransform(projection, draft)} inkFilter={inkFilter} />
      </g></g>)}
    </g>
    <ArtworkEditor {...controls} layerItems={layerItems} view={view} draft={draft} transform={transform} />
    {numbered && detail !== 'collar' && <ArtworkMarkers layers={layerItems} frame={frame} project={(x, y) => studioPoint(active, draft, x, y)} />}
  </SvgFrame>
}

function WornPreview({ draft, view, assets, numbered, detail, aspect, ...controls }: PreviewProps) {
  const id = useId().replace(/[^\w-]/g, '')
  const { garment, layers } = draft
  const profile = draft.sizes[garment]
  const colors = draft.colors[garment]
  const face = view === 'back' ? 'back' : 'front'
  const front = face === 'front'
  const panel = panelFor(garment, face)
  const photo = assets?.[PHOTO_URL] ?? PHOTO_URL
  const image = { x: -GARMENTS[garment].column * PHOTO_WIDTH, y: front ? 0 : -PHOTO_HEIGHT, w: 1254, h: 1254 }
  let frame = aspect ? { x: 0, y: 9, w: 418, h: garment === 'baby' ? 490 : 554 } : { x: 0, y: 0, w: 418, h: 620 }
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
  const sleeves = [
    { view: front ? 'right' : 'left', box: panel.leftSleeve, mask: panel.screenLeft, angle: 13 },
    { view: front ? 'left' : 'right', box: panel.rightSleeve, mask: panel.screenRight, angle: -13 },
  ] as const
  const sleeve = sleeves.find(part => part.view === view)
  const p = project(sleeve?.box ?? panel.area, view)
  const sleeveTransform = (part: typeof sleeves[number]) => {
    const box = part.box
    const pos = project(box, part.view)
    const x = box.x + box.w / 2
    const y = box.y + box.h / 2
    return `rotate(${part.angle} ${x} ${y}) translate(${pos.x} ${pos.y}) scale(${pos.scale})`
  }
  if (sleeve) {
    const { x, y, w, h } = sleeve.box
    frame = { x: x - 26, y: y - 33, w: w + 52, h: h + 72 }
  } else if (detail === 'collar') {
    frame = { x: 116, y: 24, w: 186, h: 172 }
  } else if (detail) {
    const bounds = layers.filter(layer => layer.view === 'front' && (typeof detail !== 'object' || layer.id === detail.layerId)).map(layerBounds)
    if (bounds.length) {
      const x = Math.max(0, p.x + p.scale * Math.min(...bounds.map(box => box.x)) - 23)
      const y = Math.max(0, p.y + p.scale * Math.min(...bounds.map(box => box.y)) - 23)
      const right = Math.min(418, p.x + p.scale * Math.max(...bounds.map(box => box.x + box.w)) + 23)
      const bottom = Math.min(620, p.y + p.scale * Math.max(...bounds.map(box => box.y + box.h)) + 23)
      if (right - x > 18 && bottom - y > 18) frame = { x, y, w: right - x, h: bottom - y }
    }
  }
  frame = expandFrame(frame, aspect)
  const inkFilter = `url(#${id}-ink)`
  const layerItems = layers.filter(layer => layer.view === view)
  const transform = sleeve ? sleeveTransform(sleeve) : `translate(${p.x} ${p.y}) scale(${p.scale})`
  const torso = project(panel.area, face)
  const torsoTransform = `translate(${torso.x} ${torso.y}) scale(${torso.scale})`

  return <SvgFrame id={id} frame={frame} label={labelFor(draft, view, detail)}>
    <defs>
      {poloTrim && <>
        <Tint id={`${id}-polo-trim`} color={poloTrim} />
        <Tint id={`${id}-polo-cuffs`} color={draft.colors.polo.cuffs ?? poloTrim} />
        <Tint id={`${id}-polo-buttons`} color={draft.colors.polo.buttons ?? poloTrim} />
        <clipPath id={`${id}-finishes-fabric`}><path d={panel.body} /><path d={panel.collar} /><path d={panel.screenLeft} /><path d={panel.screenRight} /></clipPath>
        <mask id={`${id}-polo-trim-mask`} maskUnits="userSpaceOnUse" x="0" y="0" width="418" height="620">
          <path d={front ? 'M146 66Q150 85 161 94 M274 67Q272 82 267 94' : 'M150 55Q219 58 274 56'}
            fill="none" stroke="#fff" strokeWidth="4" />
        </mask>
        <mask id={`${id}-polo-cuffs-mask`} maskUnits="userSpaceOnUse" x="0" y="0" width="418" height="620">
          <path d={front ? 'M34 237Q64 244 93 246 M331 246Q364 242 389 236' : 'M29 241Q60 251 95 253 M329 258Q365 254 393 246'}
            fill="none" stroke="#fff" strokeWidth="4" />
        </mask>
        {front && <mask id={`${id}-polo-buttons-mask`} maskUnits="userSpaceOnUse" x="0" y="0" width="418" height="620">
          <g fill="#fff"><circle cx="200" cy="88" r="3.3" /><circle cx="212" cy="123" r="3.3" /></g>
        </mask>}
      </>}
      <InkLighting id={`${id}-ink`} photo={photo} frame={frame} image={image} />
      {parts.map(({ path, color }, index) => <g key={path}>
        <clipPath id={`${id}-part-${index}`}><path d={path} /></clipPath>
        <Tint id={`${id}-tone-${index}`} color={color} />
      </g>)}
    </defs>
    <clipPath id={`${id}-photo-cell`}><rect x="0" y="0" width={PHOTO_WIDTH} height={PHOTO_HEIGHT} /></clipPath>
    <image href={photo} x={image.x} y={image.y} width={image.w} height={image.h} clipPath={`url(#${id}-photo-cell)`} />
    {parts.map(({ path }, index) => <g key={path} clipPath={`url(#${id}-part-${index})`}>
      <image href={photo} x={image.x} y={image.y} width={image.w} height={image.h} filter={`url(#${id}-tone-${index})`} />
    </g>)}
    {poloTrim && <g clipPath={`url(#${id}-finishes-fabric)`}>
      {(front ? ['trim', 'cuffs', 'buttons'] : ['trim', 'cuffs']).map(part =>
        <image key={part} href={photo} x={image.x} y={image.y} width={image.w} height={image.h}
          mask={`url(#${id}-polo-${part}-mask)`} filter={`url(#${id}-polo-${part})`} />)}
    </g>}
    <clipPath id={`${id}-rear-sides`}><rect x="0" y="0" width="58" height="620" /><rect x="360" y="0" width="58" height="620" /></clipPath>
    {sleeves.map(part => <g key={part.view} clipPath={`url(#${id}-sleeve-${part.view})`}>
      <clipPath id={`${id}-sleeve-${part.view}`}><path d={part.mask} /></clipPath>
      <g clipPath={front ? undefined : `url(#${id}-rear-sides)`}><ArtworkPaint layers={projectedLayers(draft, part.view, !front)} transform={sleeveTransform(part)} inkFilter={inkFilter} /></g>
    </g>)}
    <g clipPath={`url(#${id}-torso)`}>
      <clipPath id={`${id}-torso`}><path d={panel.body} /></clipPath>
      <ArtworkPaint layers={layers.filter(layer => layer.view === face)} transform={torsoTransform} inkFilter={inkFilter} />
    </g>
    <ArtworkEditor {...controls} layerItems={layerItems} view={view} draft={draft} transform={transform} />
    {numbered && <ArtworkMarkers layers={layerItems} frame={frame} project={(x, y) => ({ x: p.x + x * p.scale, y: p.y + y * p.scale })} />}
  </SvgFrame>
}

export function GarmentPreview(props: PreviewProps) {
  return props.modeled ? <WornPreview {...props} /> : <StudioPreview {...props} />
}
