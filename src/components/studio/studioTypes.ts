import type { ShirtScreen } from "@/lib/imageTools/shirtScreen"
import type { ContentBox } from "@/lib/trimImage"
import type { TextLayer } from "./textPath"
import type { View } from '../mockup/garments'

export type StudioUndo = Pick<StudioAsset,
  'resultBlob'|'previewBlob'|'resultBounds'|'textLayer'|'sourceWidth'|'cropped'|'solidAlpha'|'svg'|'vectorSource'|
  'vectorPathCount'|'halftoneSvg'|'halftoneApplied'|'screen'|'width'|'height'>

export interface StudioAsset {
  id: string
  name: string
  /** Object URL of the untouched upload (kept for the before/after view). */
  originalUrl: string
  originalFile: File
  quick?: boolean
  quickError?: string
  originalWidth: number
  sourceWidth: number
  textLayer?: TextLayer
  paper?: "A4" | "A3"
  showFrame?: boolean
  fitPaper?: boolean
  screen?: ShirtScreen & {
    cm?:string; ppi:number
    before: Pick<StudioAsset,'resultBlob'|'textLayer'|'sourceWidth'|'cropped'|'solidAlpha'|'svg'|'vectorSource'|'vectorPathCount'> & Partial<Pick<StudioAsset,'width'|'height'|'previewBlob'|'resultBounds'>>
  }
  printWidth?: string
  printPpi?: number
  placement?: View
  solidAlpha?: boolean
  cropped: boolean
  /** Current processed result (starts equal to the upload). */
  resultBlob: Blob
  previewBlob?: Blob
  resultBounds?: ContentBox
  undo?: StudioUndo
  resultUrl: string
  /** Last vectorization output, if any — downloadable as .svg for CorelDRAW. */
  svg: string | null
  /** Distinguishes an uploaded SVG from a raster image traced by the Studio. */
  vectorSource: 'original' | 'traced' | null
  /** Number of visible vector paths, useful to show that a tracing really completed. */
  vectorPathCount: number | null
  /** Editable dot SVG created by the one-colour halftone tool, if practical. */
  halftoneSvg: string | null
  halftoneApplied?: boolean
  width: number
  height: number
  /** Non-null while an operation runs; holds a human label for the spinner. */
  busy: string | null
  /** 0..1 progress for long operations (background model download), else null. */
  progress: number | null
}
