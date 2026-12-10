import { optimizeLayout } from './optimizeLayout'
import type { PackingResult } from './binPacking'
import type { GangImage, PackedPage } from '@/types'

self.onmessage = (event: MessageEvent<{ images: GangImage[]; maxHeightCm: number; canvasWidthCm: number; itemGapCm: number; currentPages?: PackedPage[]; currentUnplaced?: PackingResult['unplaced']; allowsExtension?: boolean }>) => {
  try {
    const { images, maxHeightCm, canvasWidthCm, itemGapCm, currentPages, currentUnplaced, allowsExtension } = event.data
    const result = optimizeLayout(images, maxHeightCm, canvasWidthCm, itemGapCm, currentPages,
      (done, total) => self.postMessage({ type: 'progress', done, total }), currentUnplaced, allowsExtension)
    self.postMessage({ type: 'result', result })
  } catch (error) {
    self.postMessage({ type: 'error', message: error instanceof Error ? error.message : 'Falha ao otimizar.' })
  }
}
