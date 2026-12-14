export type Point = { x: number; y: number }
export type Area = Point & { w: number; h: number; round: boolean }
export const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, Math.round(n)))

export function select(a: Point, b: Point, round: boolean): Area {
  const dx = b.x - a.x, dy = b.y - a.y
  const side = Math.min(Math.abs(dx), Math.abs(dy))
  const w = round ? side : Math.abs(dx)
  const h = round ? side : Math.abs(dy)
  return { x: dx < 0 ? a.x - w : a.x, y: dy < 0 ? a.y - h : a.y, w, h, round }
}

export function fit(area: Area, width: number, height: number): Area {
  const w = clamp(area.w, 1, area.round ? Math.min(width, height) : width)
  const h = area.round ? w : clamp(area.h, 1, height)
  return { ...area, w, h, x: clamp(area.x, 0, width - w), y: clamp(area.y, 0, height - h) }
}

export function cut(source: HTMLCanvasElement, area: Area) {
  const out = document.createElement('canvas')
  out.width = area.w
  out.height = area.h
  const ctx = out.getContext('2d')
  if (!ctx) throw Error('Memória insuficiente para recortar.')
  if (area.round) {
    ctx.beginPath()
    ctx.arc(area.w / 2, area.h / 2, area.w / 2, 0, Math.PI * 2)
    ctx.clip()
  }
  ctx.drawImage(source, area.x, area.y, area.w, area.h, 0, 0, area.w, area.h)
  return out
}
