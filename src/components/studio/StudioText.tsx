import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import '@fontsource/archivo-black/latin-400.css'
import '@fontsource/playfair-display/latin-700.css'
import { Button } from '@/components/ui/button'
import { loadImageFromBlob, canvasToBlob } from '@/lib/imageTools/imageUtils'
import { baseline, drawText, outline, shapes, typeface, type Phrase, type Point, type TextLayer } from './textPath'

type Props = {
  layer: TextLayer
  onClose: () => void
  onSave: (blob: Blob, layer: TextLayer) => Promise<void>
}
const fonts = ['Archivo Black','Inter','Playfair Display','Arial','Georgia','Impact','Courier New','Times New Roman']

export default function StudioText({ layer, onClose, onSave }: Props) {
  const dialog=useRef<HTMLDialogElement>(null)
  const preview=useRef<HTMLCanvasElement>(null)
  const [p,set]=useState(layer.phrase)
  const [image,setImage]=useState<HTMLImageElement>()
  const [drawing,setDrawing]=useState(false)
  const [ready,setReady]=useState(false)
  const [fits,setFits]=useState(false)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const drag=useRef<Point>()
  const w=image?.naturalWidth || 3000, h=image?.naturalHeight || 2100
  const pad=image ? Math.round(Math.min(w,h)*.18) : 0
  const width=w+2*pad, height=h+2*pad
  const edge=useMemo(()=>image ? outline(image,w,h) : [],[image,w,h])
  const d=baseline(p,w,h,edge)
  const patch=(v:Partial<Phrase>)=>set(old=>({...old,...v}))
  useEffect(()=>{
    const node=dialog.current!
    node.showModal()
    if(layer.base) void loadImageFromBlob(layer.base).then(setImage).catch(()=>setError('Não foi possível abrir a imagem.'))
    return ()=>node.close()
  },[layer.base])
  const fontSpec=typeface(p,100)
  useEffect(()=>{
    let active=true
    setReady(false)
    setError('')
    async function load() {
      if(p.custom && p.font.startsWith('FBS-') && !Array.from(document.fonts).some(f=>f.family===p.font)) {
        const face=await new FontFace(p.font,await p.custom.arrayBuffer()).load()
        if(active) document.fonts.add(face)
      }
      await document.fonts.load(fontSpec)
      if(active) setReady(true)
    }
    void load().catch(()=>{if(active) setError('Fonte inválida. Escolha outra fonte.')})
    return ()=>{active=false}
  },[p.font,p.custom,fontSpec])

  const render=useCallback((canvas: HTMLCanvasElement, guide: boolean)=>{
    const ratio=guide ? Math.min(1,1500/Math.max(width,height)) : 1
    canvas.width=Math.round(width*ratio)
    canvas.height=Math.round(height*ratio)
    const ctx=canvas.getContext('2d')!
    ctx.scale(ratio,ratio)
    if(image) ctx.drawImage(image,pad,pad)
    ctx.translate(width/2+p.x,height/2+p.y)
    return drawText(ctx,p,d,w,guide)
  },[width,height,image,pad,p,d,w])
  useEffect(()=>{
    if(preview.current && ready) setFits(render(preview.current,true))
  },[ready,render])
  function pointer(e:PointerEvent<HTMLCanvasElement>) {
    const r=e.currentTarget.getBoundingClientRect()
    return {x:((e.clientX-r.left)/r.width-.5)*width,y:((e.clientY-r.top)/r.height-.5)*height}
  }
  function start(e:PointerEvent<HTMLCanvasElement>) {
    if(!e.isPrimary) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const pt=pointer(e)
    drag.current={x:pt.x-p.x,y:pt.y-p.y}
    if(drawing) patch({x:0,y:0,path:[pt]})
  }
  function move(e:PointerEvent<HTMLCanvasElement>) {
    if(!e.isPrimary || !drag.current) return
    const pt=pointer(e)
    if(drawing) {
      set(old=>{
        const last=old.path.at(-1)
        if(last && Math.hypot(last.x-pt.x,last.y-pt.y)<w/80) return old
        return {...old,path:[...old.path,pt]}
      })
    } else patch({x:pt.x-drag.current.x,y:pt.y-drag.current.y})
  }
  async function apply() {
    setBusy(true)
    setError('')
    try {
      if(width*height>80000000 || Math.max(width,height)>16000) throw new Error('Matriz muito grande para compor texto. Reduza a resolução.')
      const canvas=document.createElement('canvas')
      if(!render(canvas,false)) throw new Error('Mova o texto para dentro da área.')
      await onSave(await canvasToBlob(canvas),{base:layer.base,phrase:p})
    } catch(e) { setError(String(e));setBusy(false) }
  }
  const range=(key:'size'|'tracking'|'bend'|'span'|'offset',label:string,min:number,max:number)=>
    <label className="grid grid-cols-[8rem_1fr] items-center gap-1">{label}
      <input className="w-full accent-teal-500" type="range" min={min} max={max} value={p[key]} onChange={e=>patch({[key]:Number(e.target.value)})}/>
    </label>
  return <dialog ref={dialog} aria-label="Texto em curva" onCancel={e=>{e.preventDefault();if(!busy) onClose()}}
    className="w-[min(1100px,96vw)] max-w-none rounded-2xl border bg-card text-foreground shadow-2xl backdrop:bg-black/60">
    <div className="grid max-h-[92dvh] overflow-auto md:grid-cols-[1fr_310px]">
      <div className="sticky top-0 z-10 grid min-w-0 place-items-center bg-[#485361] p-3">
        <canvas ref={preview} aria-label="Prévia do texto" className="max-h-[33dvh] max-w-full touch-none md:max-h-[78dvh]"
          style={{cursor:drawing?'crosshair':'move',background:'repeating-conic-gradient(#d6d9de 0 25%,#f5f6f7 0 50%) 0/22px 22px'}}
          onPointerDown={start} onPointerMove={move} onLostPointerCapture={()=>{drag.current=undefined;setDrawing(false)}}/>
      </div>
      <fieldset disabled={busy} className="grid content-start gap-3 p-4 text-xs">
        <h2 className="text-base font-semibold">Texto em curva</h2>
        <input autoFocus aria-label="Frase" className="rounded border bg-background p-2 text-sm" placeholder="Escreva sua frase" maxLength={180}
          value={p.text} onChange={e=>patch({text:e.target.value})}/>
        <div className="flex items-center gap-2">
          <select aria-label="Fonte" className="w-0 flex-1 rounded border bg-background p-2" value={p.font} onChange={e=>patch({font:e.target.value})}>
            {fonts.map(f=><option key={f} style={{fontFamily:f}}>{f}</option>)}
            {p.custom && <option value={'FBS-'+p.custom.lastModified+'-'+p.custom.size}>{p.custom.name}</option>}
          </select>
          <label className="flex items-center gap-2">Cor<input type="color" className="w-9" value={p.color} onChange={e=>patch({color:e.target.value})}/></label>
        </div>
        <label className="cursor-pointer text-primary underline">Carregar fonte do computador
          <input type="file" className="sr-only" accept=".ttf,.otf,.woff,.woff2" onChange={e=>{
            const custom=e.target.files?.[0]
            if(custom) patch({custom,font:'FBS-'+custom.lastModified+'-'+custom.size})
          }}/>
        </label>
        <label className="grid gap-1">Seguir formato
          <select className="rounded border bg-background p-2" value={p.shape} onChange={e=>{
            const shape=e.target.value as Phrase['shape']
            setDrawing(shape==='free')
            patch({shape,x:0,y:0,reverse:false,offset:50})
          }}>
            {Object.entries(shapes).map(([key,label])=><option key={key} value={key} disabled={key==='outline'&&!image}>{label}</option>)}
          </select>
        </label>
        {range('size','Tamanho',2,35)}
        {range('tracking','Entre letras',0,80)}
        {p.shape!=='free' && p.shape!=='outline' && range('span',p.shape==='ring'?'Diâmetro':'Largura da linha',15,100)}
        {(p.shape==='up'||p.shape==='down') && range('bend','Curvatura',1,70)}
        {range('offset','Posição na linha',0,100)}
        {p.shape!=='line' && <label><input type="checkbox" checked={p.reverse} onChange={e=>patch({reverse:e.target.checked})}/> Inverter sentido</label>}
        {p.shape==='free'&&!drawing && <Button size="sm" variant="outline" onClick={()=>setDrawing(true)}>Redesenhar caminho</Button>}
        <p className="text-muted-foreground">{drawing?'Desenhe a linha sobre a imagem com o dedo ou o mouse.':'Arraste para mover. A frase se ajusta à linha. A guia não sai no PNG.'}</p>
        {p.shape==='outline' && <p>Segue a borda superior. Para destacar o desenho, tire o fundo antes.</p>}
        {error && <p role="alert" className="text-destructive">{error}</p>}
        {!fits && p.text.trim() && d && ready && <p role="alert">Texto fora da área. Mova ou diminua.</p>}
        <div className="flex justify-between gap-2">
          <Button size="sm" variant="outline" onClick={onClose}>Cancelar</Button>
          <Button size="sm" disabled={!ready || !fits || drawing || (!!layer.base&&!image)} onClick={apply}>{busy?'Aplicando…':'Aplicar texto'}</Button>
        </div>
      </fieldset>
    </div>
  </dialog>
}
