import { exactTrace } from "./exactTrace"
import ImageTracer from 'imagetracerjs'
import { cutout, type CutoutSettings } from './cutout'
import { tracePalette } from './tracePalette'

export type StudioJob =
  | { mode: 'cut'; settings: CutoutSettings }
  | { mode: 'exact' }
  | { mode: 'trace'; options: Record<string, unknown> }

self.onmessage = ({ data }: MessageEvent<{ image: ImageData; job: StudioJob }>) => {
  const { image, job } = data
  try {
    if (job.mode === 'cut') {
      const result = cutout(image, job.settings)
      self.postMessage({ result }, { transfer: [result.data.buffer] })
    } else if (job.mode === 'exact') {
      self.postMessage({ result: exactTrace(image) ?? '' })
    } else {
      const pal = tracePalette(image.data, Number(job.options.numberofcolors), Number(job.options.numberofcolors) <= 32)
      const result = ImageTracer.imagedataToSVG(image, { ...job.options, pal, colorquantcycles: 1 })
      self.postMessage({ result })
    }
  } catch (e) {
    self.postMessage({ error: e instanceof Error ? e.message : 'Falha ao processar a arte.' })
  }
}
