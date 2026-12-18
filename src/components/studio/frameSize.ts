import type { ContentBox } from '@/lib/trimImage'
export type Paper = 'A4'|'A3'
export function frameSize(paper: Paper, box: ContentBox) {
  const [short,long]=paper==='A4' ? [21,29.7] : [29.7,42]
  const [w,h]=box.widthPx>box.heightPx ? [long,short] : [short,long]
  return {w,h,fit:Math.floor(Math.min(w,h*box.widthPx/box.heightPx)*1000)/1000}
}
