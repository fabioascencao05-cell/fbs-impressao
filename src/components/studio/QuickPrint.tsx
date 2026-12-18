import { PreviewBackground } from './PreviewBackground'
import { previewFill } from './previewFill'
import { useLayoutEffect, useRef, useState } from 'react'
import { Check, Download, Eye, Loader2, SendHorizonal, Shirt, SlidersHorizontal, Trash2, Type, Undo2, Upload, ZoomIn, ZoomOut } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { StudioAsset } from './studioTypes'

const colors = [
  ['Preta','#000000'], ['Branca','#ffffff'], ['Marinho','#11223c'],
  ['Marrom','#633e2d'], ['Off-white','#eee4ce'], ['Vermelha','#c61927'],
]
const cm = (v:number) => v.toLocaleString('pt-BR',{maximumFractionDigits:2})

type Props = {
  asset: StudioAsset | null
  assets: StudioAsset[]
  disabled: boolean
  updating: boolean
  color: string
  chooseColor: (color:string)=>void
  chooseSize: (size:number|'A4'|'A3')=>void
  openFile: ()=>void
  manual: ()=>void
  text: ()=>void
  select: (id:string)=>void
  remove: ()=>void
  cancel: ()=>void
  undo: ()=>void
  retry: ()=>void
  download: ()=>void
  sheet: ()=>void
  advanced: ()=>void
  editOriginal: ()=>void
  restore?: ()=>void
  storageError: boolean
  onDrop: (event:React.DragEvent)=>void
}

export function QuickPrint(p:Props) {
  const a=p.asset
  const [original,setOriginal]=useState(false)
  const [background,setBackground]=useState('shirt')
  const [zoom,setZoom]=useState(100)
  const viewport=useRef<HTMLDivElement>(null)
  const position=useRef({x:.5,y:.5})
  const pan=useRef<{x:number;y:number} | null>(null)
  function changeZoom(value:number) {
    const el=viewport.current
    if(el) position.current={
      x:(el.scrollLeft+el.clientWidth/2)/el.scrollWidth,
      y:(el.scrollTop+el.clientHeight/2)/el.scrollHeight,
    }
    setZoom(value)
  }
  useLayoutEffect(()=>{
    const el=viewport.current
    if(!el) return
    el.scrollLeft=el.scrollWidth*position.current.x-el.clientWidth/2
    el.scrollTop=el.scrollHeight*position.current.y-el.clientHeight/2
  },[zoom])
  const [drag,setDrag]=useState(false)
  const name=colors.find(([,value])=>value===p.color)?.[0] ?? p.color
  const width=Number(a?.printWidth?.replace(',','.'))
  const pending=p.disabled || p.updating
  const swatches=<fieldset disabled={p.disabled} className="min-w-0 space-y-3">
    <legend className="flex items-center gap-2 text-sm font-semibold"><Shirt size={17}/>Camiseta <span className="font-normal text-muted-foreground">{name}</span></legend>
    <div className="flex flex-wrap items-center gap-2.5">
      {colors.map(([label,value])=><button type="button" key={value} aria-label={label} title={`Prepara a estampa para camiseta ${label.toLowerCase()}. Essa cor será retirada da arte e o PNG será recalculado.`}
        aria-pressed={value===p.color} style={{background:value}} onClick={()=>{setOriginal(false);setBackground('shirt');p.chooseColor(value)}}
        className="grid h-8 w-8 place-items-center rounded-full border border-slate-400/50 ring-offset-2 ring-offset-card aria-pressed:ring-2 aria-pressed:ring-primary">
        {value===p.color && <Check size={17} color={['#ffffff','#eee4ce'].includes(value)?'#111':'white'}/>}
      </button>)}
      <label title="Escolha a cor real da camiseta. O sistema recalcula a estampa para essa cor." className="relative grid h-8 w-8 cursor-pointer place-items-center overflow-hidden rounded-full border" style={{background:'conic-gradient(#ef4444,#facc15,#22c55e,#06b6d4,#6366f1,#ec4899,#ef4444)'}}>
        <span className="grid h-5 w-5 place-content-center rounded-full bg-card">+</span>
        <input title="Escolha a cor real da camiseta. Essa escolha altera o tratamento e o PNG." aria-label="Cor da camiseta" type="color" value={p.color} className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          onChange={e=>{setOriginal(false);setBackground('shirt');p.chooseColor(e.target.value)}}/>
      </label>
    </div>
  </fieldset>
  return <main className={cn('h-full overflow-y-auto p-3 md:p-5',drag && 'ring-2 ring-inset ring-primary')}
    onDragOver={e=>{e.preventDefault();setDrag(true)}} onDragLeave={e=>{if(!(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget)) setDrag(false)}}
    onDrop={e=>{setDrag(false);if(pending) e.preventDefault();else p.onDrop(e)}}>
    {p.storageError && <p role="alert">Não foi possível salvar neste navegador. Baixe o PNG antes de fechar.</p>}
    {p.restore && <Button variant="outline" size="sm" title="Recupera a última arte removida desta tela." onClick={p.restore}>Desfazer exclusão</Button>}
    {!a ? <div className="mx-auto flex min-h-full max-w-2xl flex-col justify-center gap-5 py-4">
      <div className="text-center">
        <h1 className="text-2xl font-bold sm:text-3xl">Halftone automático</h1>
        <p className="mt-2 text-sm text-muted-foreground">Envie a arte para ver a estampa na cor da camiseta.</p>
      </div>
      <button className={cn('fbs-upload-zone flex w-full flex-col items-center gap-3 rounded-3xl border-2 border-dashed px-5 py-10 sm:py-14',drag && 'ring-2 ring-primary')} disabled={pending} title="Escolha uma imagem do computador. O halftone será aplicado automaticamente." onClick={p.openFile}>
        <span className="grid h-14 w-14 place-items-center rounded-2xl bg-primary/10 text-primary"><Upload size={28}/></span>
        <span className="rounded-xl bg-primary px-7 py-3 font-semibold text-primary-foreground">Escolher imagem</span>
        <span className="text-sm">ou arraste a arte aqui</span>
        <span className="text-xs text-muted-foreground">PNG, JPG, WebP ou SVG · até 20 MB por arquivo</span>
      </button>
      <div className="mx-auto rounded-2xl border bg-card p-4">{swatches}</div>
      <div className="flex flex-wrap justify-center gap-2">
        <Button variant="ghost" size="sm" disabled={pending} title="Abre a imagem para editar texto, recortar ou tirar o fundo, sem aplicar halftone automaticamente." onClick={p.manual}>Abrir sem halftone</Button>
        <Button variant="ghost" size="sm" disabled={pending} title="Cria uma frase e permite escolher fonte, cor e texto em curva." onClick={p.text}><Type/>Criar só texto</Button>
      </div>
    </div> : <div className="mx-auto flex h-full max-w-[1540px] flex-col gap-3">
      <header className="flex flex-wrap items-center gap-2">
        <Button variant="outline" disabled={pending} title="Escolha uma imagem do computador. O halftone será aplicado automaticamente." onClick={p.openFile}><Upload/>Nova imagem</Button>
        {p.assets.length>1 ? <select className="min-w-0 max-w-[50%] flex-1 truncate rounded-lg border bg-card p-2 text-sm" value={a.id} disabled={pending}
          title="Escolha qual das imagens importadas você quer visualizar e baixar." aria-label="Arte atual" onChange={e=>p.select(e.target.value)}>{p.assets.map((item,i)=><option key={item.id} value={item.id}>{i+1} · {item.name}</option>)}</select>
          : <h2 className="min-w-0 flex-1 truncate text-sm font-medium">{a.name}</h2>}
        <Button size="icon" variant="ghost" disabled={pending} aria-label="Remover arte" title="Remove esta arte da lista. Você poderá desfazer a exclusão." onClick={p.remove}><Trash2/></Button>
      </header>
      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(0,1fr)_350px] lg:pb-1">
        <section className="fbs-preview-panel flex min-h-[max(310px,36vh)] min-w-0 flex-col overflow-hidden rounded-2xl border bg-card lg:min-h-[440px]">
          <div className="flex flex-wrap items-center justify-between gap-1 p-2">
            <Button size="sm" variant="ghost" aria-pressed={original} disabled={pending || !a.screen} title={original?"Mostra a estampa tratada. O arquivo original permanece guardado.":"Mostra a imagem que você enviou, para comparar com o tratamento."} onClick={()=>setOriginal(!original)}><Eye/>{original?'Ver resultado':'Ver original'}</Button>
            {a.screen && <Button size="sm" variant="ghost" disabled={pending} title="Desfaz o halftone e recupera a arte anterior ao tratamento." onClick={p.undo}><Undo2/>Desfazer halftone</Button>}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-1 border-t px-3 py-1.5">
            <PreviewBackground value={background} shirt={a.screen?.color ?? p.color} onChange={setBackground}/>
            <div className="flex items-center gap-1">
              <Button size="icon" variant="outline" className="h-8 w-8" title="Diminui a imagem somente na tela. O tamanho de impressão permanece igual." aria-label="Diminuir zoom" disabled={zoom<=100} onClick={()=>changeZoom(zoom-50)}><ZoomOut/></Button>
              <output className="w-12 text-center text-xs tabular-nums" title="Percentual de ampliação da visualização. Não altera o tamanho da impressão." aria-label="Zoom da prévia">{zoom}%</output>
              <Button size="icon" variant="outline" className="h-8 w-8" title="Amplia os detalhes somente na tela. Depois, arraste para examinar outras partes." aria-label="Aumentar zoom" disabled={zoom>=800} onClick={()=>changeZoom(zoom+50)}><ZoomIn/></Button>
              <Button size="sm" variant="ghost" disabled={zoom===100} title="Volta a mostrar a arte inteira dentro da prévia." onClick={()=>changeZoom(100)}>Enquadrar</Button>
            </div>
          </div>
          <div className="relative min-h-0 flex-1">
            <div ref={viewport} className={cn('absolute inset-0 overflow-auto',zoom>100 && 'cursor-grab active:cursor-grabbing')}
              style={{background:previewFill(background,a.screen?.color ?? p.color),backgroundSize:'20px 20px'}}
              onPointerDown={e=>{
                if(zoom<=100 || e.pointerType!=='mouse' || e.button!==0) return
                const el=e.currentTarget
                pan.current={x:e.clientX+el.scrollLeft,y:e.clientY+el.scrollTop}
                el.setPointerCapture(e.pointerId)
              }}
              onPointerMove={e=>{
                if(!pan.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return
                e.currentTarget.scrollLeft=pan.current.x-e.clientX
                e.currentTarget.scrollTop=pan.current.y-e.clientY
              }}
              onLostPointerCapture={()=>{pan.current=null}}>
              <img className="max-w-none select-none object-contain" draggable={false}
                style={{width:zoom+'%',height:zoom+'%',padding:zoom*0.12}}
                src={original?a.originalUrl:a.resultUrl} alt={a.name}/>
            </div>
            {pending && <div role="status" className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-background/85 text-sm">
              <Loader2 className="animate-spin text-primary"/>{a.busy || 'Preparando a estampa…'}
              {a.progress!=null && <progress className="max-w-[65%] accent-primary" value={a.progress} max="1"/>}
              {a.busy && <Button size="sm" variant="outline" title="Interrompe o processamento e mantém a versão anterior da arte." onClick={p.cancel}>Cancelar halftone</Button>}
            </div>}
          </div>
        </section>
        <aside className="flex flex-col gap-5 rounded-2xl border bg-card p-4 lg:overflow-y-auto">
          {swatches}
          {a.screen && <div className="space-y-2 border-t pt-4">
            <h2 className="text-sm font-semibold">Tamanho da estampa</h2>
            <div className="grid grid-cols-2 gap-2">{([28,9,'A4','A3'] as const).map(size=>
              <button title={typeof size==="number" ? `Define ${size} cm de largura para a impressão e mantém a proporção da arte.` : `Ajusta a arte para caber em uma folha ${size}, sem deformar.`} key={size} disabled={p.disabled} className="rounded-lg border px-2 py-2 text-sm font-medium aria-pressed:border-primary aria-pressed:bg-primary/10 aria-pressed:text-primary"
                aria-pressed={typeof size==='number' ? !a.fitPaper && width===size : !!a.fitPaper && a.paper===size}
                onClick={()=>{setOriginal(false);p.chooseSize(size)}}>{size===28?'Costas 28 cm':size===9?'Peito 9 cm':size}</button>)}</div>
            <p className="text-sm">{cm(width)} × {cm(width*a.height/a.width)} cm · {a.printPpi} DPI</p>
            {!a.screen.before.svg && a.sourceWidth*2.54/width<150 && <p className="text-xs text-amber-700 dark:text-amber-300">A imagem pode ficar pixelada. Confira com o zoom ou escolha um tamanho menor.</p>}
          </div>}
          {a.quickError && !pending && <p role="alert" className="rounded-lg border border-amber-500/50 p-3 text-sm">{a.quickError}{a.screen && ' O PNG mantém a última versão exibida.'}</p>}
          <div className="space-y-2">
            {a.screen ? <>
              <Button className="h-12 w-full text-base" disabled={pending} title="Baixa o PNG tratado, com transparência e o tamanho escolhido. O fundo da prévia não vai no arquivo." onClick={p.download}><Download/>Baixar PNG para impressão</Button>
              <Button className="w-full" variant="outline" disabled={pending} title="Envia a arte no tamanho escolhido para organizar junto das outras na folha DTF." onClick={p.sheet}><SendHorizonal/>Usar na folha</Button>
              <p className="text-center text-xs text-muted-foreground">A cor da camiseta fica transparente no PNG.</p>
            </> : !pending && <>
              <Button className="w-full" title="Prepara a retícula para a cor da camiseta usando os ajustes automáticos." onClick={p.retry}>Aplicar halftone</Button>
              <Button className="w-full" variant="outline" title="Abre a arte para tratamento manual, sem aplicar halftone automaticamente." onClick={p.editOriginal}>Abrir sem halftone</Button>
            </>}
          </div>
          <button className="flex items-center justify-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground" disabled={pending} title="Abre opções de tamanho, tratamento e ajustes técnicos. Para o uso diário, os parâmetros automáticos já estão configurados." onClick={p.advanced}>
            <SlidersHorizontal size={16}/>Mais ajustes
          </button>
        </aside>
      </div>
    </div>}
  </main>
}
