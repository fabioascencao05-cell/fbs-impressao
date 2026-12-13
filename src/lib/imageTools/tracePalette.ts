// A regular sampling grid can miss narrow lettering entirely. Use the most
// common visible colours and reserve transparency as a separate layer.
export function tracePalette(pixels: Uint8ClampedArray, limit: number, flat = false) {
  const counts = new Map<number, number>()
  const bins = new Map<number, { count: number; r: number; g: number; b: number }>()
  let transparent = false
  let visible = 0
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i+3] < 128) {
      transparent = true
      pixels.fill(0, i, i + 4)
      continue
    }
    pixels[i+3] = 255
    const r = pixels[i], g = pixels[i+1], b = pixels[i+2]
    const key = (r >> 3) * 1024 + (g >> 3) * 32 + (b >> 3)
    const bin = bins.get(key)
    visible++
    const rgb = r * 65536 + g * 256 + b
    const count = (counts.get(rgb) ?? 0) + 1
    if (counts.size < 65536 || counts.has(rgb)) counts.set(rgb, count)
    if (bin) {
      bin.count++
      if (count > (counts.get(bin.r * 65536 + bin.g * 256 + bin.b) ?? 0)) Object.assign(bin, {r,g,b})
    } else bins.set(key, { count: 1, r, g, b })
  }
  if (!bins.size) throw new Error('Nenhum traço opaco encontrado para vetorizar.')
  const ranked = [...bins.values()].sort((a,b) => b.count - a.count)
  // On flat artwork, ignore rare antialias colours if the dominant colours
  // already account for almost every pixel. Detailed mode keeps those shades.
  const main = ranked.filter(bin => bin.count >= visible * 0.002)
  const simplify = flat && main.reduce((sum, bin) => sum + bin.count, 0) >= visible * 0.98
  const palette = (simplify ? main : ranked)
    .slice(0, limit - Number(transparent)).map(({r,g,b}) => ({r,g,b,a:255}))
  if (transparent) palette.push({r:0,g:0,b:0,a:0})
  return palette
}
