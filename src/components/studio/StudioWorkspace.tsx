import { startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Type, Crop, Circle, Eraser, Upload, Paintbrush,
  Scissors,
  Sparkles,
  PenTool,
  Download,
  FileCode2,
  SendHorizonal,
  Loader2,
  Eye,
  X,
  CheckCircle2,
  Layers3,
  WandSparkles,
  CircleDot,
  Undo2,
  Palette,
  Shirt,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { toast } from '@/hooks/use-toast'
import { cn } from '@/lib/utils'
import { importToSheet } from '@/store/sheetDraft'
import { removeBackground, type BackgroundQuality } from '@/lib/imageTools/removeBackground'
import { enhanceImage, type EnhanceProfile } from '@/lib/imageTools/enhanceImage'
import { vectorizeToSvg, svgToPngBlob, type VectorizeFidelity, type VectorizePreset } from '@/lib/imageTools/vectorize'
import { printPng, printSize } from '@/lib/imageTools/printPng'
import { getMinimumHalftoneSpacing, type HalftoneMode } from '@/lib/imageTools/halftone'
import { downloadBlob, downloadText, loadImageFromBlob, canvasToBlob, withExtension } from '@/lib/imageTools/imageUtils'
import { EXPORT_PX_PER_CM } from '@/lib/constants'
import { computeContentBox, type ContentBox } from '@/lib/trimImage'
import { passArtToMockup, readLocalProject, saveLocalProject } from '@/components/mockup/draft'
import { VIEWS, VIEW_KEYS, type View } from '../mockup/garments'
import StudioRetouch, { type Tool } from './StudioRetouch'
import { PreviewBackground } from './PreviewBackground'
import { CHECKER, previewFill } from './previewFill'
import { QuickPrint } from './QuickPrint'
import StudioText from './StudioText'
import { newLayer, type TextLayer } from './textPath'
import { frameSize } from './frameSize'
import { PrintFrame } from './printFrame'
import type { StudioAsset, StudioUndo } from './studioTypes'
import { DEFAULT_SHIRT_SCREEN, screenGeometry, type ShirtScreen } from '@/lib/imageTools/shirtScreen'
import { processHalftone, type HalftoneJob } from '@/lib/imageTools/halftoneJob'

let studioLoaded = false
let studioWrite = Promise.resolve()
let sessionAssets: StudioAsset[] = []
let sessionSelection: string | null = null
type ScreenSize = Pick<StudioAsset,'printWidth'|'printPpi'|'paper'|'showFrame'|'fitPaper'|'placement'>
type AutoScreenRequest = { settings:ShirtScreen; size?:Partial<ScreenSize> }
type SavedAsset = Omit<StudioAsset, 'originalUrl' | 'resultUrl' | 'busy' | 'progress'>

function widthFor(asset: StudioAsset) {
  if (!asset.printWidth?.trim()) return undefined
  const width = Number(asset.printWidth.trim().replace(',', '.'))
  if (!Number.isFinite(width) || width <= 0) throw new Error(`Confira a largura em centímetros de ${asset.name}.`)
  return width
}

function snapshotStep(a:StudioAsset):StudioUndo {
  return {resultBlob:a.resultBlob,previewBlob:a.previewBlob,resultBounds:a.resultBounds,textLayer:a.textLayer,sourceWidth:a.sourceWidth,
    cropped:a.cropped,solidAlpha:a.solidAlpha,svg:a.svg,vectorSource:a.vectorSource,vectorPathCount:a.vectorPathCount,
    halftoneSvg:a.halftoneSvg,halftoneApplied:a.halftoneApplied,screen:a.screen,width:a.width,height:a.height}
}

function resultUrlFor(asset:SavedAsset|StudioAsset,originalUrl:string) {
  return !asset.previewBlob && asset.resultBlob===asset.originalFile ? originalUrl : URL.createObjectURL(asset.previewBlob ?? asset.resultBlob)
}

function releaseAsset(asset: StudioAsset) {
  URL.revokeObjectURL(asset.originalUrl)
  if (asset.resultUrl !== asset.originalUrl) URL.revokeObjectURL(asset.resultUrl)
}

const ACCEPTED = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'])

function loadDims(blob: Blob): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob)
    const img = new Image()
    img.onload = () => {
      resolve({ width: img.naturalWidth, height: img.naturalHeight })
      URL.revokeObjectURL(url)
    }
    img.onerror = () => {
      resolve({ width: 0, height: 0 })
      URL.revokeObjectURL(url)
    }
    img.src = url
  })
}

function yieldToPaint() {
  return new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
}

function fileFromAsset(asset: StudioAsset): File {
  if (asset.svg || asset.halftoneSvg) {
    return new File([asset.svg ?? asset.halftoneSvg ?? ''], withExtension(asset.name, 'svg'), { type: 'image/svg+xml' })
  }
  const type = asset.resultBlob.type || 'image/png'
  const extension = type === 'image/jpeg' ? 'jpg' : type === 'image/webp' ? 'webp' : 'png'
  return new File([asset.resultBlob], withExtension(asset.name, extension), { type })
}

function vectorFilename(asset: StudioAsset): string {
  const base = asset.name.replace(/\.[^./\\]+$/, '')
  return `${base}${asset.vectorSource === 'traced' ? '-vetor' : ''}.svg`
}

function halftoneFilename(asset: StudioAsset): string {
  return `${asset.name.replace(/\.[^./\\]+$/, '')}-halftone.svg`
}

function printablePreviewWidth(width: number) {
  return Math.max(2400, Math.min(6000, width * 3))
}

interface RangeControlProps {
  id: string
  label: string
  help: string
  value: number
  min: number
  max: number
  step?: number
  suffix?: string
  disabled?: boolean
  onChange: (value: number) => void
}

function RangeControl({ id, label, help, value, min, max, step = 1, suffix = '', disabled = false, onChange }: RangeControlProps) {
  return (
    <label htmlFor={id} title={help} className="block space-y-1.5">
      <span className="flex items-center justify-between gap-2 text-[11px] font-medium text-muted-foreground">
        {label}
        <output htmlFor={id} className="rounded-md border border-primary/15 bg-primary/5 px-1.5 py-0.5 font-semibold tabular-nums text-primary">
          {value}{suffix}
        </output>
      </span>
      <input
        id={id}
        title={help}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(Number(event.target.value))}
        className="fbs-range w-full"
      />
    </label>
  )
}

export default function StudioWorkspace() {
  const navigate = useNavigate()

  const [assets, setAssets] = useState<StudioAsset[]>(() => sessionAssets)
  const [selectedId, setSelectedId] = useState<string | null>(() => sessionSelection)
  const [advanced,setAdvanced]=useState(false)
  const [tool, setTool] = useState('')
  const [editing,setEditing] = useState<{layer:TextLayer; id?:string}>()
  const [pick,setPick] = useState(false)
  const [sample,setSample] = useState<{x:number;y:number;blob:Blob;color:string}>()
  const [tolerance, setTolerance] = useState(16)
  const [shadows, setShadows] = useState(false)
  const [holes, setHoles] = useState(false)
  const [invert, setInvert] = useState(false)
  const [bounds, setBounds] = useState<{ blob: Blob; box: ContentBox }>()
  const [enhanceScale, setEnhanceScale] = useState(2)
  const [enhanceProfile, setEnhanceProfile] = useState<EnhanceProfile>('balanced')
  const [vectorPreset, setVectorPreset] = useState<VectorizePreset>('logo')
  const [vectorFidelity, setVectorFidelity] = useState<VectorizeFidelity>('high')
  const [backgroundQuality, setBackgroundQuality] = useState<BackgroundQuality>('flat')
  const [halftoneMode, setHalftoneMode] = useState<HalftoneMode|'shirt'>('shirt')
  const [fabric,setFabric] = useState('#000000')
  const [lpi,setLpi] = useState(35)
  const [inkLimit,setInkLimit] = useState(DEFAULT_SHIRT_SCREEN.tolerance)
  const [cleanBackground,setCleanBackground]=useState(true)
  const [restoreInk,setRestoreInk]=useState(50)
  const [pixelGrid,setPixelGrid]=useState(true)
  const [autoQueue,setAutoQueue]=useState<string[]>([])
  const [scheduled,setScheduled]=useState<{id:string;request:AutoScreenRequest}>()
  const autoInputRef=useRef<HTMLInputElement>(null)
  const [halftoneDotSize, setHalftoneDotSize] = useState(12)
  const [halftoneSpacing, setHalftoneSpacing] = useState(18)
  const [halftoneAngle, setHalftoneAngle] = useState(22.5)
  const [halftoneIntensity, setHalftoneIntensity] = useState(100)
  const [halftoneColor, setHalftoneColor] = useState('#111111')
  const [showOriginal, setShowOriginal] = useState(false)
  const [compare, setCompare] = useState(false)
  const [previewBackground, setPreviewBackground] = useState('checker')
  const [zoom, setZoom] = useState(100)
  const [restored, setRestored] = useState(false)
  const [storageError, setStorageError] = useState(false)
  const [removed, setRemoved] = useState<{ items: StudioAsset[]; index: number }>()
  const [retouch, setRetouch] = useState<Tool | false>(false)
  const [dragOver, setDragOver] = useState(false)
  const abortPhoto = useRef<AbortController>()
  const abortHalftone = useRef<AbortController>()
  const [processingHalftone,setProcessingHalftone] = useState(false)
  const [processingPhoto, setProcessingPhoto] = useState(false)
  const [batchBusy, setBatchBusy] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const selected = assets.find((a) => a.id === selectedId) ?? null
  const printWidth = selected?.printWidth ?? ''
  const printPpi = selected?.printPpi ?? 300
  const currentBlob = selected?.resultBlob
  const scanned = selected?.resultBounds ?? (bounds?.blob === currentBlob ? bounds?.box : undefined)
  // A screen is already sized and cropped. White space created by the shirt
  // knockout is part of that size and must not stretch the remaining dots.
  const currentBox = selected?.screen ? {
    naturalWidthPx:selected.width,naturalHeightPx:selected.height,
    xPx:0,yPx:0,widthPx:selected.width,heightPx:selected.height,empty:false,scanFailed:false,
  } : scanned
  const screen=selected?.screen
  useEffect(()=>{
    if(!screen) return
    setFabric(screen.color)
    setLpi(screen.lpi)
    setInkLimit(screen.tolerance)
    setHalftoneAngle(screen.angle)
    setHalftoneMode('shirt')
    setCleanBackground(screen.cleanBackground ?? false)
    setRestoreInk(screen.restoreInk ?? 0)
    setPixelGrid(screen.pixelGrid ?? false)
    setPreviewBackground('shirt')
  },[screen])
  useEffect(() => {
    setSample(undefined)
    setPick(false)
    if (!currentBlob || screen || selected?.resultBounds || (selected?.quick && !advanced)) return
    let active = true
    const file = new File([currentBlob], 'preview', { type: currentBlob.type })
    void computeContentBox(file).then(box => {
      if (active) setBounds({ blob: currentBlob, box })
    }).catch(() => { if (active) setBounds(undefined) })
    return () => { active = false }
  }, [currentBlob,screen,selected?.resultBounds,selected?.quick,advanced])
  const busy = selected?.busy ?? null
  const anyBusy = !restored || Boolean(batchBusy) || assets.some((asset) => asset.busy)

  // Studio and Mockup share one in-browser session. Keep URLs alive while
  // switching routes, and revoke them when a file is removed or replaced.
  const mountedRef = useRef(true)
  useEffect(() => {
    mountedRef.current = true
    return () => { mountedRef.current = false; abortPhoto.current?.abort(); abortHalftone.current?.abort() }
  }, [])
  useEffect(() => {
    sessionAssets = assets.map(asset => asset.busy ? { ...asset, busy: null, progress: null } : asset)
    sessionSelection = selectedId
  }, [assets, selectedId])

  useEffect(() => {
    let alive = true
    if (studioLoaded) { setRestored(true); return }
    void readLocalProject<{ assets: SavedAsset[]; selection: string | null }>('studio').then(saved => {
      if (!alive) return
      studioLoaded = true
      if (!saved || sessionAssets.length) return
      setAssets(saved.assets.map(asset => {
        const originalUrl = URL.createObjectURL(asset.originalFile)
        return { ...asset, originalUrl, resultUrl: resultUrlFor(asset,originalUrl), busy: null, progress: null }
      }))
      setSelectedId(saved.selection)
    }, () => { if (alive) setStorageError(true) }).finally(() => { if (alive) setRestored(true) })
    return () => { alive = false }
  }, [])

  useEffect(() => {
    if (!studioLoaded || !restored || anyBusy) return
    const snapshot = assets.map(({ originalUrl, resultUrl, busy, progress, ...asset }) => {
      void originalUrl; void resultUrl; void busy; void progress
      return asset
    })
    studioWrite = studioWrite.catch(() => undefined).then(() => saveLocalProject('studio', { assets: snapshot, selection: selectedId }))
    const current = studioWrite
    void current.then(() => { if (current === studioWrite) setStorageError(false) }, () => { if (current === studioWrite) setStorageError(true) })
  }, [assets, selectedId, restored, anyBusy])

  useEffect(() => () => { if (removed) removed.items.forEach(releaseAsset) }, [removed])

  const addFiles = useCallback(async (files: File[], textLayer?: TextLayer, auto = false) => {
    if (anyBusy || retouch) return
    const accepted = files.filter((f) => ACCEPTED.has(f.type) && f.size <= 20_000_000)
    const skipped = files.length - accepted.length
    const created = await Promise.all(accepted.map(async (file) => {
      const url = URL.createObjectURL(file)
      const { width, height } = await loadDims(file)
      // Keep a genuine SVG untouched. Re-tracing an already-vector file would
      // rasterize it first and reduce its quality, exactly what we want to avoid.
      const originalSvg = file.type === 'image/svg+xml' ? await file.text() : null
      return {
        id: crypto.randomUUID(),
        name: file.name,
        textLayer,
        ...(auto ? {quick:true,printWidth:'28',printPpi:300,placement:'back' as const} : {}),
        originalUrl: url,
        originalFile: file,
        originalWidth: width,
        sourceWidth: width,
        cropped: false,
        resultBlob: file,
        resultUrl: url,
        svg: originalSvg,
        vectorSource: originalSvg ? 'original' : null,
        vectorPathCount: originalSvg ? (originalSvg.match(/<path\b/gi) ?? []).length : null,
        halftoneSvg: null,
        width,
        height,
        busy: null,
        progress: null,
      } satisfies StudioAsset
    }))
    if (!mountedRef.current) {
      created.forEach(asset => URL.revokeObjectURL(asset.originalUrl))
      return
    }
    const valid = created.filter(asset => {
      if (asset.width && asset.height) return true
      URL.revokeObjectURL(asset.originalUrl)
      return false
    })
    if (valid.length) {
      startTransition(() => {
        setAssets((prev) => [...prev, ...valid])
        setSelectedId(valid[0].id)
        setShowOriginal(false)
        setRetouch(false)
        setAdvanced(false)
        setScheduled(undefined)
        setTool(auto?'Retícula':'')
        if(auto) {
          setHalftoneMode('shirt')
          setLpi(DEFAULT_SHIRT_SCREEN.lpi)
          setHalftoneAngle(DEFAULT_SHIRT_SCREEN.angle)
          setInkLimit(DEFAULT_SHIRT_SCREEN.tolerance)
          setRestoreInk(DEFAULT_SHIRT_SCREEN.restoreInk ?? 50)
          setPixelGrid(true)
          setCleanBackground(true)
          setAutoQueue(valid.map(a=>a.id))
        }
      })
    }
    if (skipped > 0 || valid.length < created.length) {
      toast({ variant: 'destructive', title: 'Alguns arquivos foram ignorados', description: `${files.length - valid.length} arquivo(s) inválido(s). Use PNG, JPG, WebP ou SVG de até 20 MB.` })
    }
  }, [anyBusy, retouch])

  const patchAsset = useCallback((id: string, patch: Partial<StudioAsset>) => {
    setAssets((prev) => prev.map((a) => (a.id === id ? { ...a, ...patch } : a)))
  }, [])

  // Replaces an asset's result with a new blob (revoking the stale URL) and
  // refreshes its dimensions.
  const setResult = useCallback(
    async (id: string, blob: Blob, extra?: Partial<StudioAsset>, options?: {
      dims?:{width:number;height:number}; signal?:AbortSignal; undoing?:boolean; undoSnapshot?:StudioUndo
    }) => {
      const dims = options?.dims ?? await loadDims(blob)
      options?.signal?.throwIfAborted()
      if (!dims.width || !dims.height) throw new Error('Falha ao preparar a imagem. A versão anterior foi mantida.')
      // If the view unmounted while processing (e.g. user navigated to the
      // sheet), drop the result instead of creating an orphan object URL.
      if (!mountedRef.current) return
      const previousAsset = sessionAssets.find(a => a.id === id)
      const update: Partial<StudioAsset> = { quickError:undefined, textLayer:undefined, screen:undefined,previewBlob:undefined,resultBounds:undefined,halftoneApplied:false, ...extra }
      if (previousAsset?.fitPaper && previousAsset.paper && !update.screen) {
        const box=update.resultBounds ?? await computeContentBox(new File([blob],'fit',{type:blob.type}))
        if(!box.empty&&!box.scanFailed) update.printWidth=String(frameSize(previousAsset.paper,box).fit)
      }
      options?.signal?.throwIfAborted()
      if (!mountedRef.current) return
      setShowOriginal(false)
      const url = URL.createObjectURL(update.previewBlob ?? blob)
      setAssets((prev) => {
        // Asset was removed mid-operation — revoke the fresh URL, keep state.
        if (!prev.some((a) => a.id === id)) {
          URL.revokeObjectURL(url)
          return prev
        }
        return prev.map((a) => {
          if (a.id !== id) return a
          if (a.resultUrl !== a.originalUrl) URL.revokeObjectURL(a.resultUrl)
          return { ...a, resultBlob: blob, resultUrl: url, width: dims.width, height: dims.height, undo:options?.undoing ? undefined : options?.undoSnapshot ?? snapshotStep(a), ...update }
        })
      })
    },
    []
  )

  const runRemoveBg = useCallback(
    async (asset: StudioAsset, silent = false): Promise<boolean> => {
      if (asset.screen) return false
      patchAsset(asset.id, { busy: 'Preparando remoção de fundo…', progress: null })
      try {
        await yieldToPaint()
        abortPhoto.current = undefined
        if (asset.svg || asset.halftoneSvg) throw new Error('Vetor preservado. Para recortar, use a versão em PNG.')
        if (backgroundQuality !== 'flat') {
          abortPhoto.current = new AbortController()
          setProcessingPhoto(true)
        }
        const out = await removeBackground(asset.resultBlob, {
          quality: backgroundQuality,
          signal: abortPhoto.current?.signal,
          settings: { tolerance, shadows, holes, sample: !silent && sample?.blob===asset.resultBlob ? {x:sample.x,y:sample.y} : undefined },
          onProgress: (p) => patchAsset(asset.id, { busy: p.stage, progress: p.ratio ?? null }),
        })
        await setResult(asset.id, out, { svg: null, vectorSource: null, vectorPathCount: null, halftoneSvg: null })
        if (!silent) toast({ title: 'Fundo removido', description: 'Fundo transparente pronto para download ou para a folha.' })
        return true
      } catch (err) {
        if (backgroundQuality !== 'flat' && abortPhoto.current?.signal.aborted) return false
        if (!silent) toast({ variant: 'destructive', title: 'Falha ao remover o fundo', description: err instanceof Error ? err.message : 'Erro desconhecido.' })
        return false
      } finally {
        setProcessingPhoto(false)
        patchAsset(asset.id, { busy: null, progress: null })
      }
    },
    [backgroundQuality, tolerance, shadows, holes, sample, patchAsset, setResult]
  )

  const runAllRemoveBg = useCallback(async () => {
    if (assets.length === 0 || anyBusy) return
    setBatchBusy('Removendo fundos em lote…')
    let completed = 0
    let failed = 0
    for (const asset of assets) {
      if (!mountedRef.current) break
      const success = await runRemoveBg(asset, true)
      if (backgroundQuality !== 'flat' && abortPhoto.current?.signal.aborted) {
        setBatchBusy(null)
        toast({ title: 'Lote interrompido', description: `${completed} arte(s) recortadas antes do cancelamento.` })
        return
      }
      if (success) completed++
      else failed++
    }
    setBatchBusy(null)
    toast({
      variant: failed ? 'destructive' : 'default',
      title: failed ? 'Lote concluído com pendências' : 'Fundos removidos',
      description: failed ? `${completed} concluída(s) e ${failed} com falha. Selecione a arte para tentar de novo.` : `${completed} arte(s) prontas com fundo transparente.`,
    })
  }, [anyBusy, assets, backgroundQuality, runRemoveBg])

  const runEnhance = useCallback(
    async (asset: StudioAsset) => {
      patchAsset(asset.id, { busy: `Melhorando (${enhanceScale}×) a ${printPpi} PPI…`, progress: null })
      try {
        await yieldToPaint()
        const out = await enhanceImage(asset.resultBlob, { scale: enhanceScale, profile: enhanceProfile, ppi: printPpi })
        await setResult(asset.id, out.blob, { svg: null, vectorSource: null, vectorPathCount: null, halftoneSvg: null })
        const scale = Number.isInteger(out.appliedScale) ? String(out.appliedScale) : out.appliedScale.toFixed(1)
        toast({
          title: 'Imagem melhorada',
          description: `${out.width}×${out.height}px · ${scale}× · ${printPpi} PPI${out.capped ? ' (limite seguro do navegador aplicado)' : ''}.`,
        })
      } catch (err) {
        toast({ variant: 'destructive', title: 'Falha ao melhorar', description: err instanceof Error ? err.message : 'Erro desconhecido.' })
      } finally {
        patchAsset(asset.id, { busy: null, progress: null })
      }
    },
    [enhanceProfile, enhanceScale, printPpi, patchAsset, setResult]
  )

  const runVectorize = useCallback(
    async (asset: StudioAsset) => {
      if (asset.vectorSource === 'original' && asset.svg) {
        toast({ title: 'Este arquivo já é vetor', description: 'O SVG original será preservado. Você já pode baixá-lo ou usá-lo na folha.' })
        return
      }
      patchAsset(asset.id, { busy: 'Vetorizando…', progress: null })
      try {
        await yieldToPaint()
        const vector = await vectorizeToSvg(asset.resultBlob, { preset: vectorPreset, fidelity: vectorFidelity })
        // Rasterize only for a sharp in-app PNG preview. The SVG itself stays
        // intact and is the file sent to the gang sheet and offered for download.
        const previewWidth = printablePreviewWidth(Math.max(asset.width, vector.tracePlan.sourceWidth))
        const png = await svgToPngBlob(vector.svg, previewWidth)
        await setResult(asset.id, png, { svg: vector.svg, vectorSource: 'traced', vectorPathCount: vector.pathCount, halftoneSvg: null })
        toast({
          title: 'SVG gerado. Confira os contornos.',
          description: `${vector.pathCount} forma(s) vetoriais · SVG pronto para Corel e para a folha DTF. Para fotos e degradês, prefira PNG.`,
        })
      } catch (err) {
        toast({ variant: 'destructive', title: 'Falha ao vetorizar', description: err instanceof Error ? err.message : 'Erro desconhecido.' })
      } finally {
        patchAsset(asset.id, { busy: null, progress: null })
      }
    },
    [vectorFidelity, vectorPreset, patchAsset, setResult]
  )

  const runHalftone = useCallback(
    async (asset: StudioAsset, request?:AutoScreenRequest) => {
      if(abortHalftone.current) return
      const controller=new AbortController()
      abortHalftone.current=controller
      setProcessingHalftone(true)
      patchAsset(asset.id, { quickError:undefined, busy: 'Preparando halftone…', progress: 0 })
      try {
        await yieldToPaint()
        controller.signal.throwIfAborted()
        const settings=request?.settings ?? {color:fabric,lpi,angle:halftoneAngle,tolerance:inkLimit,
          cleanBackground,pixelGrid,restoreInk,minimumDot:3}
        const mode=request ? 'shirt' : halftoneMode
        // Every adjustment starts with the same untouched pre-screen pixels.
        // Never apply a second halftone to already screened dots.
        let source=asset
        if(asset.screen) {
          const before=asset.screen.before
          const dims=before.width && before.height ? {width:before.width,height:before.height} : await loadDims(before.resultBlob)
          source={...asset,...before,...dims,previewBlob:before.previewBlob,resultBounds:before.resultBounds,screen:undefined,halftoneApplied:false,halftoneSvg:null}
        }
        const target={...asset,...request?.size}
        const ppi=target.printPpi ?? 300
        const svg=source.svg ?? source.halftoneSvg
        const input=svg && (mode==='shirt' || source.resultBlob.type==='image/svg+xml')
          ? await svgToPngBlob(svg,Math.max(source.width,Math.round((widthFor(target) ?? 0)*ppi/2.54)))
          : source.resultBlob
        controller.signal.throwIfAborted()
        const job:HalftoneJob=mode==='shirt' ? {
          mode:'shirt',input,ppi,widthCm:widthFor(target),screen:settings,trimBackdrop:asset.quick,
          box:input===source.resultBlob ? source.resultBounds ?? (bounds?.blob===input ? bounds.box : undefined) : undefined
        } : {mode:'classic',input,options:{
          invert,mode,dotSize:halftoneDotSize,
          spacing:Math.max(halftoneSpacing,getMinimumHalftoneSpacing(source.width,source.height)),
          angle:halftoneAngle,intensity:halftoneIntensity,color:halftoneColor,
        }}
        const result=await processHalftone(job,controller.signal,(progress,busy)=>patchAsset(asset.id,{progress,busy}))
        controller.signal.throwIfAborted()
        const box=result.box
        const shirt=job.mode==='shirt' && box
        const originalStep=snapshotStep(source)
        await setResult(asset.id,result.blob,{
          ...request?.size,svg:null,vectorSource:null,vectorPathCount:null,halftoneSvg:result.svg,halftoneApplied:true,
          previewBlob:result.preview,resultBounds:result.outputBox,
          ...(shirt ? {
            sourceWidth:source.sourceWidth*box.widthPx/box.naturalWidthPx,cropped:true,solidAlpha:true,
            screen:{...settings,cm:target.printWidth,ppi,before:originalStep},
          } : {}),
        },{dims:result,signal:controller.signal,undoSnapshot:shirt?originalStep:undefined})
        if(shirt) {setPreviewBackground('shirt');setCompare(false)}
        if(!asset.quick) toast({title:'Halftone pronto',description:shirt ? settings.lpi+' LPI · '+settings.angle+'° · PNG pronto para impressão.' : 'PNG transparente pronto.'})
      } catch (err) {
        if(controller.signal.aborted) setAutoQueue([])
        if(asset.quick) patchAsset(asset.id,{quickError:controller.signal.aborted ? 'Processamento cancelado. A versão anterior foi mantida.' :
          (err instanceof Error ? err.message : 'Não foi possível preparar a estampa.')})
        if(asset.screen) {
          setFabric(asset.screen.color);setLpi(asset.screen.lpi);setHalftoneAngle(asset.screen.angle)
          setInkLimit(asset.screen.tolerance);setCleanBackground(asset.screen.cleanBackground??false)
          setPixelGrid(asset.screen.pixelGrid??false);setRestoreInk(asset.screen.restoreInk??0)
        }
        if(asset.quick) return
        if(controller.signal.aborted) {
          if(mountedRef.current) toast({title:'Halftone cancelado',description:'A arte anterior foi mantida.'})
        } else toast({ variant: 'destructive', title: 'Falha ao criar halftone', description: err instanceof Error ? err.message : 'Erro desconhecido.' })
      } finally {
        if(abortHalftone.current===controller) abortHalftone.current=undefined
        if(mountedRef.current) {
          setProcessingHalftone(false)
          patchAsset(asset.id, { busy: null, progress: null })
        }
      }
    },
    [bounds,fabric,lpi,inkLimit,cleanBackground,pixelGrid,restoreInk,invert, halftoneAngle, halftoneColor, halftoneDotSize, halftoneIntensity, halftoneMode, halftoneSpacing, patchAsset, setResult]
  )

  const settings=useMemo<ShirtScreen>(()=>({color:fabric,lpi,angle:halftoneAngle,tolerance:inkLimit,
    cleanBackground,pixelGrid,restoreInk,minimumDot:3}),[fabric,lpi,halftoneAngle,inkLimit,cleanBackground,pixelGrid,restoreInk])

  // Auto-import keeps the source art intact and queues one worker at a time.
  useEffect(()=>{
    if(anyBusy || !autoQueue.length || abortHalftone.current) return
    const asset=assets.find(a=>a.id===autoQueue[0])
    setAutoQueue(queue=>queue.slice(1))
    if(!asset) return
    setSelectedId(asset.id)
    setTool('Retícula')
    void runHalftone(asset,{settings})
  },[anyBusy,autoQueue,assets,settings,runHalftone])

  // Debounce sliders and colour picker. The last visible output remains valid
  // until its replacement has completed, even if the new job is cancelled.
  useEffect(()=>{
    if(!scheduled || anyBusy) return
    const id=setTimeout(()=>{
      const asset=sessionAssets.find(a=>a.id===scheduled.id)
      setScheduled(undefined)
      if(asset && (asset.screen || asset.quick) && selectedId===asset.id) void runHalftone(asset,scheduled.request)
    },350)
    return ()=>clearTimeout(id)
  },[scheduled,anyBusy,runHalftone,selectedId])

  function adjustScreen(change:Partial<ShirtScreen>) {
    const next={...settings,...change}
    if(change.color!==undefined) {setFabric(change.color);setPreviewBackground('shirt')}
    if(change.lpi!==undefined) setLpi(change.lpi)
    if(change.angle!==undefined) setHalftoneAngle(change.angle)
    if(change.tolerance!==undefined) setInkLimit(change.tolerance)
    if(change.cleanBackground!==undefined) setCleanBackground(change.cleanBackground)
    if(change.restoreInk!==undefined) setRestoreInk(change.restoreInk)
    if(change.pixelGrid!==undefined) setPixelGrid(change.pixelGrid)
    if(selected?.screen || selected?.quick && !advanced) setScheduled(old=>({id:selected.id,request:{settings:next,size:old?.id===selected.id?old.request.size:undefined}}))
  }

  function adjustSize(change:Partial<ScreenSize>) {
    if(!selected) return
    if(selected.screen) {
      setScheduled(old=>({id:selected.id,request:{settings,size:{...(old?.id===selected.id?old.request.size:undefined),...change}}}))
    } else patchAsset(selected.id,change)
  }


  async function downloadPng(asset: StudioAsset) {
    patchAsset(asset.id, { busy: 'Gerando PNG para impressão…', progress: null })
    try {
      if (asset.screen && asset.screen.cm===asset.printWidth && asset.screen.ppi===printPpi) {
        downloadBlob(asset.resultBlob,withExtension(asset.name,'png'))
        return
      }
      const vector = asset.svg ?? asset.halftoneSvg
      const file = fileFromAsset(asset)
      const box = await computeContentBox(file)
      const { width, height } = printSize(box, printPpi, widthFor(asset), vector ? printablePreviewWidth(box.widthPx) : box.widthPx)
      const png = await printPng(file, box, width, height, printPpi, !!asset.solidAlpha)
      downloadBlob(png, withExtension(asset.name, 'png'))
    } catch (error) {
      toast({ variant: 'destructive', title: 'Falha ao exportar PNG', description: String(error) })
    } finally {
      patchAsset(asset.id, { busy: null, progress: null })
    }
  }

  async function cropTransparency(asset: StudioAsset) {
    if (asset.svg || asset.halftoneSvg) return
    patchAsset(asset.id, { busy: 'Recortando transparência…', progress: null })
    try {
      const file = fileFromAsset(asset)
      const box = await computeContentBox(file)
      if (box.empty || box.scanFailed) throw new Error('Confira a área visível da imagem.')
      if (box.widthPx === box.naturalWidthPx && box.heightPx === box.naturalHeightPx) {
        toast({ title: 'A arte já ocupa toda a área da imagem' })
        return
      }
      const canvas = document.createElement('canvas')
      canvas.width = box.widthPx
      canvas.height = box.heightPx
      const context = canvas.getContext('2d')
      if (!context) throw new Error('Renderizador de imagem indisponível.')
      const image = await loadImageFromBlob(file)
      context.drawImage(image, box.xPx, box.yPx, box.widthPx, box.heightPx, 0, 0, box.widthPx, box.heightPx)
      await setResult(asset.id, await canvasToBlob(canvas), {
        sourceWidth: asset.sourceWidth * box.widthPx / box.naturalWidthPx, cropped: true,
      })
      toast({ title: 'Margens transparentes recortadas' })
    } catch (error) {
      toast({ title: 'Falha no recorte', description: String(error), variant: 'destructive' })
    } finally {
      patchAsset(asset.id, { busy: null, progress: null })
    }
  }

  async function resetResult(asset: StudioAsset) {
    setScheduled(undefined)
    const svg = asset.originalFile.type === 'image/svg+xml' ? await asset.originalFile.text() : null
    await setResult(asset.id, asset.originalFile, {
      svg, vectorSource: svg ? 'original' : null,
      vectorPathCount: svg ? (svg.match(/<path\b/gi) ?? []).length : null,
      halftoneSvg: null, halftoneApplied: false, cropped: false, sourceWidth: asset.originalWidth,
    })
    setRetouch(false)
  }

  const removeAsset = useCallback((id: string) => {
    const index = assets.findIndex(asset => asset.id === id)
    if (index < 0) return
    const next = assets.filter(asset => asset.id !== id)
    setRemoved({ items: [assets[index]], index })
    if (selectedId === id) setRetouch(false)
    setAssets(next)
    if (selectedId === id) setSelectedId(next[0]?.id ?? null)
  }, [assets, selectedId])

  const undoRemoval = useCallback(() => {
    if (!removed) return
    const { items, index } = removed
    const restoredItems = items.map(asset => {
      const originalUrl = URL.createObjectURL(asset.originalFile)
      const resultUrl = resultUrlFor(asset,originalUrl)
      return { ...asset, originalUrl, resultUrl }
    })
    setAssets(list => [...list.slice(0, index), ...restoredItems, ...list.slice(index)])
    setSelectedId(items[0].id)
    setRetouch(false)
    setRemoved(undefined)
  }, [removed])

  const lastStep=useMemo(()=>selected?.undo ?? (selected?.screen?.before ? {
    ...selected.screen.before,screen:undefined,halftoneSvg:null,halftoneApplied:false,
  } : undefined),[selected?.undo,selected?.screen])

  const undoStep=useCallback(async()=>{
    if(!selected || !lastStep || anyBusy || retouch) return
    setScheduled(undefined)
    patchAsset(selected.id,{busy:'Restaurando etapa anterior…',progress:null})
    try {
      const dims='width' in lastStep && 'height' in lastStep ? {width:Number(lastStep.width),height:Number(lastStep.height)} : undefined
      await setResult(selected.id,lastStep.resultBlob,{...lastStep,quick:false,quickError:undefined},{dims,undoing:true})
      toast({title:'Etapa desfeita'})
    } catch(error) {
      toast({variant:'destructive',title:'Não foi possível desfazer',description:String(error)})
    } finally {patchAsset(selected.id,{busy:null,progress:null})}
  },[selected,lastStep,anyBusy,retouch,patchAsset,setResult])

  useEffect(() => {
    function onDelete(event: KeyboardEvent) {
      if (event.repeat || event.defaultPrevented || event.isComposing || editing || retouch) return
      if (event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.closest('input, textarea, select'))) return
      if(processingHalftone && (event.ctrlKey || event.metaKey) && event.key.toLowerCase()==='z') {
        event.preventDefault()
        abortHalftone.current?.abort()
        return
      }
      if(anyBusy) return
      if (event.key === 'Delete' && selectedId) {
        event.preventDefault()
        removeAsset(selectedId)
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z' && (removed || lastStep)) {
        event.preventDefault()
        if(removed) undoRemoval()
        else void undoStep()
      }
    }
    window.addEventListener('keydown', onDelete)
    return () => window.removeEventListener('keydown', onDelete)
  }, [selectedId, anyBusy, editing, retouch, removeAsset, removed, undoRemoval,lastStep,undoStep,processingHalftone])

  const sendToSheet = useCallback(
    async (list: StudioAsset[]) => {
      try {
        const imports = await Promise.all(list.map(async asset => {
          const file = fileFromAsset(asset)
          const widthCm = widthFor(asset)
          const box = !asset.svg && !asset.halftoneSvg ? await computeContentBox(file) : undefined
          if (box?.empty || box?.scanFailed) throw new Error(`Confira a área visível de ${asset.name}.`)
          const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
          return {
            file, widthCm, quantity: 1, trimToContent: !asset.screen,
            transferKey: `studio:${asset.id}`,
            transferFingerprint: Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join(''),
            effectivePpi: box && widthCm ? asset.sourceWidth * box.widthPx / asset.width * 2.54 / widthCm : undefined,
          }
        }))
        const { added } = await importToSheet([], imports)
        if (!added) throw new Error('Confira se as artes têm conteúdo visível.')
        toast({ title: 'Enviado para a folha', description: `${added} arte(s) na fila do montador.` })
        navigate('/montar')
      } catch (error) {
        toast({ title: 'Não foi possível enviar as artes', description: String(error), variant: 'destructive' })
      }
    },
    [navigate]
  )

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setDragOver(false)
    if (e.dataTransfer.files.length) addFiles(Array.from(e.dataTransfer.files),undefined,true)
  }

  const sourcePixels = selected && currentBox && !currentBox.empty && !currentBox.scanFailed
    ? selected.sourceWidth * currentBox.widthPx / currentBox.naturalWidthPx : null
  const minSpacing = selected ? getMinimumHalftoneSpacing(selected.width, selected.height) : 4
  const spacing = Math.max(minSpacing, halftoneSpacing)
  const isVector = !!(selected?.svg || selected?.halftoneSvg)
  const targetWidth = Number(printWidth.replace(',', '.'))
  const physicalPpi = sourcePixels && targetWidth > 0 ? sourcePixels * 2.54 / targetWidth : null
  const previewBg = previewFill(previewBackground, selected?.screen?.color ?? fabric)
  const paper = selected?.paper ?? 'A4'
  const frame = currentBox && !currentBox.empty && !currentBox.scanFailed ? frameSize(paper,currentBox) : null
  const picking = pick && tool==='Fundo' && backgroundQuality==='flat' && !retouch && !compare && !showOriginal
  const frameWidth = targetWidth>0 && Number.isFinite(targetWidth) ? targetWidth : (currentBox?.widthPx ?? 0)*2.54/printPpi
  const adjustmentDisabled = anyBusy || !!retouch
  const simple = !selected || (selected.quick && !advanced)
  const inputs=<>
    <input ref={autoInputRef} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" multiple className="hidden"
      aria-label="Importar arte com halftone automático" onChange={e=>{if(e.target.files) void addFiles(Array.from(e.target.files),undefined,true);e.target.value=''}}/>
    <input ref={fileInputRef} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" multiple className="hidden"
      aria-label="Importar sem halftone" onChange={e=>{if(e.target.files) void addFiles(Array.from(e.target.files));e.target.value=''}}/>
  </>


  return (
    <div className="fbs-studio flex h-full flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
      {inputs}
      {editing && <StudioText layer={editing.layer} onClose={()=>setEditing(undefined)} onSave={async (blob,textLayer)=>{
        if(!editing.id) await addFiles([new File([blob],'Frase.png',{type:'image/png'})],textLayer)
        else if(selected && editing.id===selected.id) {
          const dims=await loadDims(blob)
          await setResult(selected.id,blob,{textLayer,svg:null,vectorSource:null,vectorPathCount:null,halftoneSvg:null,
            sourceWidth:selected.sourceWidth*dims.width/selected.width,cropped:true})
          setCompare(false)
        }
        setEditing(undefined)
      }}/>}
      {simple ? <div className="min-h-0 w-full flex-1">
        <QuickPrint key={selectedId} asset={selected} assets={assets} disabled={adjustmentDisabled || !!autoQueue.length}
          updating={!!scheduled} color={fabric} chooseColor={color=>adjustScreen({color})}
          chooseSize={size=>{
            if(typeof size==='number') adjustSize({fitPaper:false,showFrame:false,printWidth:String(size),placement:size===28?'back':'front'})
            else if(currentBox) adjustSize({paper:size,fitPaper:true,printWidth:String(frameSize(size,currentBox).fit)})
          }}
          openFile={()=>autoInputRef.current?.click()} manual={()=>fileInputRef.current?.click()}
          text={()=>setEditing({layer:newLayer()})} select={setSelectedId} remove={()=>selected && removeAsset(selected.id)}
          cancel={()=>abortHalftone.current?.abort()} undo={()=>void undoStep()}
          editOriginal={()=>{if(selected) patchAsset(selected.id,{quick:false,quickError:undefined});setTool('')}}
          retry={()=>selected && void runHalftone(selected,{settings})}
          download={()=>selected && void downloadPng(selected)} sheet={()=>selected && void sendToSheet([selected])}
          advanced={()=>{setAdvanced(true);setTool('Retícula');setZoom(100);setCompare(false);setShowOriginal(false)}}
          restore={removed?undoRemoval:undefined} storageError={storageError} onDrop={onDrop}/>
      </div> : <>
      <aside className="glass-panel fbs-side-panel flex w-full shrink-0 flex-col border-b lg:h-full lg:w-64 lg:border-b-0 lg:border-r xl:w-72">
        <div className="border-b px-4 py-2 lg:py-4">
          {selected.quickError && <p role="alert" className="text-sm text-destructive">{selected.quickError}</p>}
          {storageError && <p role="alert" className="text-sm text-destructive">O Studio não conseguiu salvar ou recuperar as artes neste navegador.</p>}
          {removed && <Button size="sm" variant="outline" onClick={undoRemoval}>Desfazer exclusão</Button>}

          <h2 className="flex items-center gap-2 text-sm font-semibold tracking-tight">
            <Sparkles className="h-4 w-4 text-primary" />
            Tratar imagem
          </h2>
        </div>

        <div className="p-4">
          <button
            type="button"
            disabled={anyBusy || !!retouch}
            onClick={() => autoInputRef.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setDragOver(true) }}
            onDragLeave={() => setDragOver(false)}
            onDrop={onDrop}
            className={cn(
              'fbs-upload-zone flex w-full flex-col items-center gap-2 rounded-2xl border-2 border-dashed px-4 py-3 text-center transition-all lg:py-3',
              dragOver ? 'border-primary bg-primary/10 shadow-[0_0_32px_-10px_hsl(var(--primary)/0.85)]' : 'border-border hover:border-primary/60 hover:bg-muted/40'
            )}
          >
            <div className="glow-primary flex h-10 w-10 items-center justify-center rounded-xl bg-primary/15 text-primary">
              <Upload className="h-5 w-5" />
            </div>
            <span className="text-sm font-medium">Importar com halftone</span>
            <span className="text-[11px] text-muted-foreground">PNG, JPG, WebP ou SVG</span>
          </button>
          <Button className="mt-2 w-full" variant="outline" size="sm" disabled={adjustmentDisabled}
            onClick={()=>fileInputRef.current?.click()}>Abrir sem halftone</Button>
          <Button className="mt-2 w-full" size="sm" variant="outline" disabled={adjustmentDisabled} onClick={()=>setEditing({layer:newLayer()})}>
            <Type size={16}/> Criar só texto
          </Button>
          {selected.quick && <Button size="sm" className="mt-2 w-full" disabled={adjustmentDisabled || !!scheduled} onClick={()=>setAdvanced(false)}>Voltar ao modo simples</Button>}
        </div>

        <div className="flex items-center justify-between px-4 pb-2">
          <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            Artes {assets.length > 0 && <Badge variant="secondary">{assets.length}</Badge>}
          </span>
          {!!assets.length && <Button size="sm" variant="ghost" disabled={anyBusy || !!retouch} onClick={() => {
            if (!window.confirm('Limpar todas as imagens do Studio? O mockup e a fila DTF serão preservados.')) return
            setRemoved({ items: assets, index: 0 })
            setAssets([])
            setSelectedId(null)
          }}>Limpar artes</Button>}
        </div>

        <div className="max-h-36 flex-1 space-y-2 overflow-y-auto px-4 pb-4 lg:max-h-none">
          {assets.length === 0 ? (
            <p className="rounded-xl border border-dashed bg-card/30 px-3 py-6 text-center text-[11px] text-muted-foreground">
              Nenhuma arte ainda
            </p>
          ) : (
            assets.map((a) => (
              <div
                key={a.id}
                className={cn(
                  'fbs-queue-item group flex w-full items-center gap-3 rounded-xl border p-2 text-left transition-all',
                  a.id === selectedId ? 'border-primary/70 bg-primary/5 shadow-[0_8px_22px_-16px_hsl(var(--primary)/0.8)]' : 'hover:border-primary/30 hover:bg-muted/50'
                )}
              >
                <button type="button" disabled={anyBusy} onClick={() => { setSelectedId(a.id); setRetouch(false); setShowOriginal(false) }} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                  <div
                    className="h-10 w-10 shrink-0 rounded-md bg-cover bg-center"
                    style={{ backgroundImage: `url(${a.resultUrl}), ${CHECKER}`, backgroundSize: 'contain, 10px 10px', backgroundRepeat: 'no-repeat, repeat', backgroundPosition: 'center' }}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium">{a.name}</p>
                    <p className="truncate text-[10px] text-muted-foreground">
                      {a.busy
                        ? a.busy
                        : `${a.width}×${a.height}px${a.svg ? a.vectorSource === 'original' ? ' · SVG original' : ` · Vetor: ${a.vectorPathCount ?? 0} formas` : ''}${a.halftoneSvg ? ' · SVG de pontos' : ''}`}
                    </p>
                  </div>
                </button>
                {a.busy ? (
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary" />
                ) : (
                  <button
                    type="button"
                    onClick={() => removeAsset(a.id)}
                    className="shrink-0 rounded p-2 text-destructive hover:bg-destructive/10"
                    aria-label={`Remover ${a.name} do Studio`}
                    disabled={anyBusy}
                    title="Remover"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))
          )}
        </div>

        {(assets.length > 1 || batchBusy) && (
          <div className="space-y-2 border-t p-4">
            {batchBusy && processingPhoto && <Button variant="outline" className="w-full" onClick={() => abortPhoto.current?.abort()}>Cancelar lote</Button>}
            {batchBusy && (
              <div className="flex items-center gap-2 rounded-xl border border-primary/15 bg-primary/10 px-3 py-2 text-[11px] font-medium text-primary">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                {batchBusy}
              </div>
            )}
            <Button variant="outline" className="w-full" disabled={adjustmentDisabled} onClick={runAllRemoveBg}>
              <Layers3 className="h-4 w-4" />
              Tirar fundo de todas
            </Button>
            <Button className="glow-primary w-full" disabled={adjustmentDisabled || !!scheduled} onClick={() => sendToSheet(assets)}>
              <SendHorizonal className="h-4 w-4" />
              Enviar todas pra folha
            </Button>
          </div>
        )}
      </aside>

      {/* ── Right: preview + tools ───────────────────────────────────── */}
      <main className="flex min-w-0 flex-none flex-col lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
          <div className="grid min-w-0 flex-1 grid-cols-1 items-start gap-3 p-3 lg:grid-cols-[minmax(0,1fr)_345px] xl:grid-cols-[minmax(0,1fr)_370px]">
            {/* Preview */}
            <section className="fbs-preview-panel flex min-h-[320px] min-w-0 lg:sticky lg:top-3 lg:h-[calc(100dvh-5.5rem)] flex-col overflow-hidden rounded-2xl border bg-card/70 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5">
                <div className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{selected.name}</span>
                  <span className="text-[11px] text-muted-foreground">
                    {selected.previewBlob ? 'Prévia leve · PNG em resolução integral' : isVector ? 'Formato SVG' : sourcePixels ? `Até ${(sourcePixels / EXPORT_PX_PER_CM).toFixed(1)} cm a 300 PPI` : 'Verificando a área visível'}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline">{selected.width}×{selected.height}px</Badge>
                  {selected.svg && (
                    <Badge variant="success">
                      <CheckCircle2 className="mr-1 h-3 w-3" />
                      {selected.vectorSource === 'original' ? 'SVG original' : 'Vetor pronto'}
                    </Badge>
                  )}
                  {selected.halftoneApplied && (
                    <Badge variant="outline" className="border-primary/30 bg-primary/5 text-primary">
                      <CircleDot className="mr-1 h-3 w-3" /> Retícula aplicada
                    </Badge>
                  )}
                  <Button variant="outline" size="sm" className="h-8 border-primary/60"
                    disabled={!processingHalftone && (!lastStep || adjustmentDisabled)}
                    onClick={()=>processingHalftone ? abortHalftone.current?.abort() : void undoStep()}>
                    <Undo2 size={15}/> Voltar uma etapa
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7"
                    aria-pressed={showOriginal}
                    onClick={() => { setShowOriginal(!showOriginal); setCompare(false) }}
                    disabled={!!retouch}
                  >
                    <Eye className="h-4 w-4" />
                    {showOriginal ? 'Ver resultado' : 'Ver original'}
                  </Button>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2 text-xs">
                <PreviewBackground value={previewBackground} onChange={setPreviewBackground} shirt={screen?.color ?? fabric}/>
                <Button variant="outline" size="sm" disabled={!!retouch} title="Diminui a imagem somente na tela." aria-label="Diminuir zoom" onClick={() => setZoom(z => Math.max(50, z - 25))}>−</Button>
                <label title="Amplia a imagem somente na tela. Não altera as medidas da impressão." className="flex items-center gap-1">Zoom <input type="range" min="50" max="800" step="25" value={zoom} disabled={!!retouch} onChange={event => setZoom(Number(event.target.value))} /> {zoom}%</label>
                <Button variant="outline" size="sm" disabled={!!retouch} title="Amplia a imagem somente na tela para conferir os detalhes." aria-label="Aumentar zoom" onClick={() => setZoom(z => Math.min(800, z + 25))}>+</Button>
                <Button variant="outline" size="sm" disabled={!!retouch} title="Volta ao enquadramento inicial da prévia." onClick={() => setZoom(100)}>Enquadrar</Button>
                <Button variant="outline" size="sm" aria-pressed={compare} disabled={!!retouch} onClick={() => { setShowOriginal(false); setCompare(!compare) }}>Comparar</Button>
              </div>
              <div className="relative flex min-h-[300px] flex-1 items-center justify-center overflow-auto p-4"
                style={{ background: previewBg, backgroundSize: '20px 20px' }}>
                {retouch
                  ? <StudioRetouch initial={retouch} printWidth={targetWidth} key={selected.id} original={selected.originalFile} current={selected.resultBlob} recoverable={!selected.cropped}
                      onCancel={() => setRetouch(false)} onSave={async (blob, ratio, cropped) => {
                        const box = await computeContentBox(new File([blob], 'edicao.png', { type: 'image/png' }))
                        if (box.empty || box.scanFailed) throw new Error('Confira o recorte.')
                        await setResult(selected.id, blob, {
                          svg: null, vectorSource: null, vectorPathCount: null, halftoneSvg: null,
                          cropped: selected.cropped || cropped, sourceWidth: selected.sourceWidth * ratio,
                        })
                        setShowOriginal(false)
                        setCompare(false)
                        setRetouch(false)
                      }} />
                  : <div className={cn('grid w-full place-items-center gap-3', compare ? 'grid-cols-2' : 'grid-cols-1')}>
                      {(compare ? [{ label: 'Original', src: selected.originalUrl }, { label: 'Resultado', src: selected.resultUrl }]
                        : [{ label: '', src: showOriginal ? selected.originalUrl : selected.resultUrl }]).map(image => (
                        <div key={image.label} className="max-h-[54vh] min-w-0 w-full overflow-auto text-center">
                          {image.label && <span className="rounded bg-card px-2 py-1 text-xs">{image.label}</span>}
                          <div className="flex items-center justify-center" style={{ width: `${zoom}%`, minWidth: `${zoom}%` }}>
                            {!picking && selected.showFrame && frame && currentBox && !showOriginal && !compare
                              ? <PrintFrame box={currentBox} cm={frameWidth} src={image.src} paper={paper} zoom={zoom}/>
                              : <img onClick={event=>{
                                if(!picking) return
                                const img=event.currentTarget, rect=img.getBoundingClientRect()
                                const x=(event.clientX-rect.left)/rect.width, y=(event.clientY-rect.top)/rect.height
                                const c=document.createElement('canvas')
                                c.width=c.height=1
                                const ctx=c.getContext('2d')!
                                ctx.drawImage(img,-Math.floor(img.naturalWidth*x),-Math.floor(img.naturalHeight*y))
                                const rgba=ctx.getImageData(0,0,1,1).data
                                if(!rgba[3]) {toast({title:'Ponto transparente. Selecione uma cor.'});return}
                                const color='#'+Array.from(rgba.slice(0,3),v=>v.toString(16).padStart(2,'0')).join('')
                                setSample({x,y,color,blob:selected.resultBlob})
                                setPick(false)
                              }} src={image.src} alt={image.label || selected.name} className="max-h-[55vh] max-w-full object-contain"
                              style={{cursor:picking?'crosshair':undefined,...(zoom <= 100 ? {} : { maxHeight: 'none', width: '100%' })}} />}
                          </div>
                        </div>
                      ))}
                    </div>}
                {busy && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-background/70 backdrop-blur-sm">
                    <Loader2 className="h-7 w-7 animate-spin text-primary" />
                    <p className="text-sm font-medium">{busy}</p>
                    {processingHalftone && <Button variant="outline" onClick={()=>abortHalftone.current?.abort()}>Cancelar halftone</Button>}
                    {selected.progress != null && processingHalftone && <span className="text-sm tabular-nums">{Math.round(selected.progress*100)}%</span>}
                    {processingPhoto && !batchBusy && <Button variant="outline" onClick={() => abortPhoto.current?.abort()}>Cancelar recorte</Button>}
                    {selected.progress != null && (
                      <div className="h-1.5 w-48 overflow-hidden rounded-full bg-muted">
                        <div className="h-full bg-primary transition-all" style={{ width: `${Math.round(selected.progress * 100)}%` }} />
                      </div>
                    )}
                  </div>
                )}
              </div>
            </section>

            {/* Tools */}
            <section className="flex flex-col gap-3">
              <div className="flex gap-2">
                <Button className="flex-1" size="sm" disabled={adjustmentDisabled || !!selected.halftoneApplied}
                  onClick={()=>setEditing({id:selected.id,layer:selected.textLayer ?? newLayer(selected.resultBlob)})}>
                  <Type size={16}/>{selected.textLayer?'Editar texto':'Escrever · Texto em curva'}
                </Button>
                {selected.textLayer && <Button variant="outline" size="sm" disabled={adjustmentDisabled}
                  onClick={()=>setEditing({id:selected.id,layer:newLayer(selected.resultBlob)})}>+ Frase</Button>}
              </div>
              {isVector && <p className="text-xs">Ao aplicar texto, o resultado passa a PNG. O original fica salvo.</p>}
              <div className="fbs-tool-card rounded-2xl border bg-card/70 p-2 shadow-sm fbs-edit-tools">

                <div className="grid grid-cols-5 gap-1">
                  {([['box', Crop, 'Cortar'], ['circle', Circle, 'Círculo'], ['polygon', PenTool, 'Livre'], ['erase', Eraser, 'Borracha'], ['paint', Paintbrush, 'Pintar']] as const).map(([tool, Icon, label]) =>
                    <button type="button" key={tool} title={tool === 'polygon' ? 'Recorte livre' : label} disabled={!!adjustmentDisabled || !!selected.screen || !!selected.svg || !!selected.halftoneSvg}
                      onClick={() => setRetouch(tool)}><Icon size={19}/>{label}</button>)}
                </div>
                {(selected.svg || selected.halftoneSvg) && <p className="mt-2 text-xs">Para editar pixels, exporte e abra a versão em PNG.</p>}
              </div>
              <div className="fbs-tool-card space-y-2 rounded-2xl border bg-card/70 p-3 shadow-sm">
                <div className="flex flex-wrap items-center gap-2">
                  {(['A4','A3'] as const).map(size=><button key={size} title={`Ajusta a arte para caber em uma folha ${size}, mantendo a proporção.`} type="button"
                    disabled={adjustmentDisabled || !frame}
                    aria-pressed={!!selected.fitPaper && selected.paper===size}
                    className="rounded-lg border px-3 py-1 text-sm font-bold aria-pressed:bg-primary aria-pressed:text-primary-foreground"
                    onClick={()=>currentBox && adjustSize({paper:size,showFrame:selected.showFrame ?? true,fitPaper:true,
                      printWidth:String(frameSize(size,currentBox).fit)})}>{size}</button>)}
                  <label className="text-xs"><input type="checkbox" title="Mostra uma referência de folha A4 ou A3 na tela. Esse quadro não será impresso." checked={!!selected.showFrame}
                    onChange={e=>{setShowOriginal(false);setCompare(false);patchAsset(selected.id,{showFrame:e.target.checked})}}/> Mostrar quadro</label>
                </div>
                {frame && selected.showFrame && <p className="text-xs">{paper} · {frame.w} × {frame.h} cm · somente na tela
                  {frameWidth>frame.fit+.001 && <strong> · Excede o quadro</strong>}</p>}
                {selected.screen && <p className="text-xs">Altere a medida ou a cor. A retícula será recalculada a partir da arte anterior.</p>}
                <div className="grid grid-cols-2 gap-2">
                  <label title="Define a largura real da estampa em centímetros. A altura acompanha a proporção da imagem." className="flex flex-col gap-1 text-xs">Largura final (cm)
                    {selected.screen ? <input key={selected.id+printWidth} className="rounded border bg-background p-1.5" inputMode="decimal" disabled={adjustmentDisabled} defaultValue={printWidth}
                      onBlur={event=>{const value=event.target.value.trim();if(value!==printWidth && Number(value.replace(',','.'))>0) adjustSize({fitPaper:false,printWidth:value});else event.target.value=printWidth}}
                      onKeyDown={event=>{if(event.key==='Enter') event.currentTarget.blur()}} placeholder="Automática" /> :
                    <input className="rounded border bg-background p-1.5" inputMode="decimal" disabled={adjustmentDisabled} value={printWidth} onChange={event=>adjustSize({fitPaper:false,printWidth:event.target.value})} placeholder="Automática" />}
                  </label>
                  <label title="Define a resolução do arquivo. 300 PPI é o padrão. 600 gera um arquivo maior e não recupera detalhes ausentes na imagem original." className="flex flex-col gap-1 text-xs">Saída PNG
                    <select className="rounded border bg-background p-1.5" disabled={adjustmentDisabled} value={printPpi} onChange={event => adjustSize({printPpi:Number(event.target.value)})}>
                      <option value={300}>300 PPI</option><option value={600}>600 PPI</option>
                    </select>
                  </label>
                </div>
                {physicalPpi !== null && !isVector && <p className={cn('text-xs', physicalPpi < 300 && 'text-amber-700 dark:text-amber-300')}>
                  {Math.round(physicalPpi)} PPI efetivos na matriz{physicalPpi < 300 ? ' · nitidez limitada neste tamanho' : ''}
                </p>}
                <div className="flex flex-wrap gap-1">
                  {[['Manga', 8], ['Peito', 9], ['Costas', 28]].map(([label, cm]) =>
                    <button key={cm} type="button" disabled={adjustmentDisabled} onClick={() => adjustSize({fitPaper:false,printWidth: String(cm),
                        placement: cm === 28 ? 'back' : cm === 8 ? selected.placement === 'right' ? 'right' : 'left' : 'front' })}
                      className="rounded-md border px-2 py-1 text-[11px] hover:border-primary">{label} {cm} cm</button>)}
                </div>
                {targetWidth > 0 && Number.isFinite(targetWidth) && currentBox && !currentBox.empty && !currentBox.scanFailed &&
                  <p className="text-xs tabular-nums">{targetWidth} × {(targetWidth * currentBox.heightPx / currentBox.widthPx).toFixed(2)} cm · {Math.max(1, Math.round(targetWidth / 2.54 * printPpi))} px de largura</p>}
                {currentBox?.empty && <p role="alert" className="text-xs text-destructive">Imagem sem conteúdo visível. Restaure a arte.</p>}
                <div className="flex flex-wrap gap-1">
                  <Button variant="outline" size="sm" disabled={adjustmentDisabled || !!selected.screen || !!selected.svg || !!selected.halftoneSvg} onClick={() => void cropTransparency(selected)}>Recortar margens</Button>
                  <Button variant="ghost" size="sm" disabled={anyBusy} onClick={() => void resetResult(selected)}>Restaurar original</Button>
                </div>
              </div>
              <div className="grid grid-cols-4 gap-1 rounded-xl border bg-card/80 p-1" role="group" aria-label="Ferramentas">
                {['Fundo', 'Preparo', 'Vetor', 'Retícula'].map(name => <button key={name} type="button" aria-pressed={tool === name}
                  className="rounded-lg py-2 text-xs font-semibold text-muted-foreground aria-pressed:bg-primary aria-pressed:text-primary-foreground"
                  disabled={!!screen && name!=='Retícula'} onClick={() => setTool(tool === name ? '' : name)}>{name==='Retícula'?'Halftone':name}</button>)}
              </div>
              {/* Remover fundo */}
              <div hidden={tool !== 'Fundo'} className="fbs-tool-card rounded-2xl border bg-card/70 p-3 shadow-sm">
                <div className="mb-2 flex items-center gap-2 text-sm font-semibold">
                  <Scissors className="h-4 w-4 text-primary" /> Remover fundo
                </div>
                <p className="mb-2 text-[11px] leading-relaxed text-muted-foreground">{backgroundQuality === 'flat' ? 'Usa a cor das bordas. Para logos, escritas e desenhos com fundo uniforme.' : 'Foto com IA para fundos complexos. O primeiro uso baixa o modelo. A imagem fica no aparelho.'}</p>
                <div className="mb-2 grid grid-cols-3 gap-1 rounded-lg bg-muted/50 p-1">
                  {(['flat', 'fast', 'quality'] as BackgroundQuality[]).map((quality) => (
                    <button
                      key={quality}
                      type="button"
                      disabled={adjustmentDisabled}
                      onClick={() => setBackgroundQuality(quality)}
                      className={cn(
                        'rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors',
                        backgroundQuality === quality ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      {quality === 'flat' ? 'Fundo liso' : quality === 'fast' ? 'Foto rápida' : 'Foto com IA'}
                    </button>
                  ))}
                </div>
                {backgroundQuality === 'flat' && <div className="mb-3 grid gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <Button size="sm" variant="outline" disabled={adjustmentDisabled || !!screen || isVector}
                      onClick={()=>{setCompare(false);setShowOriginal(false);setPick(!picking)}}>
                      {picking?'Cancelar seleção':'Escolher na arte'}
                    </Button>
                    {sample && <button onClick={()=>setSample(undefined)} className="flex items-center gap-1">
                      <span className="h-4 w-4 rounded border" style={{background:sample.color}}/>{sample.color} ×</button>}
                  </div>
                  {picking && <p>Clique na área do fundo que quer retirar.</p>}
                  <RangeControl help="Define quanto uma cor pode variar e ainda ser removida como fundo. Aumentar pode apagar partes da arte." id="bg-tolerance" label="Tolerância de cor" value={tolerance} min={0} max={90} onChange={setTolerance} disabled={adjustmentDisabled} />
                  <label><input type="checkbox" checked={shadows} onChange={e => setShadows(e.target.checked)} /> Remover sombras em fundo claro</label>
                  <label><input type="checkbox" checked={holes} onChange={e => setHoles(e.target.checked)} /> Remover também nos vãos das letras</label>
                  {(shadows || holes) && <p className="text-muted-foreground">Confira no modo Comparar. Tons claros e áreas internas da mesma cor podem ser removidos.</p>}
                </div>}
                {isVector && <p className="mb-2 text-xs">SVG preservado. Para editar os pixels, abra uma cópia PNG.</p>}
                <Button className="w-full" variant="secondary" disabled={adjustmentDisabled || !!screen || isVector || picking} onClick={() => runRemoveBg(selected)}>
                  Tirar o fundo
                </Button>
              </div>

              {/* Melhorar / 300 DPI */}
              <div hidden={tool !== 'Preparo'} className="fbs-tool-card rounded-2xl border bg-card/70 p-3 shadow-sm">
                <div className="mb-2 flex items-center gap-2 text-sm font-semibold">
                  <WandSparkles className="h-4 w-4 text-primary" /> Preparar para impressão
                </div>
                <p className="mb-2 text-[11px] leading-relaxed text-muted-foreground">Amplia sem deformar. A resolução efetiva continua limitada à matriz original. O PNG usa a medida e a resolução escolhidas acima.</p>
                <div className="mb-2 flex gap-1">
                  {[2, 4].map((s) => (
                    <button
                      key={s}
                      type="button"
                      disabled={adjustmentDisabled}
                      onClick={() => setEnhanceScale(s)}
                      className={cn(
                        'flex-1 rounded-md border px-2 py-1 text-xs font-medium transition-colors',
                        enhanceScale === s ? 'border-primary bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted/50'
                      )}
                    >
                      {s}×
                    </button>
                  ))}
                </div>
                <div className="mb-2 grid grid-cols-2 gap-1 rounded-lg bg-muted/50 p-1">
                  {(['balanced', 'crisp'] as EnhanceProfile[]).map((profile) => (
                    <button
                      key={profile}
                      type="button"
                      disabled={adjustmentDisabled}
                      onClick={() => setEnhanceProfile(profile)}
                      className={cn(
                        'rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors',
                        enhanceProfile === profile ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      {profile === 'balanced' ? 'Mais fiel' : 'Letras e logos'}
                    </button>
                  ))}
                </div>
                <Button className="w-full" variant="secondary" disabled={adjustmentDisabled || !!screen || isVector} onClick={() => runEnhance(selected)}>
                  Melhorar qualidade
                </Button>
              </div>

              {/* Vetorizar */}
              <div hidden={tool !== 'Vetor'} className="fbs-tool-card rounded-2xl border bg-card/70 p-3 shadow-sm">
                <div className="mb-2 flex items-center gap-2 text-sm font-semibold">
                  <PenTool className="h-4 w-4 text-primary" /> Vetorizar
                </div>
                <p className="mb-2 text-[11px] leading-relaxed text-muted-foreground">Para logos, letras e desenhos chapados. Mais fiel preserva os contornos em artes chapadas de até 32 cores sólidas e 16 MP. Para fotos e degradês, use PNG.</p>
                <div className="mb-2 grid grid-cols-3 gap-1">
                  {(['logo', 'detailed', 'mono'] as VectorizePreset[]).map((p) => (
                    <button
                      key={p}
                      type="button"
                      disabled={adjustmentDisabled}
                      onClick={() => setVectorPreset(p)}
                      className={cn(
                        'rounded-md border px-1 py-1 text-[11px] font-medium capitalize transition-colors',
                        vectorPreset === p ? 'border-primary bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted/50'
                      )}
                    >
                      {p === 'logo' ? 'Logo' : p === 'detailed' ? 'Detalhe' : 'Traço'}
                    </button>
                  ))}
                </div>
                <div className="mb-2 grid grid-cols-2 gap-1 rounded-lg bg-muted/50 p-1">
                  {(['high', 'balanced'] as VectorizeFidelity[]).map((fidelity) => (
                    <button
                      key={fidelity}
                      type="button"
                      disabled={adjustmentDisabled || selected.vectorSource === 'original'}
                      onClick={() => setVectorFidelity(fidelity)}
                      className={cn(
                        'rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors',
                        vectorFidelity === fidelity ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      {fidelity === 'high' ? 'Mais fiel' : 'Mais leve'}
                    </button>
                  ))}
                </div>
                <Button className="w-full" variant="secondary" disabled={adjustmentDisabled || !!screen || isVector || selected.halftoneApplied} onClick={() => runVectorize(selected)}>
                  {selected.vectorSource === 'original' ? 'SVG original preservado' : isVector ? 'Vetor preservado' : 'Gerar vetor (SVG)'}
                </Button>
              </div>

              {/* Halftone */}
              <div hidden={tool !== 'Retícula'} className="fbs-tool-card rounded-2xl border bg-card/70 p-3 shadow-sm">
                <div className="mb-2 flex items-center gap-2 text-sm font-semibold">
                  <CircleDot className="h-4 w-4 text-primary" /> Halftone
                </div>
                {halftoneMode==='shirt' && <div className="grid gap-2 text-xs">
                  <label className="flex items-center justify-between">Cor da camiseta
                    <input type="color" title="Escolha a cor real da camiseta. Essa cor será retirada da arte e o PNG será recalculado." aria-label="Cor da camiseta" value={fabric} disabled={adjustmentDisabled}
                      onChange={e=>adjustScreen({color:e.target.value})}/>
                  </label>
                  <div className="flex items-center gap-2">
                    {[['Preta','#000000'],['Branca','#ffffff'],['Marinho','#11223c'],['Marrom','#633e2d'],['Off-white','#eee4ce'],['Vermelha','#c61927']].map(([name,color])=>
                      <button type="button" key={color} aria-label={name} title={`Prepara a arte para camiseta ${name.toLowerCase()}. Essa cor será retirada e o PNG será recalculado.`} aria-pressed={fabric===color} disabled={adjustmentDisabled}
                        className="h-6 w-6 rounded-full border aria-pressed:ring-2 aria-pressed:ring-primary" style={{background:color}}
                        onClick={()=>adjustScreen({color})}/>)}
                  </div>
                </div>}
                <details key={selected.id} className="mt-3 rounded-lg border p-2 text-xs">
                  <summary title="Opções técnicas já configuradas para o uso automático. Abra somente se quiser ajustar o resultado." className="cursor-pointer font-medium">Ajustes avançados{halftoneMode==='mono'?' · 1 cor + SVG':halftoneMode==='cmyk'?' · CMYK visual':''}</summary>
                  <div className="mt-3">
                    <div className="mb-3 grid grid-cols-3 gap-1 rounded-xl border border-border/70 bg-muted/40 p-1">
                      {(['shirt','mono', 'cmyk'] as const).map((mode) => (
                        <button
                          title={mode==='shirt'?'Prepara a estampa retirando a cor da camiseta e criando pontos nos degradês.':mode==='mono'?'Transforma a arte em pontos de uma só cor e permite baixar os pontos em SVG.':'Cria uma aparência de pontos coloridos. O arquivo continua sendo uma imagem RGB para o programa de impressão.'}
                          key={mode}
                          type="button"
                          disabled={adjustmentDisabled || !!screen}
                          onClick={() => setHalftoneMode(mode)}
                          className={cn(
                            'rounded-lg px-2 py-1.5 text-[11px] font-semibold transition-all',
                            halftoneMode === mode ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:bg-background/70 hover:text-foreground'
                          )}
                        >
                          {mode==='shirt'?'Camiseta':mode === 'mono' ? '1 cor + SVG' : 'CMYK visual'}
                        </button>
                      ))}
                    </div>
                    {halftoneMode==='shirt' ? <div className="grid gap-2 text-xs">
                      <label className="flex items-center gap-2" title="Identifica e remove um fundo externo de cor uniforme. Desmarque para preservar esse fundo."><input type="checkbox" title="Identifica e remove um fundo externo de cor uniforme. Desmarque para preservar esse fundo." checked={cleanBackground} disabled={adjustmentDisabled} onChange={e=>adjustScreen({cleanBackground:e.target.checked})}/> Limpeza automática de fundo sólido</label>
                      <RangeControl help="Remove cores próximas da cor da camiseta. Um valor maior retira mais tons. Pode deixar no padrão automático." id="ink-limit" label="Tolerância" min={1} max={40} value={Math.round(inkLimit*100/255)} suffix="%" onChange={v=>adjustScreen({tolerance:Math.round(v*255/100)})} disabled={adjustmentDisabled}/>
                      <RangeControl help="Define a quantidade de pontos por polegada. Valores maiores criam pontos mais finos. O padrão é 35 LPI." id="frequency" label="Frequência" min={15} max={65} value={lpi} suffix=" LPI" onChange={v=>adjustScreen({lpi:v})} disabled={adjustmentDisabled}/>
                      <RangeControl help="Recupera parte da cor nos degradês para compensar a retirada do fundo. O padrão é 50%." id="ink-recovery" label="Restaurar cor da tinta" min={0} max={100} value={restoreInk} suffix="%" onChange={v=>adjustScreen({restoreInk:v})} disabled={adjustmentDisabled}/>
                      <label className="flex items-center gap-2" title="Alinha os pontos aos pixels para uma retícula mais regular. Pode manter ligado."><input type="checkbox" title="Alinha os pontos aos pixels para uma retícula mais regular. Pode manter ligado." checked={pixelGrid} disabled={adjustmentDisabled} onChange={e=>adjustScreen({pixelGrid:e.target.checked})}/> Grade de pixels (retícula fotográfica)</label>
                      <Button size="sm" variant="outline" disabled={adjustmentDisabled} title="Volta aos ajustes automáticos recomendados e mantém a cor de camiseta escolhida." onClick={()=>adjustScreen({...DEFAULT_SHIRT_SCREEN,color:fabric})}>Restaurar parâmetros padrão</Button>
                      <span className="text-[11px] text-muted-foreground">Ponto redondo · {screenGeometry(settings,printPpi).lpi.toFixed(2)} LPI · {screenGeometry(settings,printPpi).angle.toFixed(2)}° efetivos</span>
                    </div> : <div className="space-y-2.5">
                      <RangeControl help="Define o tamanho dos pontos no modo de uma cor ou CMYK visual." id="halftone-dot" label="Tamanho do ponto" value={Math.min(halftoneDotSize, spacing)} min={2} max={Math.min(48, spacing)} suffix=" px" disabled={adjustmentDisabled} onChange={setHalftoneDotSize} />
                      <RangeControl help="Define a distância entre os pontos. Valores maiores deixam mais espaço vazio." id="halftone-spacing" label="Espaçamento" value={spacing} min={minSpacing} max={Math.max(64, minSpacing)} suffix=" px" disabled={adjustmentDisabled} onChange={setHalftoneSpacing} />
                      <RangeControl help="Controla a intensidade dos pontos nos modos de uma cor e CMYK visual." id="halftone-intensity" label="Intensidade" value={halftoneIntensity} min={20} max={180} suffix="%" disabled={adjustmentDisabled} onChange={setHalftoneIntensity} />
                    </div>}
                    <div className="mt-3">
                      <span className="mb-1.5 block text-[11px] font-medium text-muted-foreground">Ângulo da retícula</span>
                      <div className="grid grid-cols-5 gap-1">
                        {[0, 15, 22.5, 30, 45, 60, 75, 90].map((angle) => (
                          <button
                            title="Muda a inclinação da grade de pontos. O padrão automático é 22,5 graus."
                            key={angle}
                            type="button"
                            disabled={adjustmentDisabled}
                            onClick={() => halftoneMode==='shirt'?adjustScreen({angle}):setHalftoneAngle(angle)}
                            className={cn(
                              'rounded-md border px-1 py-1 text-[10px] font-semibold tabular-nums transition-colors',
                              halftoneAngle === angle ? 'border-primary bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted/50'
                            )}
                          >
                            {angle}°
                          </button>
                        ))}
                      </div>
                    </div>
                    {halftoneMode === 'mono' && <label className="mt-3 block text-xs"><input type="checkbox" title="Inverte onde aparecem os pontos no modo de uma cor, colocando-os nas partes claras." checked={invert} onChange={e => setInvert(e.target.checked)} /> Pontos nas áreas claras (arte branca)</label>}
                    {halftoneMode === 'shirt' ? null : halftoneMode === 'mono' ? (
                      <label className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-border/70 bg-muted/25 px-2.5 py-2 text-[11px] font-medium text-muted-foreground">
                        <span className="flex items-center gap-1.5"><Palette className="h-3.5 w-3.5 text-primary" /> Cor dos pontos</span>
                        <input
                          type="color"
                          value={halftoneColor}
                          disabled={adjustmentDisabled}
                          onChange={(event) => setHalftoneColor(event.target.value)}
                          className="h-6 w-8 cursor-pointer rounded border border-border bg-transparent p-0.5 disabled:cursor-not-allowed"
                          title="Escolha a cor dos pontos no modo de uma cor." aria-label="Cor dos pontos do halftone"
                        />
                      </label>
                    ) : (
                      <p className="mt-3 rounded-xl border border-primary/15 bg-primary/5 px-2.5 py-2 text-[10px] leading-relaxed text-muted-foreground">
                        CMYK é um efeito visual em PNG RGB. A separação de tinta e o perfil final continuam no RIP da impressão.
                      </p>
                    )}

                  </div>
                </details>
                <Button className="mt-3 w-full" variant="secondary" disabled={adjustmentDisabled || selected.halftoneApplied} onClick={() => void runHalftone(selected)}>
                  <CircleDot className="h-4 w-4" /> {selected.halftoneApplied ? 'Halftone concluído' : 'Criar halftone'}
                </Button>
                {scheduled && <p role="status" className="mt-2 text-xs text-primary">Atualizando retícula…</p>}
                {processingHalftone && <Button className="mt-2 w-full" variant="outline" onClick={()=>abortHalftone.current?.abort()}>Interromper processamento</Button>}
                {selected.halftoneApplied && lastStep && <Button className="mt-2 w-full border-primary/60" variant="outline" disabled={adjustmentDisabled} title="Volta à versão anterior ao halftone." onClick={()=>void undoStep()}>
                  <Undo2 size={16}/> Desfazer halftone
                </Button>}
                {selected.halftoneApplied && !lastStep && <p className="mt-2 text-xs text-muted-foreground">Essa retícula antiga não tem etapa anterior salva. Use Restaurar original para começar de novo.</p>}
              </div>

              {/* Export / use */}
              <div className="fbs-tool-card mt-auto space-y-2 rounded-2xl border bg-card/70 p-3 shadow-sm">
                <label className="block text-xs"><input type="checkbox" disabled={!!screen} checked={!!selected.solidAlpha}
                  onChange={e => patchAsset(selected.id, { solidAlpha: e.target.checked })} /> PNG sem semitransparências</label>
                {selected.solidAlpha && <p className="text-[11px] text-muted-foreground">Só no download PNG. Opacidade abaixo de 50% vira transparente, o restante fica sólido.</p>}
                <div className={cn("grid gap-2", selected.svg && "grid-cols-2")}>
                  <Button variant="outline" size="sm" disabled={adjustmentDisabled || !!scheduled} title="Baixa a arte em PNG no tamanho escolhido. O fundo usado para visualizar não vai no arquivo." onClick={() => void downloadPng(selected)}>
                    <Download className="h-4 w-4" /> Baixar PNG
                  </Button>
                  {selected.svg && <Button variant="outline" size="sm" disabled={adjustmentDisabled} onClick={() => selected.svg && downloadText(selected.svg, vectorFilename(selected))} title={selected.svg ? 'Baixar SVG vetorial para o Corel' : 'Vetorize primeiro para habilitar o SVG'}>
                    <FileCode2 className="h-4 w-4" /> Baixar SVG
                  </Button>}
                </div>
                {selected.halftoneSvg && (
                  <Button variant="outline" size="sm" className="w-full" disabled={adjustmentDisabled} onClick={() => downloadText(selected.halftoneSvg!, halftoneFilename(selected))} title="Baixar os pontos do halftone em SVG editável">
                    <CircleDot className="h-4 w-4" /> Baixar SVG do halftone
                  </Button>
                )}
                <label className="flex items-center justify-between gap-2 text-xs">Posição no mockup
                  <select className="rounded-md border bg-background px-2 py-1.5" value={selected.placement ?? 'front'}
                    onChange={event => patchAsset(selected.id, { placement: event.target.value as View })}>
                    {VIEW_KEYS.map(face => <option key={face} value={face}>{VIEWS[face]}</option>)}
                  </select>
                </label>
                <Button className="w-full" variant="outline" disabled={adjustmentDisabled || !!scheduled} onClick={() => {
                  try {
                    passArtToMockup(fileFromAsset(selected), selected.svg || selected.halftoneSvg ? undefined : selected.sourceWidth / selected.width, widthFor(selected), selected.placement)
                    navigate('/mockup')
                  } catch (error) {
                    toast({ title: 'Confira a largura da arte', description: String(error), variant: 'destructive' })
                  }
                }}><Shirt className="h-4 w-4" /> Usar no mockup</Button>
                <Button className="glow-primary w-full" disabled={adjustmentDisabled || !!scheduled} title="Envia a arte para organizar na folha de impressão DTF." onClick={() => sendToSheet([selected])}>
                  <SendHorizonal className="h-4 w-4" /> Usar na folha
                </Button>
              </div>
            </section>
          </div>
      </main>
      </>}
    </div>
  )
}
