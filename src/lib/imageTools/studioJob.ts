import type { StudioJob } from './studio.worker'

export function processPixels<T extends StudioJob>(image: ImageData, job: T): Promise<T['mode'] extends 'cut' ? ImageData : string> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./studio.worker.ts', import.meta.url), { type: 'module' })
    const timer = setTimeout(() => fail('A arte é muito complexa. Tente uma versão mais leve.'), 60000)
    function stop() { clearTimeout(timer); worker.terminate() }
    function fail(message: string) { stop(); reject(new Error(message)) }
    worker.onerror = () => fail('Falha no processamento local. Reduza a resolução e tente novamente.')
    worker.onmessage = ({ data }) => {
      if (data.error) return fail(data.error)
      stop()
      resolve(data.result)
    }
    worker.postMessage({ image, job }, [image.data.buffer])
  })
}
