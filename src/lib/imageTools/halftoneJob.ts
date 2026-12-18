import type { ContentBox } from '../trimImage'
import type { HalftoneOptions, HalftoneResult } from './halftone'
import type { ShirtScreen } from './shirtScreen'

export type HalftoneJob =
  | { mode:'shirt'; input:Blob; screen:ShirtScreen; ppi:number; widthCm?:number; box?:ContentBox; trimBackdrop?:boolean }
  | { mode:'classic'; input:Blob; options:HalftoneOptions }

export type HalftoneOutput = HalftoneResult & { preview:Blob; box?:ContentBox; outputBox?:ContentBox }
type Reply = { progress:number; stage:string } | { result:HalftoneOutput } | { error:string }

export function processHalftone(job:HalftoneJob, signal:AbortSignal, progress:(ratio:number,stage:string)=>void):Promise<HalftoneOutput> {
  return new Promise((resolve,reject)=>{
    if(signal.aborted) {reject(new DOMException('Cancelado','AbortError'));return}
    const worker=new Worker(new URL('./halftone.worker.ts',import.meta.url),{type:'module'})
    let timer:ReturnType<typeof setTimeout>
    const cleanup=()=>{clearTimeout(timer);worker.terminate();signal.removeEventListener('abort',abort)}
    const fail=(error:Error)=>{cleanup();reject(error)}
    const abort=()=>fail(new DOMException('Cancelado','AbortError'))
    // Bound stalls, including failed decoding or compression. Reset on progress.
    const watch=()=>{clearTimeout(timer);timer=setTimeout(()=>fail(new Error('O halftone demorou demais. A arte foi preservada. Tente novamente.')),90000)}
    signal.addEventListener('abort',abort,{once:true})
    worker.onerror=()=>fail(new Error('Não foi possível processar a retícula. A arte foi preservada.'))
    worker.onmessageerror=()=>fail(new Error('Falha ao receber a retícula. A arte foi preservada.'))
    worker.onmessage=({data}:MessageEvent<Reply>)=>{
      if('error' in data) fail(new Error(data.error))
      else if('result' in data) {cleanup();resolve(data.result)}
      else {watch();progress(data.progress,data.stage)}
    }
    watch()
    try { worker.postMessage(job) } catch(error) {fail(error instanceof Error?error:new Error(String(error)))}
  })
}
