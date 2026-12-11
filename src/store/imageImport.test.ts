import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useGangSheetStore } from './useGangSheetStore'
import { requestedImageTotals } from '@/lib/consumption'

// Isolate browser decoding; use real File bytes and the real physical-density
// reader so the import/store conversion is tested independently of the UI.
vi.mock('@/lib/trimImage', () => ({ computeContentBox: vi.fn().mockResolvedValue({
  xPx: 0, yPx: 0, widthPx: 1000, heightPx: 500, naturalWidthPx: 1000, naturalHeightPx: 500,
}) }))
vi.mock('@/lib/shapeMask', () => ({ readOccupancyMask: vi.fn().mockResolvedValue(null) }))

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('Worker', vi.fn(() => ({ postMessage: vi.fn(), terminate: vi.fn() })))
  useGangSheetStore.getState().reset()
})
afterEach(() => { useGangSheetStore.getState().reset(); vi.useRealTimers(); vi.unstubAllGlobals() })

it('importa a medida física do PNG sem iniciar o encaixe', async () => {
  const data = new ArrayBuffer(29), view = new DataView(data)
  view.setUint32(0, 0x89504e47); view.setUint32(4, 0x0d0a1a0a)
  view.setUint32(8, 9); view.setUint32(12, 0x70485973)
  view.setUint32(16, 10000); view.setUint32(20, 10000); view.setUint8(24, 1)
  await useGangSheetStore.getState().addImages([new File([data], '10x5.png', { type: 'image/png' })])
  const state = useGangSheetStore.getState(), image = state.images[0]
  vi.advanceTimersByTime(1000)
  expect(Worker).not.toHaveBeenCalled()
  expect(state.packingProgress).toBeNull()
  expect(state.pages).toEqual([])
  expect(image.sourceDpi).toBe(254)
  expect(image.widthCm).toBe(10)
  expect(image.heightCm).toBe(5)
  expect(requestedImageTotals(state.images).imageAreaCm2).toBe(50)
  state.updateWidthCm(image.id, 20)
  state.updateQuantity(image.id, 3)
  expect(requestedImageTotals(useGangSheetStore.getState().images)).toEqual({ units: 3, imageAreaCm2: 600 })
  state.removeImage(image.id)
  expect(useGangSheetStore.getState().packingProgress).toBeNull()
  expect(requestedImageTotals(useGangSheetStore.getState().images)).toEqual({ units: 0, imageAreaCm2: 0 })
})

it('sem DPI informado usa a sugestão de 300 DPI; um arquivo recusado não altera a fila', async () => {
  const state = useGangSheetStore.getState()
  await state.addImages([new File(['no metadata'], 'art.webp', { type: 'image/webp' })])
  const images = useGangSheetStore.getState().images
  expect(images[0].sourceDpi).toBeUndefined()
  expect(images[0].widthCm).toBeCloseTo(8.4666666667, 9)
  expect(await state.addImages([new File(['text'], 'invalid.txt', { type: 'text/plain' })])).toEqual({ added: 0, skipped: 1 })
  expect(useGangSheetStore.getState().images).toBe(images)
})

it('envia e reenvia mockups com medida, quantidade e identidade sem perder a folha de outra arte', async () => {
  const file = new File(['<svg/>'], 'frente.svg', { type: 'image/svg+xml' })
  const front = { file, widthCm: 25, quantity: 5, transferKey: 'mockup:front', transferGroup: 'mockup', transferFingerprint: 'v1' }
  const back = { ...front, transferKey: 'mockup:back', widthCm: 27 }
  const state = useGangSheetStore.getState()
  await state.addImages([new File(['image'], 'avulsa.webp', { type: 'image/webp' })])
  const loose = useGangSheetStore.getState().images[0]
  useGangSheetStore.setState({
    pages: [{ index: 0, usedHeightCm: loose.heightCm + 4, items: [{
      ...loose, id: 'posicao-manual', sourceImageId: loose.id, xCm: 3, yCm: 4, angle: 0,
    }] }],
  })
  const layout = useGangSheetStore.getState().pages
  await state.addImages([], [front, back])
  const imports = useGangSheetStore.getState().images.slice(1)
  expect(imports[0]).toMatchObject({ widthCm: 25, heightCm: 12.5, quantity: 5 })
  expect(useGangSheetStore.getState().pages).toBe(layout)
  await state.addImages([], [front, back])
  expect(useGangSheetStore.getState().images.slice(1)).toEqual(imports)
  await state.addImages([], [front])
  expect(useGangSheetStore.getState().images).toEqual([loose, imports[0]])
  expect(useGangSheetStore.getState().pages[0].items[0].id).toBe('posicao-manual')
})

it('envia a largura definida no Studio para a área visível e atualiza a mesma arte', async () => {
  const { computeContentBox } = await import('@/lib/trimImage')
  vi.mocked(computeContentBox).mockResolvedValue({
    xPx: 200, yPx: 300, widthPx: 1000, heightPx: 500, naturalWidthPx: 1800, naturalHeightPx: 1400,
  })
  try {
    const file = new File(['imagem'], 'studio.png', { type: 'image/png' })
    const entry = { file, widthCm: 9, quantity: 1, trimToContent: true, effectivePpi: 282,
      transferKey: 'studio:art', transferFingerprint: 'v1' }
    const state = useGangSheetStore.getState()
    await state.addImages([], [entry])
    const initial = useGangSheetStore.getState().images[0]
    expect(initial).toMatchObject({ widthCm: 9, heightCm: 4.5, contentXPx: 200, contentWidthPx: 1000, effectivePpi: 282 })
    await state.addImages([], [entry])
    expect(useGangSheetStore.getState().images).toEqual([initial])
    await state.addImages([], [{ ...entry, widthCm: 18, effectivePpi: 141 }])
    expect(useGangSheetStore.getState().images).toHaveLength(1)
    expect(useGangSheetStore.getState().images[0]).toMatchObject({ widthCm: 18, heightCm: 9, effectivePpi: 141 })
  } finally {
    vi.mocked(computeContentBox).mockResolvedValue({
      xPx: 0, yPx: 0, widthPx: 1000, heightPx: 500, naturalWidthPx: 1000, naturalHeightPx: 500,
    })
  }
})

it('substitui o envio de um pedido quando a modelagem muda, inclusive se o pedido ficar vazio', async () => {
  const state = useGangSheetStore.getState()
  const file = new File(['<svg/>'], 'frente.svg', { type: 'image/svg+xml' })
  const entry = { file, widthCm: 9, quantity: 5, transferFingerprint: 'v1' }
  await state.addImages([], [
    { ...entry, transferGroup: 'outro:basic', transferKey: 'outro:basic:front' },
    { ...entry, transferGroup: 'pedido:basic', transferKey: 'pedido:basic:front' },
  ])
  const other = useGangSheetStore.getState().images[0]
  const groups = ['pedido:basic', 'pedido:baby', 'pedido:polo']
  const polo = { ...entry, transferGroup: 'pedido:polo', transferKey: 'pedido:polo:front' }
  await state.addImages([], [polo], groups)
  const images = useGangSheetStore.getState().images
  expect(images).toHaveLength(2)
  expect(images[0]).toBe(other)
  expect(images[1]).toMatchObject({ transferKey: 'pedido:polo:front', widthCm: 9, quantity: 5 })
  await state.addImages([], [polo], groups)
  expect(useGangSheetStore.getState().images).toBe(images)
  await state.addImages([], [], groups)
  expect(useGangSheetStore.getState().images).toEqual([other])
})
