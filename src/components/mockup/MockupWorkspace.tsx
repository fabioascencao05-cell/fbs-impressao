import { useEditorKeys } from '@/hooks/useEditorKeys'
import MockupDownload from './MockupDownload'
import { approvalViews } from './proofLayout'
import { memo, useCallback, useEffect, useLayoutEffect, useId, useRef, useState } from 'react'
import type { PointerEvent, ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowDownToLine, ArrowRight, Copy, ImagePlus, Redo2, Shirt, Trash2, Type, Undo2, UserRound, Palette, Layers, PanelRightClose, PanelRightOpen, Circle, Square, RectangleHorizontal, Crop, PenTool, Eraser, Paintbrush, Lock, Unlock, MousePointer2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { toast } from '@/hooks/use-toast'
import { importToSheet } from '@/store/sheetDraft'
import { useGangSheetStore } from '@/store/useGangSheetStore'
import { downloadSelectedArtwork, artUrl, layerBounds, recoverLostLayer, ACCEPT_ART, composeTransfer, guidedPosition, importArtwork, layerPpi, outsidePrintArea, reframeArtwork, vectorText, rasterForRetouch, shapeArtwork } from './artwork'
import { cameraPercent, distributeLayers, fitToPaper, hemCenter, moveLayerOrder, paperSize, placementArea, resizePlacement, snapPlacement } from './physicalScene'
import { FONT_LABELS, newDraft, readDraft, saveDraft, takeStudioArt, takeGraphicLayers, passLayerToGraphic, type Draft, type Font, type Layer, type TextAlignment } from './draft'
import { chartSize, DEFAULT_COLORS, GARMENTS, POLO_NAVY_TURQUOISE, SIZE_CHART, isSleeve, sizeFor, sleeveMeasurements, VIEW_KEYS, VIEWS, type Garment, type Measurements, type SleeveMeasurements, type View } from './garments'
import type { renderApproval } from './downloads'
import type { ProofAudience } from './proofLayout'
import { GarmentPreview } from './GarmentPreview'
import { DEFAULT_BACKGROUND, presentationBackground } from './presentation'
import { PhotoCalibrationPanel } from './PhotoCalibrationPanel'
import { referencePhotoFor } from './referencePhoto'
import { studioProduct } from './studioPhotos'
import StudioRetouch, { type Tool } from '../studio/StudioRetouch'
import ArtEditor from './ArtEditor'
import { importCustomFonts, listCustomFonts, type LocalFont } from './localFonts'
import './mockup.css'

const COLOR_LABELS = { all: 'Peça inteira', body: 'Corpo', collar: 'Gola', left: 'Manga esquerda', right: 'Manga direita', trim: 'Frisos', cuffs: 'Punhos', buttons: 'Botões' } as const
const SWATCHES = [
  ['Branco', '#f7f7f7'], ['Preto', '#19191a'], ['Off-white', '#eee4ce'], ['Marrom', '#573727'],
  ['Marinho', '#1a2b4a'], ['Turquesa', '#10d4d5'], ['Verde', '#214535'], ['Amarelo', '#e7b82a'], ['Vermelho', '#ad263c'],
]
const ART_FORMATS = [
  ['approval-zip', 'ZIP · vistas com medidas'],
  ['approval-view-png', 'PNG com medidas · vista atual'], ['approval-view-pdf', 'PDF com medidas · vista atual'],
  ['approval-png', 'Mockup completo PNG'], ['approval-pdf', 'Mockup completo PDF'],
  ['print-zip', 'ZIP · artes DTF separadas'],
  ['print-png', 'Arte DTF PNG · vista atual'], ['print-pdf', 'Arte PDF 1:1 · vista atual'],
] as const
type Format = typeof ART_FORMATS[number][0]
const DEFAULT_INK = '#202025'
const fmt = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 2 })

function NumberField({ title, value, onChange, min = 0.1, max = 150, integer = false, placeholder, onClear }: {
  title: string; value: number | undefined; onChange: (value: number) => void; min?: number; max?: number; integer?: boolean
  placeholder?: string; onClear?: () => void
}) {
  const [entry, setEntry] = useState<string | null>(null)
  const [invalid, setInvalid] = useState(false)
  const detailId = useId()
  const formatted = value === undefined ? '' : String(Math.round(value * 100) / 100)
  return <label className="mockup-field">
    <span>{title}</span>
    <Input type="text" inputMode={integer ? 'numeric' : 'decimal'} aria-label={title} aria-invalid={invalid} aria-describedby={invalid ? detailId : undefined} value={entry ?? formatted} placeholder={placeholder}
      onChange={event => { setInvalid(false); setEntry(event.target.value) }}
      onBlur={() => {
        if (entry === null) return
        const normalized = entry.trim().replace(',', '.')
        const parsed = Number(normalized)
        if (!normalized && onClear) {
          if (value !== undefined) onClear()
          setEntry(null)
          return
        }
        if (!/^-?(?:\d+(?:\.\d*)?|\.\d+)$/.test(normalized)
          || parsed < min || parsed > max || (integer && !Number.isInteger(parsed))) {
          setInvalid(true)
          return
        }
        if (value === undefined || parsed !== Number(formatted)) onChange(parsed)
        setEntry(null)
      }}
      onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }} />
    {invalid && <small id={detailId} role="alert">{integer ? 'Informe um número inteiro' : 'Informe uma medida'} entre {min} e {max}.</small>}
  </label>
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return <section className="mockup-card"><h2>{title}</h2>{children}</section>
}

interface Drag {
  id: string
  pointerId: number
  start: DOMPoint
  yCorrection: number
  layer: Layer
  scale: boolean
  original: Draft
  moved: boolean
}

const ArtThumbnail = memo(function ArtThumbnail({ svg }: { svg: string }) {
  return <img src={artUrl(svg)} alt="" loading="lazy" />
})

const tabKey = 'fbs:mockup:tabs:v1'
function loadTabs() {
  try {
    const value = JSON.parse(localStorage.getItem(tabKey) ?? 'null')
    if (Array.isArray(value?.names) && Number.isInteger(value.count) && value.count >= 1 && value.count <= 100 &&
      Number.isInteger(value.active) && value.active >= 0 && value.active < value.count) {
      return value as { names: string[]; count: number; active: number }
    }
  } catch { /* The original draft remains accessible. */ }
  return { names: [''], count: 1, active: 0 }
}

export default function MockupWorkspace() {
  const [tabs, setTabs] = useState(loadTabs)
  function update(next: typeof tabs) {
    try {
      localStorage.setItem(tabKey, JSON.stringify(next))
      setTabs(next)
    } catch {
      toast({ title: 'Não foi possível salvar as abas neste navegador', variant: 'destructive' })
    }
  }
  return <OrderEditor key={tabs.active} tabs={tabs} update={update} />
}

function OrderEditor({ tabs, update }: { tabs: ReturnType<typeof loadTabs>; update: (next: ReturnType<typeof loadTabs>) => void }) {
  const orderKey = tabs.active ? 'order:' + tabs.active : 'active'
  function changeCount(count: number, create = false) {
    const names = [...tabs.names]
    while (names.length < count) names.push('')
    update({ names, count, active: create ? count - 1 : Math.min(tabs.active, count - 1) })
  }

  const navigate = useNavigate()
  const [draft, setDraft] = useState(newDraft)
  const transferGroup = `${draft.id}:${draft.garment}`
  const projectGroups = Object.keys(GARMENTS).map(garment => `${draft.id}:${garment}`)
  const hasQueuedTransfer = useGangSheetStore(state => state.images.some(item => item.transferGroup && projectGroups.includes(item.transferGroup)))
  const canSave = useRef(false)
  const [loaded, setLoaded] = useState(false)
  const [storageFailed, setStorageFailed] = useState(false)
  const [saving, setSaving] = useState(false)
  const [view, setView] = useState<View>('front')
  const modeled = draft.modeled ?? false
  const [guides, setGuides] = useState(false)
  const [rulers, setRulers] = useState(false)
  const [snap, setSnap] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [leftPanel, setLeftPanel] = useState<'piece'|'colors'|'art'|null>(null)
  const [rightPanel, setRightPanel] = useState<'edit'|'export'|null>('edit')
  const [shapeColor, setShapeColor] = useState('#202025')
  const [downloadOpen, setDownloadOpen] = useState(false)
  const quickImport = useRef<HTMLInputElement>(null)
  const [artEditor,setArtEditor]=useState(false)
  const [localFonts,setLocalFonts]=useState<LocalFont[]>([])
  const [fontMessage,setFontMessage]=useState('')
  const fontInput=useRef<HTMLInputElement>(null)
  useEffect(()=>{let live=true;void listCustomFonts().then(fonts=>{if(live)setLocalFonts(fonts)},()=>{if(live)setFontMessage('Biblioteca local indisponível.')});return()=>{live=false}},[])
  const [retouch, setRetouch] = useState<{ layer: Layer; blob: Blob; width: number; tool: Tool }>()
  const [zoomLocked, setZoomLocked] = useState(false)
  const zoomLockRef = useRef(false)
  zoomLockRef.current = zoomLocked
  const [compareViews, setCompareViews] = useState(false)
  const [hiddenIds, setHiddenIds] = useState<string[]>([])
  const [lockedIds, setLockedIds] = useState<string[]>([])
  const [camera, setCamera] = useState({ zoom: 100, x: .5, y: .5, dx: .5, dy: .5 })
  const { zoom } = camera
  const [panMode, setPanMode] = useState(false)
  const [viewport, setViewport] = useState({ w: 0, h: 0 })
  const pan = useRef<{ pointerId: number; x: number; y: number; left: number; top: number }>()
  const female = draft.garment === 'basic' && !!draft.femaleModel
  const paper = draft.paperGuide ?? { format: 'A4' as const, landscape: false }
  const [allViews, setAllViews] = useState(false)
  const [activeId, setActiveId] = useState<string>()
  const [colorPart, setColorPart] = useState<keyof typeof COLOR_LABELS>('all')
  const [textValue, setTextValue] = useState('')
  const [font, setFont] = useState<Font>('archivo')
  const [alignment, setAlignment] = useState<TextAlignment>('left')
  const [lineSpacing, setLineSpacing] = useState(1.2)
  const [ink, setInk] = useState(DEFAULT_INK)
  const [ppi, setPpi] = useState(300)
  const [format, setFormat] = useState<Format>('approval-png')
  const [audience, setAudience] = useState<ProofAudience>('client')
  const sheetDialog = useRef<HTMLDialogElement>(null)
  const approvalDialog = useRef<HTMLDialogElement>(null)
  const [approval, setApproval] = useState<{ url: string; proof: Awaited<ReturnType<typeof renderApproval>> }>()
  useEffect(() => {
    if (!approval) return
    approvalDialog.current?.showModal()
    return () => URL.revokeObjectURL(approval.url)
  }, [approval])
  const [batch, setBatch] = useState<{ art: Awaited<ReturnType<typeof importArtwork>>; face: View | '' }[]>([])
  const [importErrors, setImportErrors] = useState<string[]>([])
  const [textError, setTextError] = useState('')
  const [busy, setBusy] = useState('')
  const [draggingOver, setDraggingOver] = useState(false)
  const history = useRef<Draft[]>([])
  const textHistory = useRef(false)
  const future = useRef<Draft[]>([])
  const drag = useRef<Drag>()
  const fileRef = useRef<HTMLInputElement>(null)
  const canvasRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = canvasRef.current
    if (!el) return
    const updateSize = () => {
      const w = el.clientWidth, h = el.clientHeight
      if (w && h) setViewport(old => old.w === w && old.h === h ? old : { w, h })
    }
    updateSize()
    const observer = new ResizeObserver(updateSize)
    observer.observe(el)
    return () => observer.disconnect()
  }, [loaded])
  useLayoutEffect(() => {
    if (!zoomLockRef.current) setCamera({ zoom: 100, x: .5, y: .5, dx: .5, dy: .5 })
  }, [view, modeled, draft.garment, female])

  const zoomAt = useCallback((percent: number | 'fit', point?: { x: number; y: number }) => {
    const el = canvasRef.current
    const surface = el?.querySelector<HTMLElement>('[data-zoom-surface]')
    if (!el || !surface || drag.current || zoomLockRef.current) return
    const frame = el.getBoundingClientRect()
    const content = surface.getBoundingClientRect()
    if (!content.width || !content.height) return
    const art = Array.from(el.querySelectorAll<SVGRectElement>('rect[data-layer]'))
      .find(rect => rect.dataset.layer === activeId)?.getBoundingClientRect()
    const focus = point ?? (art ? { x: art.left + art.width / 2, y: art.top + art.height / 2 }
      : { x: frame.left + el.clientWidth / 2, y: frame.top + el.clientHeight / 2 })
    const target = percent === 'fit'
      ? art ? zoom * .72 * Math.min(el.clientWidth / art.width, el.clientHeight / art.height) : 100
      : percent
    setCamera({
      zoom: cameraPercent(target),
      x: (focus.x - content.left) / content.width, y: (focus.y - content.top) / content.height,
      dx: point ? (point.x - frame.left) / el.clientWidth : .5,
      dy: point ? (point.y - frame.top) / el.clientHeight : .5,
    })
  }, [activeId, zoom])

  useLayoutEffect(() => {
    const el = canvasRef.current
    const surface = el?.querySelector<HTMLElement>('[data-zoom-surface]')
    if (!el || !surface) return
    el.scrollLeft = surface.offsetLeft + camera.x * surface.offsetWidth - camera.dx * el.clientWidth
    el.scrollTop = surface.offsetTop + camera.y * surface.offsetHeight - camera.dy * el.clientHeight
  }, [camera, viewport])

  useEffect(() => {
    const el = canvasRef.current
    if (!el) return
    function wheel(e: WheelEvent) {
      if (zoomLockRef.current) { if (e.ctrlKey || e.metaKey) e.preventDefault(); return }
      if (!e.deltaY || (e.shiftKey && !(e.ctrlKey || e.metaKey))) return
      e.preventDefault()
      zoomAt(zoom * (e.deltaY < 0 ? 1.2 : 1 / 1.2), { x: e.clientX, y: e.clientY })
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [loaded, zoom, zoomAt])
  const workspaceRef = useRef<HTMLElement>(null)
  const latestDraft = useRef<Draft>()

  const measurements = draft.sizes[draft.garment]
  const fitted = studioProduct(draft) === 'polo'
  const ownPhoto = referencePhotoFor(draft, view, modeled)
  const colors = draft.colors[draft.garment]
  const dimensions = sizeFor(measurements, view)
  const finish = colorPart === 'trim' || colorPart === 'cuffs' || colorPart === 'buttons'
  const selectedPart = finish && draft.garment !== 'polo' ? 'all' : colorPart
  const currentColor = selectedPart === 'trim' || selectedPart === 'cuffs' || selectedPart === 'buttons'
    ? draft.colors.polo[selectedPart] ?? draft.colors.polo.trim ?? colors.collar
    : colors[selectedPart === 'all' ? 'body' : selectedPart]
  const currentLayers = draft.layers.filter(layer => layer.view === view)
  const selected = currentLayers.find(layer => layer.id === activeId && !lockedIds.includes(layer.id) && !hiddenIds.includes(layer.id))
  const previewDraft = hiddenIds.length ? { ...draft, layers: draft.layers.filter(layer => !hiddenIds.includes(layer.id)) } : draft
  const editText = selected?.text
  const pendingText = !!editText && (editText.value !== textValue || editText.font !== font || editText.color !== ink || (editText.alignment ?? 'left') !== alignment || (editText.lineSpacing ?? 1.2) !== lineSpacing)
  useEffect(() => {
    if (!selected || !pendingText || !textValue.trim()) return
    let alive = true
    const timer = window.setTimeout(() => {
      void vectorText(textValue, font, ink, alignment, lineSpacing).then(result => {
        if (!alive) return
        setTextError('')
        if (!textHistory.current) {
          history.current = [...history.current.slice(-23), draft]
          future.current = []
          textHistory.current = true
        }
        setDraft(state => ({ ...state, revision: (state.revision ?? 1) + 1, updatedAt: Date.now(), layers: state.layers.map(layer => layer.id === selected.id ? { ...layer, ...result } : layer) }))
      }, error => { if (alive) setTextError(error instanceof Error ? error.message : String(error)) })
    }, 180)
    return () => { alive = false; window.clearTimeout(timer) }
  }, [draft, selected, pendingText, textValue, font, ink, alignment, lineSpacing])

  const relevantPpi = selected ? layerPpi(selected) : undefined
  const warnings = draft.layers.filter(layer => {
    const area = placementArea(measurements, layer.view, !!referencePhotoFor(draft, layer.view, modeled))
    return outsidePrintArea({ ...layer, x: layer.x - area.x, y: layer.y - area.y }, area, draft.garment)
  })
  const nearEdge = draft.layers.some(layer => {
    if (isSleeve(layer.view) || referencePhotoFor(draft, layer.view, modeled)) return false
    const box = layerBounds(layer)
    const area = placementArea(measurements, layer.view)
    return box.x < area.x + 1 || box.x + box.w > area.x + area.w - 1 || box.y + box.h > area.h - 1
  })
  const warnHere = warnings.some(layer => layer.view === view)
  const exportBlocked = format === 'print-zip'
    ? !draft.layers.length || !!warnings.length
    : format.startsWith('print') && (!currentLayers.length || warnHere)

  const remember = (previous: Draft) => {
    history.current = [...history.current.slice(-23), previous]
    future.current = []
  }

  const commit = (next: Draft) => {
    remember(draft)
    setDraft({ ...next, revision: (draft.revision ?? 1) + 1, updatedAt: Date.now() })
  }

  function updateProfile(garment: Garment, next: Measurements, poloFit = draft.poloFit) {
    commit({ ...draft, garment, poloFit, sizes: { ...draft.sizes, [garment]: next },
      layers: draft.layers.map(layer => resizePlacement(layer, measurements, next, false)) })
  }

  function updateMeasurement(key: keyof Measurements, value: number | undefined) {
    updateProfile(draft.garment, { ...measurements, [key]: value })
  }

  function updateSleeve(side: 'left' | 'right', key: keyof SleeveMeasurements, value: number | undefined) {
    const sleeves = measurements.sleeveBySide
    updateProfile(draft.garment, { ...measurements, sleeveBySide: { ...sleeves, [side]: { ...sleeves?.[side], [key]: value } } })
  }

  useEffect(() => {
    let alive = true
    async function restore() {
      let saved: Draft | undefined
      try { saved = await readDraft(orderKey); if (alive) canSave.current = true }
      catch { if (alive) setStorageFailed(true) }
      if (!alive) return
      const next = saved ?? newDraft()
      const graphic = takeGraphicLayers()
      if(graphic?.layers.length){
        const size=sizeFor(next.sizes[next.garment],graphic.view)
        const layers=graphic.layers.map((l,i)=>{const layer={...l,id:crypto.randomUUID(),view:graphic.view,x:size.w/2+i*.5,y:size.h/3+i*.5};return {...layer,...guidedPosition(layer,size,next.garment,layer.x,layer.y)}})
        next.layers=[...next.layers,...layers];setView(graphic.view);setActiveId(layers[0].id)
      }
      const incoming = takeStudioArt()
      if (incoming) {
        try {
          const art = await importArtwork(incoming.file)
          if (art.pixels !== undefined && incoming.sourceRatio !== undefined) art.pixels *= incoming.sourceRatio
          if (!alive) return
          const face = incoming.view
          const size = sizeFor(next.sizes[next.garment], face)
          const layer = { ...art, id: crypto.randomUUID(), view: face, x: size.w / 2, y: isSleeve(face) ? size.h / 2 : size.h / 3,
            angle: 0, width: incoming.widthCm ?? Math.min(18, size.w * .65, size.h * .5 / art.ratio) }
          next.layers = [...next.layers, { ...layer, ...guidedPosition(layer, size, next.garment, layer.x, layer.y) }]
          setView(face)
          setActiveId(layer.id)
        } catch (error) {
          if (alive) toast({ title: 'Falha ao abrir arte do Studio', description: String(error), variant: 'destructive' })
        }
      }
      if (alive) {
        const recovered = next.layers.map(layer => {
          const area = placementArea(next.sizes[next.garment], layer.view, !!referencePhotoFor(next, layer.view, !!next.modeled))
          const shifted = { ...layer, x: layer.x - area.x, y: layer.y - area.y }
          const repaired = recoverLostLayer(shifted, area, next.garment)
          return repaired === shifted ? layer : { ...repaired, x: repaired.x + area.x, y: repaired.y + area.y }
        })
        if (recovered.some((layer, i) => layer !== next.layers[i])) {
          history.current = [next]
          setDraft({ ...next, layers: recovered, revision: (next.revision ?? 1) + 1, updatedAt: Date.now() })
          toast({ title: 'Arte fora da peça recuperada', description: 'Confira a posição antes de aprovar. Use Desfazer se necessário.' })
        } else setDraft(next)
        setLoaded(true)
      }
    }
    void restore()
    return () => { alive = false }
  }, [orderKey])

  useEffect(() => {
    if (!loaded || !canSave.current) return
    latestDraft.current = draft
    if (drag.current) return
    setSaving(true)
    void saveDraft(draft, orderKey).then(() => {
      if (latestDraft.current === draft) { setStorageFailed(false); setSaving(false) }
    }, () => { if (latestDraft.current === draft) { setStorageFailed(true); setSaving(false) } })
  }, [draft, loaded, orderKey])

  useEffect(() => {
    if (!saving) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [saving])

  useEffect(() => () => {
    if (latestDraft.current) void saveDraft(latestDraft.current, orderKey).catch(() => undefined)
  }, [orderKey])

  const clearTextSelection = useCallback(() => {
    textHistory.current = false
    setActiveId(undefined)
    setTextValue('')
    setTextError('')
  }, [])

  const removeLayer = useCallback((id: string) => {
    history.current = [...history.current.slice(-23), draft]
    future.current = []
    setDraft({ ...draft, revision: (draft.revision ?? 1) + 1, updatedAt: Date.now(), layers: draft.layers.filter(layer => layer.id !== id) })
    clearTextSelection()
  }, [draft, clearTextSelection])

  function changeView(next: View) {
    if (pendingText) {
      addText(true, () => { setView(next); clearTextSelection() })
      return
    }
    setView(next)
    clearTextSelection()
  }

  function selectLayer(layer: Layer) {
    if (lockedIds.includes(layer.id) || hiddenIds.includes(layer.id) || layer.id === activeId) return
    if (pendingText) {
      addText(true, () => applySelection(layer))
      return
    }
    applySelection(layer)
  }

  function applySelection(layer: Layer) {
    textHistory.current = false
    setTextError('')
    setActiveId(layer.id)
    setRightPanel('edit')
    setTextValue(layer.text?.value ?? '')
    setFont(layer.text?.font ?? 'archivo')
    setInk(layer.text?.color ?? DEFAULT_INK)
    setAlignment(layer.text?.alignment ?? 'left')
    setLineSpacing(layer.text?.lineSpacing ?? 1.2)
  }

  function addLayer(art: Pick<Layer, 'name' | 'artwork' | 'ratio' | 'pixels' | 'text' | 'rasterInSvg' | 'shape' | 'shapeColor'>, width: number) {
    const layer: Layer = {
      ...art, id: crypto.randomUUID(), view, x: dimensions.w / 2, y: dimensions.h / 3, angle: 0,
      width: Math.min(width, dimensions.w * .85, dimensions.h * .52 / art.ratio),
    }
    const placed = { ...layer, ...guidedPosition(layer, dimensions, draft.garment, layer.x, layer.y) }
    commit({ ...draft, layers: [...draft.layers, placed] })
    selectLayer(placed)
  }

  function patchLayer(patch: Partial<Layer>) {
    if (!selected || lockedIds.includes(selected.id)) return
    commit({ ...draft, layers: draft.layers.map(layer => layer.id === selected.id ? { ...layer, ...patch } : layer) })
  }

  function insertShape(shape: NonNullable<Layer['shape']>) {
    if (pendingText || busy || !loaded) return
    addLayer(shapeArtwork(shape, shapeColor), 8)
  }

  function openRetouch(tool: Tool) {
    if (!selected || pendingText || busy) return
    const layer = selected
    if (layer.pixels === undefined && !window.confirm('Esta arte é SVG ou texto vetorial. Editar pixels cria uma versão raster (alvo 600 PPI). O original pode ser recuperado com Desfazer. Continuar?')) return
    void action('Abrindo editor de imagem…', async () => {
      const source = await rasterForRetouch(layer)
      setRetouch({layer, ...source, tool})
    })
  }

  async function saveRetouch(blob: Blob) {
    if (!retouch) return
    const art = await importArtwork(new File([blob], retouch.layer.name.replace(/\.[^.]+$/, '') + '-editada.png', {type:'image/png'}))
    const width = retouch.layer.width * (art.pixels ?? retouch.width) / retouch.width
    if (!(width > 0)) throw new Error('Recorte sem área visível.')
    const changed: Layer = {...retouch.layer, ...art, sourceFile:retouch.layer.sourceFile, name:retouch.layer.name, width, text:undefined, shape:undefined, shapeColor:undefined, originalArtwork:undefined, originalPixels:undefined, trimAlpha:undefined}
    commit({...draft,layers:draft.layers.map(l=>l.id===changed.id?changed:l)})
    applySelection(changed)
    setRetouch(undefined)
  }

  async function action(label: string, run: () => Promise<void>) {
    if (busy || !loaded) return
    setBusy(label)
    try { await run() }
    catch (error) {
      toast({ title: 'Confira esta etapa', description: error instanceof Error ? error.message : String(error), variant: 'destructive' })
    } finally { setBusy('') }
  }

  function addImagesToBatch(files: File[], direct = false) {
    if (!files.length) return
    void action('Abrindo artes…', async () => {
      const accepted: typeof batch = []
      const rejected: string[] = []
      for (const file of files) {
        try { accepted.push({ art: await importArtwork(file), face: files.length === 1 ? view : '' }) }
        catch (error) { rejected.push(`${file.name}: ${error instanceof Error ? error.message : String(error)}`) }
      }
      if (direct && accepted.length === 1 && files.length === 1 && !batch.length && !pendingText && (selected?.text || !textValue.trim())) {
        setImportErrors([])
        applyBatch(accepted)
        return
      }
      setLeftPanel('art')
      setBatch(previous => [...previous, ...accepted])
      setImportErrors(rejected)
    })
  }

  function applyBatch(items = batch) {
    if (pendingText || !items.length || items.some(item => !item.face)) return
    const layers = items.flatMap(({ art, face }): Layer[] => {
      if (!face) return []
      const size = sizeFor(measurements, face)
      const chest = draft.garment === 'polo' && face === 'front'
      const x = chest ? size.w * .72 : size.w / 2
      const layer = { ...art, id: crypto.randomUUID(), view: face, x, y: chest ? 10 : size.h / 3, angle: 0,
        width: Math.min(isSleeve(face) ? 8 : face === 'front' ? 9 : 18, size.w * .8, size.h * .52 / art.ratio) }
      return [{ ...layer, ...guidedPosition(layer, size, draft.garment, layer.x, layer.y) }]
    })
    commit({ ...draft, layers: [...draft.layers, ...layers] })
    setBatch([])
    setLeftPanel(null)
    setView(layers[0].view)
    selectLayer(layers[0])
  }

  function addText(update: boolean, after?: () => void, relocate?: View) {
    void action('Preparando texto…', async () => {
      try {
        const result = await vectorText(textValue, font, ink, alignment, lineSpacing)
        if (update && selected) {
          if (relocate) {
            const area = sizeFor(measurements, relocate)
            const moved = { ...selected, ...result, view: relocate }
            const placed = { ...moved, ...guidedPosition(moved, area, draft.garment, area.w / 2, area.h / 3) }
            patchLayer(placed)
            applySelection(placed)
          } else patchLayer(result)
        }
        else addLayer(result, isSleeve(view) ? 8 : 14)
        setTextError('')
        after?.()
      } catch (error) {
        setTextError(error instanceof Error ? error.message : String(error))
      }
    })
  }

  function setPieceColor(hex: string) {
    const next = selectedPart === 'all'
      ? { body: hex, collar: hex, left: hex, right: hex, ...(draft.garment === 'polo' ? { trim: hex, cuffs: hex, buttons: hex } : {}) }
      : { ...colors, [selectedPart]: hex }
    commit({ ...draft, colors: { ...draft.colors, [draft.garment]: next } })
  }

  function distributeCurrent(axis: 'x' | 'y') {
    const chosen = currentLayers.filter(layer => !lockedIds.includes(layer.id) && !hiddenIds.includes(layer.id))
    const area = placementArea(measurements, view, !!ownPhoto)
    // Leave 1 cm at the seam and keep the existing other-axis position.
    const inset = { x: area.x + 1, y: area.y + 1, w: area.w - 2, h: area.h - 2 }
    const moved = distributeLayers(chosen, inset, axis)
    if (!moved || moved.some(layer => outsidePrintArea({ ...layer, x: layer.x - area.x, y: layer.y - area.y }, area, draft.garment))) {
      toast({ title: 'Não foi possível distribuir', description: 'Confira se as artes cabem na área e não cruzam a abertura da polo.' }); return
    }
    // Reject a new intersection with any locked or temporarily hidden layer.
    const fixed = currentLayers.filter(layer => !chosen.some(c => c.id === layer.id)).map(layerBounds)
    if (moved.some(layer => { const b = layerBounds(layer); return fixed.some(a => a.x < b.x+b.w && a.x+a.w > b.x && a.y < b.y+b.h && a.y+a.h > b.y) })) {
      toast({ title: 'Camada protegida', description: 'A distribuição cruzaria uma arte bloqueada ou oculta.' }); return
    }
    const byId = new Map(moved.map(l => [l.id,l]))
    commit({ ...draft, layers: draft.layers.map(l => byId.get(l.id) ?? l) })
  }

  function placeAt(place: 'left' | 'right' | 'center' | 'top' | 'bottom') {
    if (!selected) return
    const x = place === 'left' ? dimensions.w * .72 : place === 'right' ? dimensions.w * .28 : dimensions.w / 2
    if (place === 'bottom') {
      const area = placementArea(measurements, view, !!ownPhoto)
      patchLayer({ x, y: hemCenter(area, layerBounds(selected).h) })
      return
    }
    const y = place === 'left' || place === 'right' ? 10 : place === 'top' ? dimensions.h * .17 : dimensions.h * .35
    patchLayer(guidedPosition(selected, dimensions, draft.garment, x, y))
  }

  const undo = useCallback((redo = false) => {
    const from = redo ? future.current : history.current
    const to = redo ? history.current : future.current
    const item = from.pop()
    if (!item) return
    to.push(draft)
    setDraft({ ...item, revision: (draft.revision ?? 1) + 1, updatedAt: Date.now() })
    clearTextSelection()
  }, [draft, clearTextSelection])

  useEditorKeys(event => {
      if (event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.closest('input, textarea, select'))) return
      if (busy || retouch || artEditor || downloadOpen || event.defaultPrevented || event.isComposing || drag.current || pan.current) return
      if (event.key === 'Escape') { setExpanded(false); setPanMode(false); return }
      const modifier = event.ctrlKey || event.metaKey
      if (modifier && event.key.toLowerCase() === 'd' && selected && !pendingText && !event.repeat) {
        event.preventDefault()
        const clone = { ...selected, id: crypto.randomUUID(), x: selected.x + 1, y: selected.y + 1 }
        commit({ ...draft, layers: [...draft.layers, clone] })
        setActiveId(clone.id)
        return
      }
      if (selected && !pendingText && !modifier && ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)) {
        event.preventDefault()
        const step = event.shiftKey ? 1 : .1
        patchLayer(dragPosition(Math.round((selected.x + (event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0)) * 100) / 100,
          Math.round((selected.y + (event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0)) * 100) / 100))
        return
      }
      if (modifier && event.key.toLowerCase() === 'y') { event.preventDefault(); undo(true); return }
      if (event.key === 'Delete' && !event.repeat && selected && !pendingText) {
        event.preventDefault()
        removeLayer(selected.id)
        return
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault()
        undo(event.shiftKey)
      }
  })

  function startDrag(event: PointerEvent<SVGElement>, layer: Layer, scale = false) {
    if (lockedIds.includes(layer.id) || hiddenIds.includes(layer.id) || drag.current || pan.current || panMode || !event.isPrimary || event.button !== 0 || busy || (pendingText && layer.id !== activeId)) return
    const area = event.currentTarget.closest<SVGGElement>('[data-print-area]')
    const inverse = area?.getScreenCTM()?.inverse()
    if (!inverse || !Number.isFinite(inverse.a)) return
    const start = new DOMPoint(event.clientX, event.clientY).matrixTransform(inverse)
    event.preventDefault()
    canvasRef.current?.focus({ preventScroll: true })
    canvasRef.current?.setPointerCapture(event.pointerId)
    selectLayer(layer)
    drag.current = { id: layer.id, pointerId: event.pointerId, start, yCorrection: Number(area?.dataset.artYScale) || 1, layer, scale, original: draft, moved: false }
  }

  function moveDrag(event: PointerEvent) {
    const active = drag.current
    if (!active || event.pointerId !== active.pointerId) return
    if (event.pointerType === 'mouse' && !(event.buttons & 1)) return stopDrag(event)
    const inverse = canvasRef.current?.querySelector<SVGGElement>('[data-print-area]')?.getScreenCTM()?.inverse()
    if (!inverse || !Number.isFinite(inverse.a)) return
    const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(inverse)
    const origin = active.layer
    const round = (n: number) => Math.round(n * 100) / 100
    const distance = (point: DOMPoint) => Math.hypot(point.x - origin.x, (point.y - origin.y) / active.yCorrection)
    const patch = active.scale
      ? { width: Math.min(150, Math.max(.1, round(origin.width * distance(p) / Math.max(.05, distance(active.start))))) }
      : dragPosition(round(origin.x + p.x - active.start.x), round(origin.y + p.y - active.start.y), snap && !event.altKey)
    active.moved = true
    setDraft(state => ({ ...state, layers: state.layers.map(layer => layer.id === active.id ? { ...layer, ...patch } : layer) }))
  }

  function dragPosition(x: number, y: number, magnetic = false) {
    // Keep the centre reachable, including seams and the hem beyond the guide.
    const area = placementArea(measurements, view, !!ownPhoto)
    const point = snapPlacement(x, y, area, magnetic)
    return {
      x: Math.max(area.x, Math.min(area.x + area.w, point.x)),
      y: Math.max(area.y, Math.min(area.y + area.h, point.y)),
    }
  }

  function startPan(event: PointerEvent<HTMLDivElement>) {
    if (drag.current || pan.current || (!panMode && event.button !== 1) || (event.button !== 0 && event.button !== 1)) return
    event.preventDefault()
    event.stopPropagation()
    const el = event.currentTarget
    el.setPointerCapture(event.pointerId)
    pan.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, left: el.scrollLeft, top: el.scrollTop }
  }

  function moveCanvas(event: PointerEvent<HTMLDivElement>) {
    const active = pan.current
    if (active?.pointerId === event.pointerId) {
      event.currentTarget.scrollLeft = active.left + active.x - event.clientX
      event.currentTarget.scrollTop = active.top + active.y - event.clientY
      return
    }
    moveDrag(event)
  }

  function stopCanvas(event: PointerEvent<HTMLDivElement>) {
    if (pan.current?.pointerId === event.pointerId) pan.current = undefined
    stopDrag(event)
  }

  function stopDrag(event: PointerEvent) {
    if (drag.current?.pointerId !== event.pointerId) return
    if (drag.current?.moved) {
      remember(drag.current.original)
      setDraft(state => ({ ...state, revision: (state.revision ?? 1) + 1, updatedAt: Date.now() }))
    }
    drag.current = undefined
  }

  function assertValidMeasurements() {
    const field = workspaceRef.current?.querySelector<HTMLInputElement>('input[aria-invalid="true"]')
    if (field) {
      const details = field.closest('details')
      if (details) details.open = true
      field.focus()
      throw new Error('Corrija o valor marcado antes de gerar o arquivo.')
    }
  }

  function transferFor(face: View) {
    return composeTransfer(draft.layers.filter(layer => layer.view === face), face, draft.garment, ppi)
  }

  function exportFile() {
    void action('Gerando arquivo…', async () => {
      assertValidMeasurements()
      const { downloadApproval, downloadApprovalView, downloadApprovalZip, downloadPrint, downloadPrintZip } = await import('./downloads')
      const pdf = format.endsWith('pdf')
      if (format === 'approval-zip') await downloadApprovalZip(draft, modeled)
      else if (format.startsWith('approval-view')) await downloadApprovalView(draft, view, modeled, pdf)
      else if (format.startsWith('approval')) await downloadApproval(draft, modeled, pdf, undefined, audience)
      else if (format === 'print-zip') {
        const transfers = VIEW_KEYS.filter(face => draft.layers.some(layer => layer.view === face)).map(transferFor)
        await downloadPrintZip(transfers, ppi, draft.title || GARMENTS[draft.garment].label)
      } else await downloadPrint(transferFor(view), ppi, pdf)
    })
  }

  function sendToSheet() {
    void action('Preparando a fila…', async () => {
      assertValidMeasurements()
      const parts = VIEW_KEYS.filter(face => draft.layers.some(layer => layer.view === face)).map(transferFor)
      const prepared = await Promise.all(parts.map(async part => {
        const hash = await crypto.subtle.digest('SHA-256', await part.file.arrayBuffer())
        return {
          file: part.file, widthCm: part.w, quantity: draft.quantity, transferGroup,
          transferKey: `${transferGroup}:${part.view}`, effectivePpi: part.effectivePpi,
          transferFingerprint: Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join(''),
        }
      }))
      const { added } = await importToSheet([], prepared, projectGroups)
      if (added !== parts.length) throw new Error('O lote não entrou na fila. Confira as artes e as medidas antes de tentar novamente.')
      toast({ title: 'Artes na fila', description: added ? `${added * draft.quantity} estampas em ${added} vista(s). Confira a fila e otimize o encaixe.` : 'As estampas deste mockup saíram da fila.' })
      navigate('/montar')
    })
  }

  const disabled = !!busy || !loaded
  const locked = disabled || saving || storageFailed || pendingText || !!batch.length || (!selected?.text && !!textValue.trim())
  const views = approvalViews(draft)
  useEffect(() => {
    if (loaded && tabs.names[tabs.active] !== draft.title) {
      const names = [...tabs.names]
      names[tabs.active] = draft.title
      update({ ...tabs, names })
    }
  }, [draft.title, loaded, tabs, update])
  useEffect(() => {
    workspaceRef.current?.querySelector('.order-list [aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [tabs.active])
  return (
    <main ref={workspaceRef} className="mockup-workspace">
      <div className="mockup-heading">
        <div className="mockup-inline flex-wrap">
          <h1>{draft.title || GARMENTS[draft.garment].label} · {draft.quantity} un.</h1>
          <span className="mockup-save-state" role="status">{!loaded ? 'Carregando projeto…' : storageFailed ? 'Falha ao salvar neste navegador' : saving ? 'Salvando projeto…' : 'Salvo neste navegador'}</span>
        </div>
        <div className="mockup-heading-actions">
          {!!batch.length && <small>Indique os locais e adicione as artes à peça antes de enviar.</small>}
          {pendingText && <small>Atualize o texto para enviar.</small>}
          <input type="file" ref={quickImport} accept={ACCEPT_ART} multiple hidden aria-label="Selecionar imagem para o mockup" onChange={event => {
            addImagesToBatch(Array.from(event.currentTarget.files ?? []), true)
            event.currentTarget.value = ''
          }} />
          <Button size="sm" variant="outline" disabled={disabled} onClick={() => quickImport.current?.click()}><ImagePlus size={16} /> Selecionar imagem</Button>
          <Button size="sm" variant="outline" aria-label="Abrir biblioteca de fontes" disabled={disabled} onClick={() => setLeftPanel('art')}><Type size={16} /> Texto e fontes</Button>
          <Button size="sm" variant="outline" disabled={locked || tabs.names.length >= 100} onClick={() => changeCount(tabs.names.length + 1, true)}>+ Novo mockup</Button>
          <Button size="sm" variant="outline" disabled={disabled || pendingText || !!batch.length || (!draft.layers.length && !hasQueuedTransfer)} onClick={() => warnings.length ? sheetDialog.current?.showModal() : sendToSheet()}>
            {!draft.layers.length && hasQueuedTransfer ? 'Retirar artes do projeto da folha' : 'Enviar para Montar Folha'} <ArrowRight className="ml-2 h-4 w-4" />
          </Button>
          <Button size="sm" disabled={disabled || pendingText || !!batch.length} onClick={() => {
            try { assertValidMeasurements(); setDownloadOpen(true) }
            catch (err) { toast({ title: String(err), variant: 'destructive' }) }
          }}><ArrowDownToLine /> Baixar mockup</Button>
        </div>
      </div>

      {tabs.names.length > 1 && <fieldset className="order-bar" disabled={locked}>
        <label>Mockups abertos
          <select value={tabs.count} onChange={e => changeCount(Number(e.target.value))}>
            {Array.from({ length: 100 }, (_, i) => <option key={i} value={i+1}>{i+1}</option>)}
          </select>
        </label>
        <div className="order-list">{tabs.names.slice(0, tabs.count).map((title, i) =>
          <button key={i} type="button" aria-pressed={tabs.active === i} onClick={() => update({ ...tabs, active: i })}>
            <b>{String(i+1).padStart(2, '0')}</b><span>{title || 'Mockup ' + (i+1)}</span>
          </button>)}</div>
        <small>Reduzir a quantidade só oculta abas.</small>
      </fieldset>}
      <fieldset disabled={disabled} className="mockup-grid mockup-docked" data-left={leftPanel ?? 'closed'} data-right={rightPanel ?? 'closed'}>
        <aside className="mockup-controls mockup-left">
          <nav className="mockup-tool-rail" aria-label="Ferramentas de desenho">
            <button type="button" title="Seleção" aria-label="Selecionar arte" onClick={()=>{setPanMode(false);setLeftPanel(null)}}><MousePointer2 size={19}/></button>
            <button type="button" title="Peça e medidas" aria-label="Peça e medidas" aria-pressed={leftPanel==='piece'} onClick={()=>setLeftPanel(p=>p==='piece'?null:'piece')}><Shirt size={19}/></button>
            <button type="button" title="Cores da peça" aria-label="Cores da peça" aria-pressed={leftPanel==='colors'} onClick={()=>setLeftPanel(p=>p==='colors'?null:'colors')}><Palette size={19}/></button>
            <button type="button" title="Importar artes e texto" aria-label="Importar artes e texto" aria-pressed={leftPanel==='art'} onClick={()=>setLeftPanel(p=>p==='art'?null:'art')}><ImagePlus size={19}/></button>
            <div className="mockup-rail-divider"/>
            {selected && <>
            <button type="button" title="Cortar retangular" aria-label="Cortar retangular" disabled={!selected || pendingText} onClick={()=>openRetouch('box')}><Crop size={19}/></button>
            <button type="button" title="Recorte circular" aria-label="Recorte circular" disabled={!selected || pendingText} onClick={()=>openRetouch('circle')}><Circle size={19}/></button>
            <button type="button" title="Recorte livre" aria-label="Recorte livre" disabled={!selected || pendingText} onClick={()=>openRetouch('polygon')}><PenTool size={19}/></button>
            <button type="button" title="Borracha" aria-label="Borracha" disabled={!selected || pendingText} onClick={()=>openRetouch('erase')}><Eraser size={19}/></button>
            <button type="button" title="Pintar imagem" aria-label="Pintar imagem" disabled={!selected || pendingText} onClick={()=>openRetouch('paint')}><Paintbrush size={19}/></button>
            <div className="mockup-rail-divider"/>
            </>}
            <button type="button" title="Criar círculo" aria-label="Criar círculo" disabled={pendingText} onClick={()=>insertShape('circle')}><Circle size={19} fill="currentColor"/></button>
            <button type="button" title="Criar quadrado" aria-label="Criar quadrado" disabled={pendingText} onClick={()=>insertShape('square')}><Square size={19} fill="currentColor"/></button>
            <button type="button" title="Criar retângulo" aria-label="Criar retângulo" disabled={pendingText} onClick={()=>insertShape('rectangle')}><RectangleHorizontal size={19} fill="currentColor"/></button>
            <input type="color" title="Cor das formas" aria-label="Cor das formas" value={shapeColor} onChange={e=>setShapeColor(e.target.value)}/>
          </nav>
          <div className="mockup-left-panel" data-panel={leftPanel ?? 'closed'}>
          <div data-section="piece">
          <Card title="Peça">
            <label className="mockup-field"><span>Nome do pedido</span><Input value={draft.title} maxLength={90} placeholder="Opcional" onChange={event => setDraft({ ...draft, title: event.target.value, updatedAt: Date.now() })} /></label>
            <label className="mockup-field"><span>Modelo de camiseta</span>
              <select value={draft.garment} onChange={event => {
                const garment = event.target.value as Garment
                updateProfile(garment, draft.sizes[garment])
              }}>
                {Object.entries(GARMENTS).map(([key, item]) => <option key={key} value={key}>{item.label}</option>)}
              </select>
            </label>
            {draft.garment === 'polo' && <label className="mockup-field"><span>Modelagem</span>
              <select aria-label="Modelagem" value={fitted ? 'fitted' : 'regular'} onChange={event => {
                const female = event.target.value === 'fitted'
                const [width, height] = SIZE_CHART.polo[female ? 'Feminina M' : 'M']
                updateProfile('polo', { ...measurements, width, height }, female ? 'fitted' : 'regular')
              }}>
                <option value="regular">Masculina</option><option value="fitted">Feminina</option>
              </select>
            </label>}
            <NumberField title="Quantidade de camisetas" integer min={1} max={10000} value={draft.quantity} onChange={quantity => commit({ ...draft, quantity })} />
            <label className="mockup-field"><span>Tamanho FBS</span>
              <select value={chartSize(draft.garment, measurements) ?? ''} onChange={event => {
                const grade: Record<string, readonly [number, number]> = SIZE_CHART[draft.garment]
                const size = grade[event.target.value]
                const fit = draft.garment === 'polo' ? (event.target.value.startsWith('Feminina') ? 'fitted' : 'regular') : draft.poloFit
                if (size) updateProfile(draft.garment, { ...measurements, width: size[0], height: size[1] }, fit)
              }}>
                <option value="" disabled>Personalizado</option>
                {Object.entries(SIZE_CHART[draft.garment]).map(([name,[w,h]]) => <option value={name} key={name}>{name} · {w} × {h} cm</option>)}
              </select>
            </label>
            <details className="mockup-details">
              <summary>Medidas de referência</summary>
              <p>A grade indica a peça de produção. A foto usa a base padrão do corte. As medidas da arte são mantidas.</p>
              <div className="mockup-pair">
                <NumberField title="Largura (cm)" min={20} max={110} value={measurements.width} onChange={width => updateMeasurement('width', width)} />
                <NumberField title="Altura (cm)" min={25} value={measurements.height} onChange={height => updateMeasurement('height', height)} />
                <NumberField title="Manga (cm)" min={8} max={45} value={measurements.sleeve} onChange={sleeve => updateMeasurement('sleeve', sleeve)} />
              </div>
              <div className="mockup-pair">
                <NumberField title="Área útil da manga — largura (cm)" min={1} max={45} value={measurements.sleeveWidth}
                  placeholder={`${fmt(sizeFor(measurements, 'left').w)} (estimativa)`} onChange={width => updateMeasurement('sleeveWidth', width)} onClear={() => updateMeasurement('sleeveWidth', undefined)} />
                <NumberField title="Área útil da manga — altura (cm)" min={1} max={45} value={measurements.sleeveHeight}
                  placeholder={`${fmt(sizeFor(measurements, 'left').h)} (estimativa)`} onChange={height => updateMeasurement('sleeveHeight', height)} onClear={() => updateMeasurement('sleeveHeight', undefined)} />
              </div>
              <NumberField title="Margem da área até a barra da manga (cm)" min={0} max={20} value={measurements.sleeveHemGap} placeholder="A medir"
                onChange={gap => updateMeasurement('sleeveHemGap', gap)} onClear={() => updateMeasurement('sleeveHemGap', undefined)} />
              {VIEW_KEYS.filter(face=>!isSleeve(face)||draft.layers.some(l=>l.view===face)).map(face => {
                const key = face === 'front' ? 'frontNeckGap' : 'backNeckGap'
                return <NumberField key={key} title={`${VIEWS[face]} — da borda inferior da gola à linha superior da guia (cm)`}
                  min={-20} max={40} value={measurements[key]} placeholder="A medir"
                  onChange={value => updateMeasurement(key, value)} onClear={() => updateMeasurement(key, undefined)} />
              })}
              <p>Cotas da gola pendentes até registrar a distância até o topo da guia. Use valor negativo se o topo da guia estiver acima da gola.</p>
              <p>Use a peça aberta. {measurements.sleeveWidth && measurements.sleeveHeight ? 'Área útil informada para as mangas.' : 'A área útil das mangas é estimada até você informar largura e altura medidas.'}</p>
              {(['left', 'right'] as const).map(side => {
                const values = measurements.sleeveBySide?.[side]
                const effective = sleeveMeasurements(measurements, side)
                const size = sizeFor(measurements, side)
                return <details key={side} className="mockup-details">
                  <summary>{VIEWS[side]} de quem veste</summary>
                  <NumberField title={`${VIEWS[side]} — largura útil (cm)`} min={1} max={45} value={values?.width}
                    placeholder={`${fmt(size.w)} (${effective.width === undefined ? 'estimativa' : 'geral'})`}
                    onChange={value => updateSleeve(side, 'width', value)} onClear={() => updateSleeve(side, 'width', undefined)} />
                  <NumberField title={`${VIEWS[side]} — altura útil (cm)`} min={1} max={45} value={values?.height}
                    placeholder={`${fmt(size.h)} (${effective.height === undefined ? 'estimativa' : 'geral'})`}
                    onChange={value => updateSleeve(side, 'height', value)} onClear={() => updateSleeve(side, 'height', undefined)} />
                  <NumberField title={`${VIEWS[side]} — distância até a barra (cm)`} min={0} max={20} value={values?.hemGap}
                    placeholder={effective.hemGap === undefined ? 'A medir' : `${fmt(effective.hemGap)} (geral)`}
                    onChange={value => updateSleeve(side, 'hemGap', value)} onClear={() => updateSleeve(side, 'hemGap', undefined)} />
                </details>
              })}
            </details>
          </Card>

          </div><div data-section="colors"><Card title="Cores da peça">
            <label className="mockup-field"><span>Área a colorir</span>
              <select value={selectedPart} onChange={event => setColorPart(event.target.value as keyof typeof COLOR_LABELS)}>
                {Object.entries(COLOR_LABELS).filter(([part]) => !['trim', 'cuffs', 'buttons'].includes(part) || draft.garment === 'polo').map(([part, label]) => <option key={part} value={part}>{label}</option>)}
              </select>
            </label>
            {draft.garment === 'polo' && <Button variant="outline" size="sm" onClick={() =>
              commit({ ...draft, colors: { ...draft.colors, polo: { ...POLO_NAVY_TURQUOISE } } })}>Marinho e turquesa</Button>}
            <div className="mockup-swatches">
              {SWATCHES.map(([label, hex]) => <button key={hex} type="button" aria-label={label} title={label} aria-pressed={currentColor === hex}
                style={{ background: hex }} onClick={() => setPieceColor(hex)} />)}
            </div>
            <div className="mockup-inline">
              <input type="color" aria-label="Cor personalizada" value={currentColor} onChange={event => setPieceColor(event.target.value)} />
              <span>{currentColor.toUpperCase()}</span>
              <Button size="sm" variant="ghost" onClick={() => commit({ ...draft, colors: { ...draft.colors, [draft.garment]: { ...DEFAULT_COLORS } } })}>Restaurar</Button>
            </div>
          </Card>

          </div><div data-section="art"><Card title="Inserir arte">
            <input ref={fileRef} type="file" multiple accept={ACCEPT_ART} aria-label="Arquivo de arte" hidden onChange={event => {
              addImagesToBatch(Array.from(event.target.files ?? []))
              event.currentTarget.value = ''
            }} />
            <Button variant="outline" className="w-full justify-start gap-2" onClick={() => fileRef.current?.click()}><ImagePlus size={17} /> Importar artes</Button>
            {batch.map((item, index) => <div key={index} className="mockup-inline">
              <div className="w-9"><ArtThumbnail svg={item.art.artwork} /></div>
              <label className="mockup-field"><span>{item.art.name}</span>
                <select aria-label={`Local de ${item.art.name}`} value={item.face} onChange={event => setBatch(previous => previous.map((row, i) => i === index ? { ...row, face: event.target.value as View | '' } : row))}>
                  <option value="">Indicar local</option>
                  {VIEW_KEYS.map(face => <option key={face} value={face}>{face === 'front' ? 'Peito' : VIEWS[face]}</option>)}
                </select>
              </label>
              <button type="button" aria-label={`Remover ${item.art.name}`} onClick={() => setBatch(previous => previous.filter((_, i) => i !== index))}><Trash2 size={15} /></button>
            </div>)}
            {!!batch.length && <Button disabled={pendingText || batch.some(item => !item.face)} onClick={() => applyBatch()}>Adicionar artes à peça</Button>}
            {importErrors.map((error, index) => <p key={index} role="alert">{error}</p>)}
            <label className="mockup-field"><span>Texto da estampa</span>
              <textarea value={textValue} onChange={event => setTextValue(event.target.value)} placeholder="Digite uma frase ou nome" maxLength={160} rows={2} />
            </label>
            <div className="mockup-inline">
              <select aria-label="Fonte" value={font} onChange={event => setFont(event.target.value as Font)}>
                {Object.entries(FONT_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                {localFonts.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}
                {font.startsWith('local:')&&!localFonts.some(f=>f.id===font)&&<option value={font}>Fonte local indisponível</option>}
              </select>
              <input type="color" aria-label="Cor do texto" value={ink} onChange={event => setInk(event.target.value)} />
            </div>
            <input ref={fontInput} type="file" accept=".ttf,.otf,.woff" multiple hidden aria-label="Arquivos de fontes" onChange={e=>{const files=Array.from(e.currentTarget.files??[]);e.currentTarget.value='';void action('Importando fontes…',async()=>{const result=await importCustomFonts(files);setLocalFonts(result.fonts);setFontMessage(result.errors.length?result.errors.join(' · '):result.fonts.length+' fontes locais disponíveis.');if(result.fonts.length)setFont(result.fonts[result.fonts.length-1].id)})}}/>
            <Button size="sm" variant="outline" onClick={()=>fontInput.current?.click()}>Importar fontes TTF / OTF / WOFF</Button>
            {fontMessage&&<p role="status">{fontMessage}</p>}
            <div className="mockup-pair">
              <label className="mockup-field"><span>Alinhamento do texto</span>
                <select value={alignment} onChange={event => setAlignment(event.target.value as TextAlignment)}>
                  <option value="left">Esquerda</option><option value="center">Centro</option><option value="right">Direita</option>
                </select>
              </label>
              <NumberField title="Entrelinhas" min={0.8} max={3} value={lineSpacing} onChange={setLineSpacing} />
            </div>
            <Button variant="outline" className="w-full justify-start gap-2" disabled={!textValue.trim()} onClick={() => addText(!!editText)}><Type size={16} />{editText ? 'Atualizar texto' : 'Inserir texto'}</Button>
            {selected && pendingText && <Button variant="ghost" size="sm" onClick={() => applySelection(selected)}>Restaurar texto salvo</Button>}
            {textError && <p role="alert">{textError}</p>}
          </Card></div></div>
        </aside>

        <section className={'mockup-stage' + (expanded ? ' mockup-stage-expanded' : '')}>
          <div className="mockup-stage-bar">
            <div className="mockup-mode" aria-label="Tipo de prévia">
              <button type="button" aria-pressed={!modeled} onClick={() => commit({ ...draft, modeled: false })}><Shirt size={15} /> Estúdio</button>
              <button type="button" aria-pressed={modeled && !female} onClick={() => commit({ ...draft, modeled: true, femaleModel: false })}><UserRound size={15} /> {draft.garment === 'basic' ? 'Homem' : 'Com modelo'}</button>
              {draft.garment === 'basic' && <button type="button" aria-pressed={modeled && female} onClick={() => commit({ ...draft, modeled: true, femaleModel: true })}><UserRound size={15} /> Mulher</button>}
            </div>
          <div className="mockup-views" aria-label="Vistas da camiseta">
            {VIEW_KEYS.map(face => <button type="button" key={face} aria-pressed={face === view} onClick={() => changeView(face)}>
              {VIEWS[face]} {draft.layers.some(layer => layer.view === face) && <span aria-label="com arte">•</span>}
            </button>)}
          </div>
            <div className="mockup-inline">
              <button type="button" className="mockup-icon" title="Desfazer" aria-label="Desfazer" disabled={!history.current.length} onClick={() => undo()}><Undo2 size={17} /></button>
              <button type="button" className="mockup-icon" title="Refazer" aria-label="Refazer" disabled={!future.current.length} onClick={() => undo(true)}><Redo2 size={17} /></button>
            </div>
          </div>
          {!!draft.layers.length && <div className="mockup-art-access" role="group" aria-label="Editor e exportação individual">
            <label><select aria-label="Escolher arte para editar" value={selected?.id ?? ''} disabled={pendingText} onChange={event=>{
              const layer=draft.layers.find(l=>l.id===event.target.value && !lockedIds.includes(l.id) && !hiddenIds.includes(l.id));
              if(layer){setView(layer.view);applySelection(layer);setPanMode(false)}else clearTextSelection()
            }}><option value="">Selecione uma arte</option>{draft.layers.filter(l=>!lockedIds.includes(l.id)&&!hiddenIds.includes(l.id)).map(l=><option key={l.id} value={l.id}>{VIEWS[l.view]} · {l.name}</option>)}</select></label>
            {selected && <>
            <button type="button" disabled={pendingText} onClick={()=>setArtEditor(true)}><PenTool size={16}/> Editar arte</button>
            <button type="button" className="mockup-art-primary" disabled={pendingText} title="PNG transparente · 600 PPI na medida da arte" onClick={() => void action('Preparando estampa…', async () => {
              assertValidMeasurements()
              await downloadSelectedArtwork(selected, 'print', draft.garment, 600)
            })}><ArrowDownToLine size={16}/> Baixar só a arte</button>
            <button type="button" disabled={!selected||locked} onClick={()=>{if(selected){passLayerToGraphic(selected,orderKey);navigate("/editor")}}}>Editar fora do mockup</button>
            </>}
          </div>}
          <div className="mockup-zoom" role="group" aria-label="Zoom do mockup">
            {selected && <button type="button" className="zoom-art" disabled={zoomLocked} onClick={() => zoomAt('fit')}>Ampliar arte</button>}
            <button type="button" aria-label="Diminuir zoom" disabled={zoomLocked} onClick={() => zoomAt(zoom / 1.25)}>−</button>
            <input type="range" aria-label="Zoom" min="50" max="1200" step="10" value={zoom} disabled={zoomLocked} onChange={e => zoomAt(Number(e.target.value))} />
            <button type="button" aria-label="Aumentar zoom" disabled={zoomLocked} onClick={() => zoomAt(zoom * 1.25)}>+</button>
            <output>{zoom}%</output>
            <button type="button" onClick={() => setCamera({ zoom: 100, x: .5, y: .5, dx: .5, dy: .5 })} title="Voltar à peça inteira (100%)">Cancelar zoom</button>
            <button type="button" aria-pressed={zoomLocked} title="Bloquear a roda do mouse e controles de ampliação" onClick={()=>setZoomLocked(v=>!v)}>{zoomLocked?<Lock size={14}/>:<Unlock size={14}/>} {zoomLocked?'Destravar zoom':'Travar zoom'}</button>
            <button type="button" aria-pressed={panMode} onClick={() => setPanMode(value => !value)}>{panMode ? 'Mão ativa' : 'Mão / mover tela'}</button>
            <button type="button" aria-pressed={expanded} onClick={() => setExpanded(value => !value)}>{expanded ? 'Sair da tela cheia' : 'Tela cheia'}</button>
            <button type="button" aria-pressed={compareViews} onClick={() => setCompareViews(value => !value)}>Ver frente e costas</button>
          </div>
          <div data-torso={!isSleeve(view) && !ownPhoto} ref={canvasRef} tabIndex={-1} className={`mockup-stage-canvas${draggingOver ? ' drop-active' : ''}`} style={{ overflow: 'auto', touchAction: panMode ? 'none' : 'pan-x pan-y' }} data-pan={panMode}
            onPointerDownCapture={startPan} onPointerMove={moveCanvas} onPointerUp={stopCanvas} onPointerCancel={stopCanvas} onLostPointerCapture={stopCanvas}
            onDragOver={event => { event.preventDefault(); setDraggingOver(true) }}
            onDragLeave={() => setDraggingOver(false)}
            onDrop={event => { event.preventDefault(); setDraggingOver(false); addImagesToBatch(Array.from(event.dataTransfer.files), true) }}>
            <div data-zoom-surface="" onDoubleClick={e => { if (e.target instanceof Element && e.target.closest("[data-layer]")) zoomAt("fit") }} style={{ width: viewport.w ? viewport.w * zoom / 100 : '100%', height: viewport.h ? viewport.h * zoom / 100 : '100%', margin: zoom <= 100 ? 'auto' : 0, display: 'grid', placeItems: 'center', gridTemplate: 'minmax(0, 1fr) / minmax(0, 1fr)' }}>
              <GarmentPreview draft={previewDraft} view={view} modeled={modeled} selected={selected?.id} guides={guides} rulers={rulers} paper={guides ? paper : undefined} onPointerDown={startDrag} />
            </div>
            {busy && <div className="mockup-loading" role="status">{busy}</div>}
          </div>
          {compareViews && !expanded && <div className="mockup-compare">{VIEW_KEYS.filter(face=>!isSleeve(face)||draft.layers.some(l=>l.view===face)).map(face => <button key={face} type="button" aria-pressed={view === face} onClick={() => changeView(face)}><span>{VIEWS[face]} {draft.layers.some(l=>l.view===face) ? "· com arte" : ""}</span><GarmentPreview draft={previewDraft} view={face} modeled={modeled} /></button>)}</div>}
          {modeled && fitted && <PhotoCalibrationPanel key={`${view}:${measurements.width}:${measurements.height}`} draft={draft} view={view}
            onSave={photo => commit({ ...draft, referencePhotos: { ...draft.referencePhotos, [view]: photo } })} />}
          <details className="mockup-details mockup-options">
            <summary>Guias, réguas e fundo das fotos</summary>
            <div className="mockup-editor-tools">
              <label><input type="checkbox" checked={guides} onChange={event => setGuides(event.target.checked)} /> Guias</label>
              <button type="button" aria-pressed={rulers} onClick={() => setRulers(value => !value)}>Réguas cm</button>
              <button type="button" aria-pressed={snap} onClick={() => setSnap(value => !value)}>Ímã central</button>
            </div>
          <div className="mockup-paper-controls" aria-label="Fundo da apresentação">
            <label>Fundo das fotos <select aria-label="Fundo das fotos" value={[DEFAULT_BACKGROUND, '#ffffff', 'transparent'].includes(presentationBackground(draft)) ? presentationBackground(draft) : 'custom'} onChange={event => commit({ ...draft, presentationBackground: event.target.value === 'custom' ? '#e8dfd2' : event.target.value })}>
              <option value={DEFAULT_BACKGROUND}>Cinza</option><option value="#ffffff">Branco</option><option value="transparent">Transparente</option><option value="custom">Personalizado</option>
            </select></label>
            <label>Cor personalizada <input type="color" aria-label="Cor personalizada do fundo" value={presentationBackground(draft) === 'transparent' ? DEFAULT_BACKGROUND : presentationBackground(draft)} onChange={event => commit({ ...draft, presentationBackground: event.target.value })} /></label>
            <small>{ownPhoto ? 'A foto própria mantém o fundo da captura. Use um PNG transparente para trocar o fundo da foto.' : 'A cor é aplicada à prévia e às exportações. Transparência no PNG; o papel do PDF permanece branco.'}</small>
          </div>
          <div className="mockup-paper-controls">
            <label>Guia de tamanho <select aria-label="Guia de tamanho" value={paper.format} onChange={event => commit({ ...draft, paperGuide: { ...paper, format: event.target.value as 'A4' | 'A3' } })}><option value="A4">A4 · 21 × 29,7 cm</option><option value="A3">A3 · 29,7 × 42 cm</option></select></label>
            <label><input type="checkbox" checked={paper.landscape} onChange={event => commit({ ...draft, paperGuide: { ...paper, landscape: event.target.checked } })} /> Paisagem</label>
            <button type="button" disabled={!selected} onClick={() => {
              if (selected) patchLayer({ width: fitToPaper(selected.ratio, paper, selected.angle) })
            }}>Ajustar arte à {paper.format}</button>
            <small>Ative Guias para ver o quadro. Escolher a folha não redimensiona a arte. {fmt(paperSize(paper).w)} × {fmt(paperSize(paper).h)} cm.</small>
          </div>
          </details>
          <footer className="mockup-stage-footer">
            {modeled && fitted && !ownPhoto && <span>Vista ilustrativa da polo. Cadastre a foto própria desta vista para mostrar a peça vestida.</span>}
            <span>Área de aplicação {fmt(dimensions.w)} × {fmt(dimensions.h)} cm</span>
            <span>Prévia ilustrativa · medidas da arte plana</span>
          </footer>
        </section>

        <aside className="mockup-controls mockup-right">
          <nav className="mockup-right-tabs" aria-label="Painéis de propriedades">
            <button type="button" aria-pressed={rightPanel==='edit'} aria-label="Camadas" title="Camadas e propriedades" onClick={()=>setRightPanel(p=>p==='edit'?null:'edit')}><Layers size={17}/><span>Camadas</span></button>
            <button type="button" aria-pressed={rightPanel==='export'} aria-label="Ficha e PDF" title="Ficha, PDF e outros formatos" onClick={()=>setRightPanel(p=>p==='export'?null:'export')}><ArrowDownToLine size={17}/><span>Ficha e PDF</span></button>
            <button type="button" aria-label={rightPanel?'Recolher painel direito':'Abrir painel direito'} onClick={()=>setRightPanel(p=>p?null:'edit')}>{rightPanel?<PanelRightClose size={17}/>:<PanelRightOpen size={17}/>}</button>
          </nav>
          <div className="mockup-right-content" data-panel="edit">
          {!draft.layers.length ? <Card title="Montar mockup">
            <Button variant="outline" onClick={() => setLeftPanel('piece')}><Shirt size={16} /> Modelo e tamanho</Button>
            <Button variant="outline" onClick={() => setLeftPanel('colors')}><Palette size={16} /> Cor da camiseta</Button>
            <p>Escolha a vista e arraste a imagem para a camiseta.</p>
          </Card> : <Card title={`Camadas · ${draft.layers.length}`}>
            {hiddenIds.length > 0 && <p className="mockup-warning">Artes ocultas também saem na aprovação e na impressão.</p>}
            {currentLayers.length > 1 && <>
            <div className="mockup-presets">
              <button type="button" disabled={pendingText || currentLayers.filter(l => !lockedIds.includes(l.id) && !hiddenIds.includes(l.id)).length < 2} onClick={() => distributeCurrent('x')}>Distribuir horizontal</button>
              <button type="button" disabled={pendingText || currentLayers.filter(l => !lockedIds.includes(l.id) && !hiddenIds.includes(l.id)).length < 2} onClick={() => distributeCurrent('y')}>Distribuir vertical</button>
            </div>
            </>}
            {(allViews || currentLayers.length < draft.layers.length) && <div className="mockup-library">
              <button type="button" aria-pressed={!allViews} onClick={() => setAllViews(false)}>Nesta vista</button>
              <button type="button" aria-pressed={allViews} onClick={() => setAllViews(true)}>Todas ({draft.layers.length})</button>
            </div>}
            {isSleeve(view) && <p>O lado é o de quem veste a peça.</p>}
            {!currentLayers.length && !allViews && <p>Sem estampa em {VIEWS[view].toLowerCase()}.</p>}
            {(allViews ? draft.layers : currentLayers).map(layer => <div key={layer.id} className="mockup-asset">
              <button type="button" className="mockup-layer" aria-pressed={layer.id === activeId} disabled={lockedIds.includes(layer.id) || hiddenIds.includes(layer.id) || (pendingText && view !== layer.view)}
                onClick={() => { setView(layer.view); selectLayer(layer) }}>
                <ArtThumbnail svg={layer.artwork} />
                <span>{allViews && <strong>{VIEWS[layer.view]} · </strong>}{layer.name}</span>
              </button>
              <button type="button" className="mockup-trash" title="Excluir arte" aria-label={`Excluir ${layer.name} de ${VIEWS[layer.view]}`}
                disabled={lockedIds.includes(layer.id) || (pendingText && layer.id !== activeId)} onClick={() => removeLayer(layer.id)}><Trash2 size={16} /></button>
              <div className="mockup-layer-actions">
                <button type="button" disabled={pendingText} aria-pressed={hiddenIds.includes(layer.id)} onClick={() => { setHiddenIds(ids => ids.includes(layer.id) ? ids.filter(id => id !== layer.id) : [...ids, layer.id]); if (activeId === layer.id) clearTextSelection() }}>{hiddenIds.includes(layer.id) ? 'Mostrar' : 'Ocultar'}</button>
                <button type="button" disabled={pendingText} aria-pressed={lockedIds.includes(layer.id)} onClick={() => { setLockedIds(ids => ids.includes(layer.id) ? ids.filter(id => id !== layer.id) : [...ids, layer.id]); if (activeId === layer.id) clearTextSelection() }}>{lockedIds.includes(layer.id) ? 'Desbloquear' : 'Bloquear'}</button>
                {draft.layers.filter(item => item.view === layer.view).length > 1 && <>
                <button type="button" aria-label="Trazer camada à frente" disabled={pendingText || lockedIds.includes(layer.id)} onClick={() => { const layers = moveLayerOrder(draft.layers, layer.id, 1); if (layers !== draft.layers) commit({ ...draft, layers }) }}>↑</button>
                <button type="button" aria-label="Enviar camada para trás" disabled={pendingText || lockedIds.includes(layer.id)} onClick={() => { const layers = moveLayerOrder(draft.layers, layer.id, -1); if (layers !== draft.layers) commit({ ...draft, layers }) }}>↓</button>
                </>}
              </div>
            </div>)}
            {draft.layers.length > 1 && <button type="button" className="mockup-clear" disabled={pendingText || lockedIds.some(id => draft.layers.some(l => l.id === id))}
              onClick={() => {
                if (!window.confirm(`Remover as ${draft.layers.length} artes de todas as vistas? O Studio e a fila DTF serão preservados.`)) return
                commit({ ...draft, layers: [] })
                clearTextSelection()
              }}>Limpar artes do mockup</button>}
            {selected && <div className="mockup-inline">
              <Button variant="ghost" size="sm" aria-label="Duplicar camada" disabled={pendingText} onClick={() => {
                const clone = { ...selected, id: crypto.randomUUID(), x: selected.x + 1, y: selected.y + 1 }
                commit({ ...draft, layers: [...draft.layers, clone] })
                selectLayer(clone)
              }}><Copy size={15} /> Duplicar</Button>
              {editText && <Button variant="ghost" size="sm" onClick={() => pendingText ? addText(true, clearTextSelection) : clearTextSelection()}>Novo texto</Button>}
            </div>}
          </Card>}

          {selected && <Card key={selected.id} title="Medida e posição">
            {selected.shape && <label className="mockup-inline">Cor da forma <input type="color" aria-label="Cor da forma selecionada" value={selected.shapeColor ?? '#202025'} onChange={e=>{if(selected.shape)patchLayer(shapeArtwork(selected.shape,e.target.value))}}/></label>}
            <label className="mockup-field"><span>Local da arte</span>
              <select value={view} onChange={event => {
                const face = event.target.value as View
                if (pendingText) {
                  addText(true, () => setView(face), face)
                  return
                }
                const area = sizeFor(measurements, face)
                const moved = { ...selected, view: face }
                patchLayer({ view: face, ...guidedPosition(moved, area, draft.garment, area.w / 2, area.h / 3) })
                setView(face)
              }}>{VIEW_KEYS.map(face => <option key={face} value={face}>{VIEWS[face]}</option>)}</select>
            </label>
            <div className="mockup-pair">
              <NumberField title="Largura (cm)" value={selected.width} onChange={width => patchLayer({ width })} />
              <NumberField title="Altura (cm)" value={selected.width * selected.ratio} onChange={height => patchLayer({ width: height / selected.ratio })} />
              <NumberField title="Centro X (cm)" min={-150} value={selected.x} onChange={x => patchLayer({ x })} />
              <NumberField title="Centro Y (cm)" min={-150} value={selected.y} onChange={y => patchLayer({ y })} />
              <NumberField title="Rotação (°)" min={-360} max={360} value={selected.angle} onChange={angle => patchLayer({ angle })} />
            </div>
            {!selected.text && <>
              <details className="mockup-details">
                <summary>Ajustar margens transparentes</summary>
              <label className="mockup-field"><span>Limite do recorte visível</span><select aria-label="Limite do recorte visível" value={selected.trimAlpha ?? 0} onChange={event => {
                const alpha = Number(event.target.value)
                void action('Conferindo área visível…', async () => patchLayer(await reframeArtwork(selected, alpha)))
              }}><option value="0">Preservar todos os pixels visíveis</option><option value="8">Ignorar resíduos abaixo de 3% nas bordas</option><option value="24">Ignorar resíduos abaixo de 9% nas bordas</option></select></label>
              <Button variant="outline" size="sm" onClick={() => void action('Conferindo área visível…', async () => patchLayer(await reframeArtwork(selected, selected.trimAlpha ?? 0)))}>Recalcular área visível</Button>
              <p>O recorte mantém a largura e ajusta a altura proporcionalmente. Use Desfazer para voltar.</p>
              </details>
              {selected.trimWarning && <p className="mockup-warning">{selected.trimWarning}</p>}
            </>}
            <div className="mockup-presets">
              <button type="button" onClick={() => placeAt('center')}>Centro</button>
              <button type="button" onClick={() => patchLayer({ x: dimensions.w / 2 })}>Centralizar X</button>
              <button type="button" onClick={() => patchLayer({ y: placementArea(measurements, view, !!ownPhoto).h / 2 })}>Centralizar Y</button>
              <button type="button" onClick={() => placeAt('top')}>{isSleeve(view) ? 'Topo' : view === 'back' ? 'Nuca' : 'Peito central'}</button>
              {view === 'front' && <button type="button" onClick={() => placeAt('left')}>Peito esquerdo</button>}
              {view === 'front' && <button type="button" onClick={() => placeAt('right')}>Peito direito</button>}
              <button type="button" onClick={() => placeAt('bottom')}>Barra</button>
            </div>
            {relevantPpi !== undefined && <p className={relevantPpi < 300 ? 'mockup-warning' : ''}>{Math.round(relevantPpi)} PPI efetivos na arte original</p>}
            {selected.rasterInSvg && <p className="mockup-warning">Este SVG contém uma imagem raster incorporada.</p>}
            {relevantPpi === undefined && !selected.rasterInSvg && <p>Arte vetorial · proporção travada</p>}
          </Card>}

          </div><div className="mockup-right-content" data-panel="export"><Card title="Exportar">
            {(warnHere || warnings.length > 0) && <p className="mockup-warning" role="status">Ajuste a posição ou a medida em {[...new Set(warnings.map(layer => VIEWS[layer.view]))].join(', ')}. Há artes fora da área ou sobre a abertura da polo.</p>}
            {nearEdge && <p role="status" className="mockup-warning">Arte próxima à borda da foto padrão. Confira se a prévia mostra a estampa inteira. A matriz DTF mantém a medida original.</p>}
            <label className="mockup-field"><span>Apresentação</span><select aria-label="Apresentação" value={audience} onChange={event => setAudience(event.target.value as ProofAudience)}>
              <option value="client">Aprovação do cliente</option><option value="designer">Ficha do designer</option>
            </select></label>
            {audience === 'client' && <div className="proof-picks">
              <strong>Fotos no PNG e PDF</strong>
              <button type="button" onClick={() => commit({ ...draft, enlargeAll: false, proofViews: undefined, hideDetails: false, showBackDetail: false, detailLayers: undefined })}>{draft.enlargeAll || draft.proofViews || draft.hideDetails || draft.showBackDetail || draft.detailLayers ? 'Voltar ao automático' : 'Automático · lados com arte'}</button>
              {VIEW_KEYS.map(face => <label key={face}><input type="checkbox" checked={views.includes(face)} disabled={views.length === 1 && views.includes(face)}
                onChange={() => commit({ ...draft, proofViews: views.includes(face) ? views.filter(v => v !== face) : [...views, face] })} /> {VIEWS[face]}</label>)}
              <label><input type="checkbox" checked={!!draft.enlargeAll} onChange={e => commit({ ...draft, enlargeAll: e.target.checked })} /> Ampliar todas as artes das vistas selecionadas</label>
              {!draft.enlargeAll && (['front', 'back'] as const).map(face => {
                if (!views.includes(face)) return null
                const choices = draft.layers.filter(l => l.view === face)
                const front = face === 'front'
                const enabled = front ? !draft.hideDetails : !!draft.showBackDetail
                const value = choices.find(l => l.id === draft.detailLayers?.[face])?.id ?? ''
                const side = front ? 'da frente' : 'das costas'
                if (!choices.length && !(front && draft.garment === 'polo')) return null
                return <div key={face} className="proof-detail">
                  <label><input type="checkbox" checked={enabled} onChange={e => commit(front
                    ? { ...draft, hideDetails: !e.target.checked }
                    : { ...draft, showBackDetail: e.target.checked })} /> Ampliar detalhes {side}</label>
                  {enabled && choices.length > 1 && <select aria-label={'Arte ampliada ' + side} value={value}
                    onChange={e => commit({ ...draft, detailLayers: { ...draft.detailLayers, [face]: e.target.value } })}>
                    <option value="">{front ? 'Automático · peito e barra' : 'Automático · primeira arte'}</option>
                    {choices.map((l, i) => <option key={l.id} value={l.id}>{i + 1} · {l.name} · {fmt(l.width)} cm</option>)}
                  </select>}
                </div>
              })}
              {draft.proofViews && draft.layers.some(layer => !views.includes(layer.view)) && <p className="mockup-warning">Há estampas ocultas na aprovação. A folha inclui todas.</p>}
            </div>}
            <label className="mockup-field"><span>Observação abaixo das fotos</span><textarea rows={3} maxLength={350} placeholder="M – estampa azul, G – estampa verde" value={draft.observation ?? ''} onChange={e => commit({ ...draft, observation: e.target.value })} /></label>
            <Button className="w-full gap-2" disabled={pendingText || !!batch.length} onClick={() => void action('Gerando PNG…', async () => {
              assertValidMeasurements()
              const { downloadApproval } = await import('./downloads')
              await downloadApproval(draft, modeled, false, undefined, audience)
            })}><ArrowDownToLine size={16} /> {audience === 'client' ? 'Baixar mockup completo — PNG' : 'Baixar ficha do designer — PNG'}</Button>
            <Button variant="outline" className="w-full" disabled={pendingText || !!batch.length} onClick={() => void action('Preparando prévia…', async () => {
              assertValidMeasurements()
              const { renderApproval } = await import('./downloads')
              const proof = await renderApproval(draft, modeled, audience)
              setApproval({ proof, url: URL.createObjectURL(proof.png) })
            })}>Prévia da prancha completa</Button>
            <details className="mockup-details"><summary>Outros formatos e resolução</summary>
            <label className="mockup-field"><span>Outros formatos</span><select aria-label="Outros formatos" value={format} onChange={event => setFormat(event.target.value as Format)}>
              {ART_FORMATS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select></label>
            {format.startsWith('print') && <label className="mockup-field"><span>Resolução de produção</span><select aria-label="Resolução de produção" value={ppi} onChange={event => setPpi(Number(event.target.value))}>
              <option value={300}>300 PPI</option><option value={600}>600 PPI</option>
            </select></label>}
            <Button variant="outline" className="w-full gap-2" disabled={pendingText || !!batch.length || exportBlocked} onClick={exportFile}><ArrowDownToLine size={16} /> Baixar arquivo</Button>
            </details>
            <Button variant="ghost" size="sm" disabled={locked || tabs.names.length >= 100} onClick={() => void action('Duplicando…', async () => {
              const copy = { ...draft, id: crypto.randomUUID(), title: (draft.title || 'Mockup') + ' (variante)', revision: 1, updatedAt: Date.now() }
              await saveDraft(copy, 'order:' + tabs.names.length)
              update({ names: [...tabs.names, copy.title], count: tabs.names.length + 1, active: tabs.names.length })
            })}><Copy className="mr-2 h-3.5 w-3.5" /> Duplicar como variante</Button>
          </Card></div>
        </aside>
      </fieldset>
      {downloadOpen && <MockupDownload draft={previewDraft} current={view} selected={selected} warnings={warnings} onClose={() => setDownloadOpen(false)} />}
      {artEditor && selected && <ArtEditor key={selected.id} layer={selected} garment={draft.garment} onClose={()=>setArtEditor(false)} onApply={patch=>{patchLayer(patch);applySelection({...selected,...patch});setArtEditor(false)}} onRetouch={tool=>{setArtEditor(false);openRetouch(tool)}}/>}
      {retouch && <StudioRetouch key={retouch.layer.id} initial={retouch.tool} original={retouch.blob} current={retouch.blob} recoverable printWidth={retouch.layer.width} onCancel={()=>setRetouch(undefined)} onSave={saveRetouch}/>}
      <dialog ref={sheetDialog} aria-label="Conferir as medidas para DTF" className="m-auto w-[min(94vw,470px)] rounded-xl bg-card p-5 text-card-foreground shadow-xl backdrop:bg-black/60">
        <h2 className="mb-3 font-bold">Conferir as medidas para DTF</h2>
        <p className="text-sm">Confira as artes que ultrapassam a área de aplicação ou a abertura da polo.</p>
        <ul className="my-3 max-h-[35vh] space-y-2 overflow-auto text-sm">
          {warnings.map(layer => {
            const area = sizeFor(measurements, layer.view)
            const sleeve = isSleeve(layer.view) ? sleeveMeasurements(measurements, layer.view) : undefined
            const estimated = !sleeve || sleeve.width == null || sleeve.height == null
            return <li key={layer.id} className="rounded-lg bg-muted p-2">
              <strong>{VIEWS[layer.view]} · {fmt(layer.width)} × {fmt(layer.width * layer.ratio)} cm</strong>
              <p>Área {estimated ? 'estimada' : 'informada'} de {fmt(area.w)} × {fmt(area.h)} cm</p>
            </li>
          })}
        </ul>
        <p className="text-sm">A folha recebe as matrizes completas nas medidas originais, inclusive as partes fora da foto. Confira a peça física antes de imprimir.</p>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={() => sheetDialog.current?.close()}>Voltar e ajustar</Button>
          <Button onClick={() => { sheetDialog.current?.close(); sendToSheet() }}>Enviar matrizes planas</Button>
        </div>
      </dialog>
      <dialog ref={approvalDialog} className="mockup-proof-dialog" aria-label="Prévia da prancha completa" onClose={() => setApproval(undefined)}>
        {approval && <>
          <div className="mockup-proof-actions">
            <Button type="button" onClick={() => void action('Baixando PNG…', async () => {
              const { downloadApproval } = await import('./downloads')
              await downloadApproval(draft, modeled, false, approval.proof)
            })}>Baixar PNG</Button>
            <Button type="button" variant="outline" onClick={() => void action('Gerando PDF…', async () => {
              const { downloadApproval } = await import('./downloads')
              await downloadApproval(draft, modeled, true, approval.proof)
            })}>Baixar PDF</Button>
            <Button type="button" variant="ghost" onClick={() => approvalDialog.current?.close()}>Fechar</Button>
          </div>
          <div className="mockup-proof-body"><img src={approval.url} alt="Prancha de aprovação com todas as vistas e medidas" /></div>
        </>}
      </dialog>
    </main>
  )
}
