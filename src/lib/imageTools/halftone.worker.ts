import { encodeRgbaPng } from '../pngWriter'
import type { ContentBox } from '../trimImage'
import { printSize } from './printPng'
import { createHalftone } from './halftone'
import { screenStrip } from './shirtScreen'
import type { HalftoneJob, HalftoneOutput } from './halftoneJob'

const report=(progress:number,stage:string)=>self.postMessage({progress,stage})

function contentBox(image:ImageBitmap,notify=true):ContentBox {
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
          if(!data[(y*tw+x)*4+3]) continue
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

async function shirt(job:Extract<HalftoneJob,{mode:'shirt'}>):Promise<HalftoneOutput> {
  report(.02,'Abrindo a arte…')
  const image=await createImageBitmap(job.input)
  const canvas=new OffscreenCanvas(1,1)
  const preview=new OffscreenCanvas(1,1)
  try {
    const box=job.box && !job.box.scanFailed && !job.box.empty && job.box.naturalWidthPx===image.width && job.box.naturalHeightPx===image.height ? job.box : contentBox(image)
    const {width,height}=printSize(box,job.ppi,job.widthCm)
    // The result can be 70+ MP (A3 at 600 PPI). Keep only a strip and a
    // small preview in memory, never an additional full-resolution canvas.
    canvas.width=width
    canvas.height=Math.min(128,height)
    const ctx=canvas.getContext('2d',{willReadFrequently:true})!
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
      if(!visible) throw new Error('A retícula ficou vazia. Escolha outra cor de camiseta ou reduza a tolerância.')
    }
    const blob=await encodeRgbaPng(width,height,job.ppi,strips())
    report(.99,'Finalizando a prévia…')
    return {blob,preview:await preview.convertToBlob({type:'image/png'}),width,height,box,svg:null,dotCount:0,capped:false}
  } finally {
    image.close()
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
