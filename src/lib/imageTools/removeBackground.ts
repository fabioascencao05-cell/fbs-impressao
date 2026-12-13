import { processPixels } from './studioJob'
import type { CutoutSettings } from './cutout'
import { blobToImageData, canvasToBlob } from './imageUtils'

// Background removal runs in the browser so customer artwork is not uploaded
// to a third-party service.  The first use downloads an ONNX model and reports
// its progress; subsequent uses are served from the browser cache.

export type BackgroundQuality = 'quality' | 'fast' | 'flat'

export interface RemoveBgProgress {
  ratio?: number
  stage: string
}

export interface RemoveBackgroundOptions {
  quality?: BackgroundQuality
  settings?: CutoutSettings
  signal?: AbortSignal
  onProgress?: (progress: RemoveBgProgress) => void
}

function describeProgress(key: string, current: number, total: number): RemoveBgProgress {
  const ratio = total > 0 ? Math.max(0, Math.min(1, current / total)) : undefined
  if (key.startsWith('fetch') || key.includes('model')) return { ratio, stage: 'Preparando o modelo de recorte…' }
  if (key.includes('wasm')) return { ratio, stage: 'Preparando o processamento…' }
  return { ratio, stage: 'Separando a arte do fundo…' }
}

export async function removeBackground(input: Blob, options: RemoveBackgroundOptions = {}): Promise<Blob> {
  if (options.quality === 'flat') {
    options.onProgress?.({ stage: 'Recortando pela cor das bordas…' })
    const settings = options.settings ?? { shadows: false, holes: false, tolerance: 16 }
    const result = await processPixels(await blobToImageData(input), { mode: 'cut', settings })
    const canvas = document.createElement('canvas')
    canvas.width = result.width
    canvas.height = result.height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Não foi possível aplicar o recorte.')
    ctx.putImageData(result, 0, 0)
    return canvasToBlob(canvas)
  }
  // The library's proxy flag only applies to GPU inference. Run the CPU
  // model in a dedicated worker so Cancel also stops downloads and inference.
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./photo.worker.ts', import.meta.url), { type: 'module' })
    const timer = setTimeout(() => fail('O modelo demorou demais. Tente Foto rápida ou Fundo liso.'), 150000)
    function stop() {
      worker.terminate()
      clearTimeout(timer)
      options.signal?.removeEventListener('abort', cancel)
    }
    function fail(message: string) { stop(); reject(new Error(message)) }
    function cancel() { fail('Recorte cancelado. A arte foi preservada.') }
    if (options.signal?.aborted) return cancel()
    options.signal?.addEventListener('abort', cancel)
    worker.onerror = () => fail('O recorte de foto não abriu. Tente Fundo liso ou Retocar fundo.')
    worker.onmessage = ({ data }) => {
      if (data.error) return fail('Não foi possível processar a foto. Confira a conexão ou use Fundo liso.')
      if (data.result) { stop(); resolve(data.result); return }
      options.onProgress?.(describeProgress(data.key, data.current, data.total))
    }
    worker.postMessage({ input, fast: options.quality === 'fast' })
  })
}
