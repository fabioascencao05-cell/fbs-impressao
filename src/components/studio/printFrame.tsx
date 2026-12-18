import type { ContentBox } from '@/lib/trimImage'
import { frameSize, type Paper } from './frameSize'
export function PrintFrame({paper,box,cm,src,zoom}:{paper:Paper;box:ContentBox;cm:number;src:string;zoom:number}) {
  const {w,h}=frameSize(paper,box)
  const scale=cm/box.widthPx
  const vw=Math.max(w,cm)*1.04, vh=Math.max(h,box.heightPx*scale)*1.04
  return <svg aria-label={'Quadro '+paper} role="img" viewBox={[-vw/2,-vh/2,vw,vh].join(' ')}
    className="w-full" style={{maxHeight:zoom<=100?'52vh':undefined}}>
    <image href={src} width={box.naturalWidthPx*scale} height={box.naturalHeightPx*scale}
      x={-(box.xPx+box.widthPx/2)*scale} y={-(box.yPx+box.heightPx/2)*scale}/>
    <rect x={-w/2} y={-h/2} width={w} height={h} fill="none" stroke="#00a899" strokeWidth="2" strokeDasharray="7 4" vectorEffect="non-scaling-stroke"/>
  </svg>
}
