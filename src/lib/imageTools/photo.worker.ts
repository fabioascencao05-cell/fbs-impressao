import { removeBackground } from '@imgly/background-removal'

self.onmessage = async ({ data }: MessageEvent<{ input: Blob; fast: boolean }>) => {
  try {
    const result = await removeBackground(data.input, {
      model: data.fast ? 'isnet_quint8' : 'isnet_fp16',
      device: 'cpu',
      output: { format: 'image/png' },
      progress: (key, current, total) => self.postMessage({ key, current, total }),
    })
    self.postMessage({ result })
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : 'Falha no recorte de foto.' })
  }
}
