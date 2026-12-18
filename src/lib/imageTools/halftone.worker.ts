import { encodeRgbaPng } from '../pngWriter'
import type { ContentBox } from '../trimImage'
import { printSize } from './printPng'
import { createHalftone } from './halftone'
import { screenStrip } from './shirtScreen'
import { cutout } from './cutout'
import type { HalftoneJob, HalftoneOutput } from './halftoneJob'

const report=(progress:number,stage:string)=>self.postMessage({progress,stage})

function contentBox(image:ImageBitmap,notify=true,mask?:ReturnType<typeof backgroundMask>):ContentBox {
  const w=image.width,h=image.height
  const canvas=new OffscreenCanvas(1024,1024)
  const ctx=canvas.getContext('2d',{willReadFrequently:true})!
  let minX=w,minY=h,maxX=-1,maxY=-1
  try {
    for(let top=0;top<h;top+=1024) {
      for(let left=0;left<w;left+=1024) {
        const tw=Math.min(1024,w-left),th=Math.min(1024,h-top)
        ctx.clearRect(0,0,tw,th)
        ctx.drawImage(image,left,top,tw,th,0,0,tw,th)
        const data=ctx.getImageData(0,0,tw,th).data
        for(let y=0;y<th;y++) for(let x=0;x<tw;x++) {
          const k=(y*tw+x)*4
          if(!data[k+3]) continue
          // Measure the foreground at native resolution BEFORE resizing. The
          // colour of the shirt must never change the scale of the artwork.
          if(mask) {
            const mx=Math.floor((left+x+.5)*mask.canvas.width/w)
            const my=Math.floor((top+y+.5)*mask.canvas.height/h)
            if(mask.removed[my*mask.canvas.width+mx] &&
              Math.max(Math.abs(data[k]-mask.rgb[0]),Math.abs(data[k+1]-mask.rgb[1]),
                Math.abs(data[k+2]-mask.rgb[2]))<=mask.tolerance) continue
          }
          minX=Math.min(minX,left+x);maxX=Math.max(maxX,left+x)
          minY=Math.min(minY,top+y);maxY=Math.max(maxY,top+y)
        }
      }
      if(notify) report(.04+.08*Math.min(1,(top+1024)/h),'Verificando a área da arte…')
    }
    if(maxX<0) throw new Error('A arte está vazia.')
    return {xPx:minX,yPx:minY,widthPx:maxX-minX+1,heightPx:maxY-minY+1,naturalWidthPx:w,naturalHeightPx:h}
  } finally {canvas.width=canvas.height=0}
}

// Detect a solid outer backdrop conservatively. Preserve enclosed areas of
// that colour and leave non-uniform/transparent backgrounds alone.
function backgroundMask(image:ImageBitmap,tolerance:number) {
  const factor=Math.min(1,1800/Math.max(image.width,image.height))
  const mask=new OffscreenCanvas(Math.max(1,Math.round(image.width*factor)),Math.max(1,Math.round(image.height*factor)))
  const ctx=mask.getContext('2d',{willReadFrequently:true})!
  ctx.drawImage(image,0,0,mask.width,mask.height)
  const pixels=ctx.getImageData(0,0,mask.width,mask.height)
  const {data,width:w,height:h}=pixels
  const corners=[0,w-1,(h-1)*w,w*h-1].map(i=>i*4)
  const first=corners[0]
  if(corners.some(i=>data[i+3]<245||[0,1,2].some(c=>Math.abs(data[i+c]-data[first+c])>12))) {
    mask.width=mask.height=0
    return undefined
  }
  const rgb=[data[first],data[first+1],data[first+2]]
  const original=new Uint8Array(w*h)
  for(let i=0;i<original.length;i++) original[i]=data[i*4+3]
  try {cutout(pixels,{tolerance:Math.min(18,tolerance),holes:false,shadows:false})}
  catch {mask.width=mask.height=0;return undefined}
  // Mask only the background removed by flood fill; original transparency
  // is already present in the source and must not get multiplied twice.
  for(let i=0;i<original.length;i++) {
    const k=i*4
    original[i]=original[i] && !data[k+3] ? 1 : 0
    data[k+3]=original[i] ? 0 : 255
  }
  ctx.putImageData(pixels,0,0)
  return {canvas:mask,removed:original,rgb,tolerance:Math.min(18,tolerance)}
}

async function shirt(job:Extract<HalftoneJob,{mode:'shirt'}>):Promise<HalftoneOutput> {
  report(.02,'Abrindo a arte…')
  const image=await createImageBitmap(job.input)
  const canvas=new OffscreenCanvas(1,1)
  const preview=new OffscreenCanvas(1,1)
  let mask:ReturnType<typeof backgroundMask>
  const maskStrip=new OffscreenCanvas(1,1)
  try {
    if(job.screen.cleanBackground) {report(.03,"Identificando fundo sólido…");mask=backgroundMask(image,job.screen.tolerance)}
    const trimMask=job.trimBackdrop ? mask : undefined
    const box=!trimMask && job.box && !job.box.scanFailed && !job.box.empty && job.box.naturalWidthPx===image.width && job.box.naturalHeightPx===image.height
      ? job.box : contentBox(image,true,trimMask)
    const {width,height}=printSize(box,job.ppi,job.widthCm)
    // The result can be 70+ MP (A3 at 600 PPI). Keep only a strip and a
    // small preview in memory, never an additional full-resolution canvas.
    canvas.width=width
    canvas.height=Math.min(128,height)
    const ctx=canvas.getContext('2d',{willReadFrequently:true})!
    if(mask) {maskStrip.width=width;maskStrip.height=canvas.height}
    const maskCtx=mask ? maskStrip.getContext('2d',{willReadFrequently:true})! : undefined
    ctx.imageSmoothingQuality='high'
    const scale=Math.min(1,2400/Math.max(width,height))
    preview.width=Math.max(1,Math.round(width*scale))
    preview.height=Math.max(1,Math.round(height*scale))
    const view=preview.getContext('2d')!
    async function* strips() {
      let visible=false
      for(let top=0;top<height;top+=canvas.height) {
        const rows=Math.min(canvas.height,height-top)
        ctx.clearRect(0,0,width,rows)
        ctx.drawImage(image,box.xPx,box.yPx,box.widthPx,box.heightPx,0,-top,width,height)
        const pixels=ctx.getImageData(0,0,width,rows)
        if(mask && maskCtx) {
          const m=mask.canvas
          maskCtx.clearRect(0,0,width,rows)
          maskCtx.drawImage(m,box.xPx*m.width/image.width,box.yPx*m.height/image.height,box.widthPx*m.width/image.width,box.heightPx*m.height/image.height,0,-top,width,height)
          const coverage=maskCtx.getImageData(0,0,width,rows).data
          const [r,g,b]=mask.rgb
          const data=pixels.data
          // Full-resolution colour check protects tiny foreground lines even
          // when the low-memory connectivity mask has been downsampled.
          for(let k=0;k<data.length;k+=4) if(coverage[k+3]<128 &&
            Math.max(Math.abs(data[k]-r),Math.abs(data[k+1]-g),Math.abs(data[k+2]-b))<=mask.tolerance) data[k+3]=0
        }
        screenStrip(pixels.data,width,top,job.ppi,job.screen)
        for(let i=3;i<pixels.data.length;i+=4) {
          if(pixels.data[i]) visible=true
          else pixels.data[i-3]=pixels.data[i-2]=pixels.data[i-1]=0
        }
        // Preview uses the same screened pixels. Align strip endpoints to
        // whole preview rows to avoid gaps at fractional scales.
        ctx.putImageData(pixels,0,0)
        const y1=Math.round(top*preview.height/height),y2=Math.round((top+rows)*preview.height/height)
        if(y2>y1) view.drawImage(canvas,0,0,width,rows,0,y1,preview.width,y2-y1)
        yield {rgba:pixels.data,rows}
        report(.13+.84*(top+rows)/height,'Criando retícula…')
      }
      if(!visible) throw new Error('A estampa sumiu nessa cor de camiseta. Escolha outra cor ou abra a arte sem halftone.')
    }
    const blob=await encodeRgbaPng(width,height,job.ppi,strips())
    report(.99,'Finalizando a prévia…')
    return {blob,preview:await preview.convertToBlob({type:'image/png'}),width,height,box,svg:null,dotCount:0,capped:false}
  } finally {
    image.close()
    if(mask) mask.canvas.width=mask.canvas.height=0
    maskStrip.width=maskStrip.height=0
    canvas.width=canvas.height=0
    preview.width=preview.height=0
  }
}

self.onmessage=async ({data:job}:MessageEvent<HalftoneJob>)=>{
  try {
    if(job.mode==='shirt') {self.postMessage({result:await shirt(job)});return}
    report(.05,'Criando retícula…')
    const result=await createHalftone(job.input,job.options)
    report(.95,'Finalizando a prévia…')
    const scale=Math.min(1,2400/Math.max(result.width,result.height))
    const bitmap=await createImageBitmap(result.blob)
    const canvas=new OffscreenCanvas(Math.max(1,Math.round(result.width*scale)),Math.max(1,Math.round(result.height*scale)))
    try {
      const outputBox=contentBox(bitmap,false)
      canvas.getContext('2d')!.drawImage(bitmap,0,0,canvas.width,canvas.height)
      self.postMessage({result:{...result,outputBox,preview:await canvas.convertToBlob({type:'image/png'})}})
    } finally {bitmap.close();canvas.width=canvas.height=0}
  } catch(error) {
    self.postMessage({error:error instanceof Error?error.message:'Falha ao criar halftone.'})
  }
}
