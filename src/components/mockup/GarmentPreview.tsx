import { BASIC_PHOTO, basicPhoto } from './basicPhoto'
import { useEffect, useId, useState } from 'react'
import { presentationBackground, prepareModelPhoto } from './presentation'
import { photoProjection, referencePhotoFor, type ReferencePhoto } from './referencePhoto'
import { sleeveColorAssets, sleeveColors, sleeveToneKey } from './sleeveAssets'
import type { Draft, Layer } from './draft'
import { layerBounds } from './artwork'
import { expandFrame } from './proofLayout'
import { wornTorsoProjection, wornBody, sleevePhotoPath, frameWithPaper, guideCenter } from './physicalScene'
import { ArtworkEditor, ArtworkMarkers, ArtworkPaint, type ArtworkControls } from './ArtworkPreview'
import { GARMENTS, isSleeve, panelFor, PHOTO_HEIGHT, PHOTO_URL, PHOTO_WIDTH, sizeFor, sleeveMeasurements, VIEWS, type Rect, type View } from './garments'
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

function SideSleevePreview({ draft, view, assets, detail, aspect, numbered, ...controls }: PreviewProps) {
  const id = useId().replace(/[^\w-]/g, '')
  const polo = draft.garment === 'polo'
  const colors = draft.colors[draft.garment]
  const side = view === 'right' ? 'right' : 'left'
  const path = sleevePhotoPath(draft)
  const photo = assets?.[path] ?? path
  const [localAssets, setLocalAssets] = useState<PhotoAssets>({})
  const [photoError, setPhotoError] = useState(false)
  const colorKey = sleeveColors(draft).join(',')
  useEffect(() => {
    if (assets) return
    let alive = true
    setPhotoError(false)
    sleeveColorAssets(path, colorKey.split(',')).then(value => { if (alive) setLocalAssets(value) }, () => { if (alive) setPhotoError(true) })
    return () => { alive = false }
  }, [assets, path, colorKey])
  const toned = (color: string) => assets?.[sleeveToneKey(path, color)] ?? localAssets[sleeveToneKey(path, color)] ?? photo
  const measures = draft.sizes[draft.garment]
  const size = sizeFor(measures, view)
  const scale = 820 / measures.sleeve
  const center = side === 'left' ? 450 : 550
  const x = center - size.w * scale / 2
  const y = 845 - (sleeveMeasurements(measures, side).hemGap ?? 1.5) * scale - size.h * scale
  const transform = `translate(${x} ${y}) scale(${scale})`
  const target = typeof detail === 'object' && draft.layers.find(l => l.view === view && l.id === detail.layerId)
  const bounds = target && layerBounds(target)
  const crop = bounds ? { x: x + bounds.x * scale - 40, y: y + bounds.y * scale - 40,
    w: bounds.w * scale + 80, h: bounds.h * scale + 80 } : { x: 60, y: 90, w: 880, h: 885 }
  const frame = frameWithPaper(expandFrame(crop, aspect), controls.paper, controls.guides, guideCenter(measures, view), (px, py) => ({ x: x + px * scale, y: y + py * scale }))
  const image = { x: 0, y: 0, w: 1000, h: 1000 }
  const sleeveMask = polo ? 'M0 0H520Q810 110 810 370Q800 610 698 868L690 972H0Z' : 'M0 0H515Q802 55 795 410Q774 608 782 960H0Z'
  const cuff = 'M110 848Q420 777 700 858L686 964Q425 917 125 969Z'
  const mirrored = side === 'right' ? 'translate(1000 0) scale(-1 1)' : undefined
  const layers = draft.layers.filter(layer => layer.view === view)
  return <SvgFrame id={id} frame={frame} background={presentationBackground(draft)} label={`${VIEWS[view]} · vista lateral externa`}>
    <defs>
      <clipPath id={`${id}-sleeve-mask`}><path d={sleeveMask} /></clipPath>
      <clipPath id={`${id}-cuff-mask`}><path d={cuff} /></clipPath>
      <clipPath id={`${id}-piping-mask`}><path d="M119 908Q417 836 690 911" fill="none" stroke="#fff" strokeWidth="10" /></clipPath>
      <clipPath id={`${id}-print-mask`}><path d={polo ? 'M165 330Q260 183 640 195Q785 355 710 782Q431 735 145 805Z' : 'M145 260Q250 88 650 150Q765 250 765 830Q445 805 115 845Z'} transform={mirrored} /></clipPath>
      <InkLighting id={`${id}-ink`} photo={photo} frame={frame} image={image} />
    </defs>
    <g transform={mirrored}>
      <image href={toned(colors.body)} width="1000" height="1000" />
      <g clipPath={`url(#${id}-sleeve-mask)`}><image href={toned(colors[side])} width="1000" height="1000" /></g>
      {polo && <>
        <g clipPath={`url(#${id}-cuff-mask)`}><image href={toned(draft.colors.polo.cuffs ?? draft.colors.polo.trim ?? colors.collar)} width="1000" height="1000" /></g>
        <g clipPath={`url(#${id}-piping-mask)`}><image href={toned(draft.colors.polo.trim ?? colors.collar)} width="1000" height="1000" /></g>
      </>}
    </g>
    <g clipPath={`url(#${id}-print-mask)`}><ArtworkPaint layers={layers} transform={transform} inkFilter={`url(#${id}-ink)`} /></g>
    {photoError && <text x="150" y="70" fontSize="24" fill="#b42318">Falha ao carregar a cor. Reabra esta vista.</text>}
    <ArtworkEditor {...controls} layerItems={layers} view={view} draft={draft} transform={transform} />
    {numbered && <ArtworkMarkers layers={layers} frame={frame} project={(px, py) => ({ x: x + px * scale, y: y + py * scale })} />}
  </SvgFrame>
}

function toneMatrix(hex: string) {
  // A neutral fabric photo retains the variation in its fibers, even in navy.
  const color = [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255)
  const rows = color.map(channel => {
    const slope = .20 + .76 * channel
    const referenceLight = .86
    return `${slope * .2126} ${slope * .7152} ${slope * .0722} 0 ${channel * .97 - slope * referenceLight}`
  })
  return rows.join(' ') + ' 0 0 0 1 0'
}

function Tint({ id, color }: { id: string; color: string }) {
  return <filter id={id} colorInterpolationFilters="sRGB">
    <feColorMatrix in="SourceGraphic" type="matrix" values={toneMatrix(color)} />
  </filter>
}

function InkLighting({ id, photo, frame, image, dyed = false }: { dyed?: boolean; id: string; photo: string; frame: Rect; image: Rect }) {
  return <filter id={id} x={frame.x} y={frame.y} width={frame.w} height={frame.h}
    filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
    <feImage href={photo} x={image.x} y={image.y} width={image.w} height={image.h} preserveAspectRatio="none" result="fabric" />
    <feGaussianBlur in="fabric" stdDeviation="1.25" result="folds" />
    <feColorMatrix in="folds" type="matrix" values=".43 .43 .43 0 -.54 .31 .31 .31 0 -.25 0 0 0 0 .5 0 0 0 0 1" result="surface" />
    <feDisplacementMap in="SourceGraphic" in2="surface" scale={dyed ? 3 : 7} xChannelSelector="R" yChannelSelector="G" result="warped" />
    <feColorMatrix in="fabric" type="matrix" values={dyed ? '.035 .035 .035 0 .92 .035 .035 .035 0 .92 .035 .035 .035 0 .92 0 0 0 1 0' : '.23 .23 .23 0 .38 .23 .23 .23 0 .38 .23 .23 .23 0 .38 0 0 0 1 0'} result="light" />
    <feComposite in="light" in2="warped" operator="in" result="inkLight" />
    <feBlend in="warped" in2="inkLight" mode="multiply" result="shaded" />
    <feColorMatrix in="fabric" type="matrix" values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 .05 .05 .05 0 -.10" result="sheen" />
    <feComposite in="sheen" in2="warped" operator="in" result="inkSheen" />
    <feComposite in="inkSheen" in2="shaded" operator="over" result="surfaceInk" />
    <feComposite in="surfaceInk" in2="warped" operator="in" />
  </filter>
}

function SvgFrame({ id, frame, label, background, children }: { id: string; frame: Rect; label: string; background: string; children: React.ReactNode }) {
  return <svg xmlns="http://www.w3.org/2000/svg" viewBox={`${frame.x} ${frame.y} ${frame.w} ${frame.h}`}
    role="img" aria-label={label} className="fbs-garment-preview">
    <defs>
      <clipPath id={`${id}-viewport`}><rect x={frame.x} y={frame.y} width={frame.w} height={frame.h} /></clipPath>
    </defs>
    <g clipPath={`url(#${id}-viewport)`}>
      <rect x={frame.x} y={frame.y} width={frame.w} height={frame.h} fill={background === 'transparent' ? 'none' : background} />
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
  const dy = (y - size.h / 2) * (projection.scaleY ?? projection.scale)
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
  const { panel, image, frame: baseFrame, active, other, face } = studioPhotoScene(draft, view, detail, aspect)
  const shadow = !detail && presentationBackground(draft) !== 'transparent'
  const photoFrame = shadow ? { x: baseFrame.x - baseFrame.w * .055, y: baseFrame.y - baseFrame.h * .055,
    w: baseFrame.w * 1.11, h: baseFrame.h * 1.11 } : baseFrame
  const frame = frameWithPaper(photoFrame, controls.paper, controls.guides, guideCenter(draft.sizes[garment], view), (x, y) => studioPoint(active, draft, x, y))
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

  return <SvgFrame id={id} frame={frame} background={presentationBackground(draft)} label={labelFor(draft, view, detail)}>
    <defs>
      {shadow && <filter id={`${id}-shadow`} x="-20%" y="-20%" width="140%" height="140%" colorInterpolationFilters="sRGB">
        <feGaussianBlur in="SourceAlpha" stdDeviation="9" result="ambient" />
        <feOffset in="ambient" dx="3" dy="9" result="wide" />
        <feGaussianBlur in="SourceAlpha" stdDeviation="2.2" result="contact" />
        <feOffset in="contact" dy="2" result="near" />
        <feComposite in="near" in2="wide" operator="arithmetic" k2=".13" k3=".22" />
      </filter>}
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
      <clipPath id={`${id}-ink-left`}><path d={panel.left.mask} transform={garmentTransform} /></clipPath>
      <clipPath id={`${id}-ink-right`}><path d={panel.right.mask} transform={garmentTransform} /></clipPath>
      <InkLighting id={`${id}-ink`} photo={photo} frame={frame} image={image} />
    </defs>
    <g transform={garmentTransform}>
      {shadow && <image href={photo} width={STUDIO_WIDTH} height={STUDIO_HEIGHT} preserveAspectRatio="none" filter={`url(#${id}-shadow)`} />}
      <image href={photo} width={STUDIO_WIDTH} height={STUDIO_HEIGHT} preserveAspectRatio="none" filter={`url(#${id}-body)`} />
      {parts.map(({ path }, index) => <g key={path} clipPath={`url(#${id}-part-${index})`}>
        <image href={photo} width={STUDIO_WIDTH} height={STUDIO_HEIGHT} preserveAspectRatio="none" filter={`url(#${id}-tone-${index})`} />
      </g>)}
      {trim && <image href={trim} width={STUDIO_WIDTH} height={STUDIO_HEIGHT} preserveAspectRatio="none" filter={`url(#${id}-trim)`} />}
      {trim && <g clipPath={`url(#${id}-endbands)`}><image href={trim} width={STUDIO_WIDTH} height={STUDIO_HEIGHT} preserveAspectRatio="none" filter={`url(#${id}-cuffs)`} /></g>}
      {trim && face === 'front' && <g clipPath={`url(#${id}-button-band)`}><image href={trim} width={STUDIO_WIDTH} height={STUDIO_HEIGHT} preserveAspectRatio="none" filter={`url(#${id}-buttons)`} /></g>}
    </g>
    <g mask={`url(#${id}-fabric)`}>
      {[active, ...other.filter(p => isSleeve(p.view))].map(projection => <g key={projection.view} clipPath={isSleeve(projection.view) ? `url(#${id}-ink-${(projection.view === 'left') === (face === 'back') ? 'left' : 'right'})` : undefined} data-sleeve-projection={isSleeve(projection.view) ? projection.view : undefined}><ArtworkPaint layers={projectedLayers(draft, projection.view, face === 'back')}
        transform={projectionTransform(projection, draft)} inkFilter={inkFilter} />
      </g>)}
    </g>
    <ArtworkEditor {...controls} layerItems={layerItems} view={view} draft={draft} transform={transform} />
    {numbered && detail !== 'collar' && <ArtworkMarkers layers={layerItems} frame={frame} project={(x, y) => studioPoint(active, draft, x, y)} />}
  </SvgFrame>
}

function WornPreview({ draft, view, assets, numbered, detail, aspect, ...controls }: PreviewProps) {
  const id = useId().replace(/[^\w-]/g, '')
  const { layers } = draft
  // Use the female photo and masks without replacing the ordered size or colours.
  const garment = draft.garment === 'basic' && draft.femaleModel ? 'baby' : draft.garment
  const profile = draft.sizes[draft.garment]
  const colors = draft.colors[draft.garment]
  const face = view === 'back' ? 'back' : 'front'
  const front = face === 'front'
  const panel = panelFor(garment, face)
  const basic = garment === 'basic'
  const [cutout, setCutout] = useState<string>()
  const [backgroundError, setBackgroundError] = useState(false)
  useEffect(() => {
    if (assets) return
    let alive = true
    const prepared = basic ? basicPhoto(face, colors) : prepareModelPhoto()
    prepared.then(url => { if (alive) { setCutout(url); setBackgroundError(false) } }, () => { if (alive) setBackgroundError(true) })
    return () => { alive = false }
  }, [assets, basic, face, colors])
  const photo = assets?.[basic ? BASIC_PHOTO + face : PHOTO_URL] ?? cutout ?? ''

  const image = basic ? { x: 0, y: 0, w: 418, h: 627 } : { x: -GARMENTS[garment].column * PHOTO_WIDTH, y: front ? 0 : -PHOTO_HEIGHT, w: 1254, h: 1254 }
  let frame = aspect ? { x: 12, y: 32, w: 394, h: garment === 'baby' ? 463 : 502 } : { x: 0, y: 24, w: 418, h: garment === 'baby' ? 490 : 530 }
  if (basic) frame = { x: 0, y: 0, w: 418, h: 584 }
  const poloTrim = garment === 'polo' ? draft.colors.polo.trim ?? colors.collar : undefined
  const parts = basic ? [] : [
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
  const body = basic ? { x: front ? 86 : 83, y: 50, w: 249, h: 510 } : wornBody(garment, front)
  const neckY = basic ? (front ? 117 : 76) : front ? (garment === 'baby' ? 130 : garment === 'polo' ? 88 : 109) : (garment === 'baby' ? 76 : 62)
  const torso = wornTorsoProjection(profile, face, body, neckY, basic ? 542 : garment === 'baby' ? 457 : 505)
  const p = sleeve ? { ...project(sleeve.box, view), sx: project(sleeve.box, view).scale, sy: project(sleeve.box, view).scale } : torso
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
    const bounds = layers.filter(layer => layer.view === view && (typeof detail !== 'object' || layer.id === detail.layerId)).map(layerBounds)
    if (bounds.length) {
      const x = Math.max(0, p.x + p.sx * Math.min(...bounds.map(box => box.x)) - 23)
      const y = Math.max(0, p.y + p.sy * Math.min(...bounds.map(box => box.y)) - 23)
      const right = Math.min(418, p.x + p.sx * Math.max(...bounds.map(box => box.x + box.w)) + 23)
      const bottom = Math.min(620, p.y + p.sy * Math.max(...bounds.map(box => box.y + box.h)) + 23)
      if (right - x > 18 && bottom - y > 18) frame = { x, y, w: right - x, h: bottom - y }
    }
  }
  frame = frameWithPaper(expandFrame(frame, aspect), controls.paper, controls.guides, guideCenter(profile, view), (x, y) => ({ x: p.x + x * p.sx, y: p.y + y * p.sy }))
  const inkFilter = `url(#${id}-ink)`
  const layerItems = layers.filter(layer => layer.view === view)
  const transform = sleeve ? sleeveTransform(sleeve) : torso.transform
  const torsoTransform = torso.transform

  return <SvgFrame id={id} frame={frame} background={presentationBackground(draft)} label={labelFor(draft, view, detail)}>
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
      <InkLighting id={`${id}-ink`} photo={photo} frame={frame} image={image} dyed={basic} />
      {parts.map(({ path, color }, index) => <g key={path}>
        <clipPath id={`${id}-part-${index}`}><path d={path} /></clipPath>
        <Tint id={`${id}-tone-${index}`} color={color} />
      </g>)}
    </defs>
    <clipPath id={`${id}-photo-cell`}><rect x="0" y="0" width={PHOTO_WIDTH} height={PHOTO_HEIGHT} /></clipPath>
    {photo && <image href={photo} x={image.x} y={image.y} width={image.w} height={image.h} clipPath={`url(#${id}-photo-cell)`} />}
    {parts.map(({ path, color }, index) => /^#(f7f7f7|ffffff)$/i.test(color) ? null : <g key={path} clipPath={`url(#${id}-part-${index})`}>
      <image href={photo} x={image.x} y={image.y} width={image.w} height={image.h} filter={`url(#${id}-tone-${index})`} />
    </g>)}
    {poloTrim && <g clipPath={`url(#${id}-finishes-fabric)`}>
      {(front ? ['trim', 'cuffs', 'buttons'] : ['trim', 'cuffs']).map(part =>
        <image key={part} href={photo} x={image.x} y={image.y} width={image.w} height={image.h}
          mask={`url(#${id}-polo-${part}-mask)`} filter={`url(#${id}-polo-${part})`} />)}
    </g>}
    {/* Approximate sleeve projection on the worn photo; dedicated lateral views remain the reference. */}
    {sleeves.map(part=><g key={part.view} data-sleeve-projection={part.view} clipPath={`url(#${id}-worn-${part.view})`}><clipPath id={`${id}-worn-${part.view}`}><path d={part.mask}/></clipPath><ArtworkPaint layers={layers.filter(l=>l.view===part.view)} transform={sleeveTransform(part)} inkFilter={inkFilter}/></g>)}
    {backgroundError && <text x="12" y="45" fontSize="10" fill="#b42318">Fundo do modelo indisponível. Reabra esta vista.</text>}
    <g clipPath={`url(#${id}-torso)`}>
      <clipPath id={`${id}-torso`}><path d={basic ? 'M84 101H334V521L342 543Q210 583 75 543L84 521Z' : panel.body} /></clipPath>
      <ArtworkPaint layers={layers.filter(layer => layer.view === face)} transform={torsoTransform} yCorrection={torso.correction} inkFilter={inkFilter} />
    </g>
    <ArtworkEditor {...controls} layerItems={layerItems} view={view} draft={draft} transform={transform} yCorrection={sleeve ? 1 : torso.correction} />
    {numbered && <ArtworkMarkers layers={layerItems} frame={frame} project={(x, y) => ({ x: p.x + x * p.sx, y: p.y + y * p.sy })} />}
  </SvgFrame>
}

function ReferencePreview({ draft, view, photo, detail, numbered, aspect, ...controls }: PreviewProps & { photo: ReferencePhoto }) {
  const id = useId().replace(/[^\w-]/g, '')
  const measures = draft.sizes[draft.garment]
  const area = sizeFor(measures, view)
  const layers = draft.layers.filter(layer => layer.view === view)
  const { point, transform } = photoProjection(photo.corners, area.w, area.h)
  const image = { x: 0, y: 0, w: photo.width, h: photo.height }
  let crop = image
  const item = typeof detail === 'object' ? layers.find(layer => layer.id === detail.layerId) : undefined
  if (item) {
    const box = layerBounds(item)
    const points = [point(box.x, box.y), point(box.x + box.w, box.y), point(box.x, box.y + box.h), point(box.x + box.w, box.y + box.h)]
    const margin = photo.width * .045
    const x = Math.max(0, Math.min(...points.map(p => p.x)) - margin)
    const y = Math.max(0, Math.min(...points.map(p => p.y)) - margin)
    const right = Math.min(photo.width, Math.max(...points.map(p => p.x)) + margin)
    const bottom = Math.min(photo.height, Math.max(...points.map(p => p.y)) + margin)
    if (right > x && bottom > y) crop = { x, y, w: right - x, h: bottom - y }
  } else if (detail === 'collar') {
    const neck = point(area.w / 2, -(measures.frontNeckGap ?? 0))
    const w = photo.width * .5, h = photo.height * .27
    crop = { x: Math.min(photo.width - w, Math.max(0, neck.x - w / 2)), y: Math.min(photo.height - h, Math.max(0, neck.y - h / 2)), w, h }
  }
  const frame = frameWithPaper(expandFrame(crop, aspect), controls.paper, controls.guides, guideCenter(measures, view), point)
  return <SvgFrame id={id} frame={frame} background={presentationBackground(draft)} label={`${labelFor(draft, view, detail)} · Foto própria`}>
    <defs>
      <clipPath id={`${id}-photo-area`}><rect transform={transform} width={area.w} height={area.h} /></clipPath>
      <InkLighting id={`${id}-ink`} photo={photo.source} frame={frame} image={image} />
    </defs>
    <image href={photo.source} width={photo.width} height={photo.height} />
    <g clipPath={`url(#${id}-photo-area)`}><ArtworkPaint layers={layers} transform={transform} inkFilter={`url(#${id}-ink)`} /></g>
    <ArtworkEditor {...controls} layerItems={layers} view={view} draft={draft} transform={transform} />
    {numbered && detail !== 'collar' && <ArtworkMarkers layers={layers} frame={frame} project={point} />}
  </SvgFrame>
}

export function GarmentPreview(props: PreviewProps) {
  const photo = referencePhotoFor(props.draft, props.view, props.modeled)
  if (photo) return <ReferencePreview {...props} photo={photo} />
  if (isSleeve(props.view)) return <SideSleevePreview {...props} />
  return props.modeled ? <WornPreview {...props} /> : <StudioPreview {...props} />
}
