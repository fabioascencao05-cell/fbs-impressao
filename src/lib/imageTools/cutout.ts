export type CutoutSettings = { tolerance: number; shadows: boolean; holes: boolean }

// Estimate the backdrop from the perimeter, never from the centre of a logo.
export function cutout(image: ImageData, settings: CutoutSettings) {
  const { width: w, height: h, data } = image
  const edge: number[] = []
  for (let x = 0; x < w; x++) edge.push(x, (h - 1) * w + x)
  for (let y = 1; y < h - 1; y++) edge.push(y * w, y * w + w - 1)
  const solid = edge.filter(i => data[i * 4 + 3] >= 240)
  if (solid.length < edge.length * 0.5) throw new Error('As bordas já são transparentes. Use Retocar fundo para ajustes locais.')
  const [r, g, b] = [0, 1, 2].map(c => solid.map(i => data[i * 4 + c]).sort((a,b) => a-b)[solid.length >> 1])
  const tolerance = Math.min(100, Math.max(0, settings.tolerance))
  function matches(i: number, shadows: boolean) {
    const k = i * 4
    if (!data[k + 3]) return true
    const dr = r - data[k], dg = g - data[k + 1], db = b - data[k + 2]
    const hi = Math.max(dr, dg, db), lo = Math.min(dr, dg, db)
    if (hi <= tolerance && lo >= -tolerance) return true
    // Only neutral darkening on a light background. Never recolour edge pixels.
    return shadows && Math.min(r,g,b) >= 190 && lo > 0 && hi <= 45 && hi - lo <= 10
  }
  if (solid.filter(i => matches(i, false)).length < solid.length * 0.65)
    throw new Error('Fundo irregular. Escolha Foto com IA ou ajuste a tolerância.')

  // Flood fill in horizontal runs. Preserve enclosed whites unless opted in.
  const seen = new Uint8Array(w * h)
  const pending = edge
  let removed = 0
  function erase(i: number) {
    seen[i] = 1
    if (data[i * 4 + 3]) removed++
    data[i * 4 + 3] = 0
  }
  function open(i: number) { return !seen[i] && matches(i, settings.shadows) }
  while (pending.length) {
    let i = pending.pop()!
    if (!open(i)) continue
    while (i % w && open(i - 1)) i--
    let above = false, below = false
    do {
      erase(i)
      const up = i >= w && open(i - w)
      const down = i < w * (h - 1) && open(i + w)
      if (up && !above) pending.push(i - w)
      if (down && !below) pending.push(i + w)
      above = up
      below = down
      i++
    } while (i % w && open(i))
  }
  let visible = 0
  for (let i = 0; i < w * h; i++) {
    if (!data[i * 4 + 3]) continue
    if (settings.holes && matches(i, false)) erase(i)
    else visible++
  }
  if (!visible || !removed) throw new Error('Não foi possível separar a arte do fundo. Diminua a tolerância ou use Foto com IA.')
  return image
}
