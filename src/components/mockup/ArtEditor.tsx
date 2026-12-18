
import {useCallback,useMemo,useEffect,useRef,useState,type PointerEvent} from 'react'
import {Hand,ZoomIn,ZoomOut,Lock,Unlock,Download,Paintbrush,Crop,PenTool,Eraser,Circle} from 'lucide-react'
import {Button} from '@/components/ui/button'
import {artUrl,vectorColors,recolorVector,downloadSelectedArtwork} from './artwork'
import type {Layer} from './draft'
import type {Garment} from './garments'
import type {Tool} from '../studio/StudioRetouch'

export default function ArtEditor({layer,garment,onClose,onApply,onRetouch}:{layer:Layer;garment:Garment;onClose:()=>void;onApply:(patch:Partial<Layer>)=>void;onRetouch:(tool:Tool)=>void}) {
  const modal=useRef<HTMLDialogElement>(null)
  const stage=useRef<HTMLDivElement>(null)
  const pan=useRef<{id:number;x:number;y:number;left:number;top:number}>()
  const [zoom,setZoom]=useState(100)
  const [locked,setLocked]=useState(false)
  const [hand,setHand]=useState(true)
  const [art,setArt]=useState(layer.artwork)
  const [shapeColor,setShapeColor]=useState(layer.shapeColor)
  const [textColor,setTextColor]=useState(layer.text?.color)
  const [past,setPast]=useState<{art:string;shapeColor?:string;textColor?:string}[]>([])
  const [future,setFuture]=useState<{art:string;shapeColor?:string;textColor?:string}[]>([])
  const [ppi,setPpi]=useState(600)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const vector=layer.pixels===undefined && !layer.rasterInSvg
  const colors=useMemo(()=>vector?vectorColors(art):[],[art,vector])
  const preview=useMemo(()=>artUrl(art),[art])
  const changed=art!==layer.artwork
  useEffect(()=>{const d=modal.current!;d.showModal();return()=>d.close()},[])
  const step=useCallback((value:number)=>{if(!locked)setZoom(Math.min(1200,Math.max(25,Math.round(value))))},[locked])
  useEffect(()=>{const el=stage.current;if(!el)return;const wheel=(e:WheelEvent)=>{if(locked){if(e.ctrlKey||e.metaKey)e.preventDefault();return}e.preventDefault();step(zoom*(e.deltaY<0?1.2:1/1.2))};el.addEventListener('wheel',wheel,{passive:false});return()=>el.removeEventListener('wheel',wheel)},[zoom,locked,step])
  function reset(){setZoom(100);if(stage.current){stage.current.scrollLeft=0;stage.current.scrollTop=0}}
  function down(e:PointerEvent<HTMLDivElement>){if(!(hand&&e.button===0)&&e.button!==1)return;e.preventDefault();const el=e.currentTarget;el.setPointerCapture(e.pointerId);pan.current={id:e.pointerId,x:e.clientX,y:e.clientY,left:el.scrollLeft,top:el.scrollTop}}
  function move(e:PointerEvent<HTMLDivElement>){const p=pan.current;if(!p||p.id!==e.pointerId)return;e.currentTarget.scrollLeft=p.left+p.x-e.clientX;e.currentTarget.scrollTop=p.top+p.y-e.clientY}
  function recolor(from:string,to:string){
    try{const next=recolorVector(art,from,to);setPast(p=>[...p.slice(-29),{art,shapeColor,textColor}]);setFuture([]);setArt(next);if(layer.shape&&shapeColor===from)setShapeColor(to);if(layer.text&&textColor===from)setTextColor(to);setError('')}catch(e){setError(String(e))}
  }
  function undo(redo=false){
    const source=redo?future:past;const state=source.at(-1);if(!state)return
    const now={art,shapeColor,textColor}
    if(redo){setFuture(p=>p.slice(0,-1));setPast(p=>[...p,now])}else{setPast(p=>p.slice(0,-1));setFuture(p=>[...p,now])}
    setArt(state.art);setShapeColor(state.shapeColor);setTextColor(state.textColor)
  }
  const current:Layer={...layer,artwork:art,shapeColor,text:layer.text&&textColor?{...layer.text,color:textColor}:layer.text}
  async function save(mode:'original'|'native'|'svg'|'print'){setBusy(true);setError('');try{await downloadSelectedArtwork(current,mode,garment,ppi)}catch(e){setError(e instanceof Error?e.message:String(e))}finally{setBusy(false)}}
  function openTool(tool:Tool){if(changed){setError('Aplique as mudanças de cor antes de abrir o retoque.');return}onRetouch(tool)}
  return <dialog ref={modal} className="fbs-art-editor" aria-label="Editor individual de arte" onCancel={e=>{e.preventDefault();if(!busy)onClose()}} onKeyDown={e=>{e.stopPropagation();if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();undo(e.shiftKey)}}}>
    <header><strong>Editor individual · {layer.name}</strong><span>{layer.width.toFixed(2)} × {(layer.width*layer.ratio).toFixed(2)} cm · {vector?'Vetor':'Imagem'}</span><Button size="sm" variant="outline" onClick={onClose} disabled={busy}>Fechar</Button></header>
    <nav className="fbs-art-tools">
      <button title="Mover área de trabalho" aria-pressed={hand} onClick={()=>setHand(v=>!v)}><Hand size={18}/> Mão</button>
      <button disabled={locked} onClick={()=>step(zoom/1.2)} aria-label="Diminuir zoom da arte"><ZoomOut size={18}/></button>
      <input aria-label="Zoom individual" type="range" min={25} max={1200} value={zoom} disabled={locked} onChange={e=>step(+e.target.value)}/><output>{zoom}%</output>
      <button disabled={locked} onClick={()=>step(zoom*1.2)} aria-label="Aumentar zoom da arte"><ZoomIn size={18}/></button>
      <button onClick={reset}>Cancelar zoom</button><button aria-pressed={locked} onClick={()=>setLocked(v=>!v)}>{locked?<Lock size={17}/>:<Unlock size={17}/>} {locked?'Destravar zoom':'Travar zoom'}</button>
      <button disabled={!past.length} onClick={()=>undo()}>Desfazer cor</button><button disabled={!future.length} onClick={()=>undo(true)}>Refazer cor</button>
      <button disabled={changed} onClick={()=>openTool('box')}><Crop size={17}/> Cortar</button>
      <button disabled={changed} onClick={()=>openTool('circle')}><Circle size={17}/> Círculo</button>
      <button disabled={changed} onClick={()=>openTool('polygon')}><PenTool size={17}/> Livre</button>
      <button disabled={changed} onClick={()=>openTool('erase')}><Eraser size={17}/> Apagar</button>
      <button disabled={changed} onClick={()=>openTool('paint')}><Paintbrush size={17}/> Pintar</button>
    </nav>
    <div className="fbs-art-body">
      <div ref={stage} className="fbs-art-stage" data-hand={hand} onPointerDown={down} onPointerMove={move} onPointerUp={()=>{pan.current=undefined}} onLostPointerCapture={()=>{pan.current=undefined}}>
        <div className="fbs-art-sheet" style={{width:Math.max(40,Math.min(600,440/layer.ratio)*zoom/100),aspectRatio:1/layer.ratio}}><img draggable={false} src={preview} alt="Arte selecionada, sem mockup"/></div>
      </div>
      <aside>
        <h3>Cores vetoriais</h3>{vector?<><p>Troque uma cor de preenchimento ou contorno sem rasterizar.</p><div className="fbs-art-colors">{colors.map(color=><label key={color}><input type="color" aria-label={'Substituir cor '+color} value={color} onChange={e=>recolor(color,e.target.value)}/><span>{color.toUpperCase()}</span></label>)}</div></>:<p>Imagem raster ou SVG com pixels: use pintura e borracha.</p>}
        <h3><Download size={16}/> Baixar somente esta arte</h3>
        <button disabled={busy||!layer.sourceFile} onClick={()=>void save('original')}>Arquivo original importado</button>
        {!layer.sourceFile&&<small>Original exato indisponível para importações antigas.</small>}
        {!vector&&<button disabled={busy} onClick={()=>void save('native')}>PNG · pixels atuais</button>}
        <button disabled={busy} onClick={()=>void save('svg')}>SVG · escala real (cm)</button>
        <label>Resolução de impressão <select value={ppi} onChange={e=>setPpi(+e.target.value)}>{[300,600,1000].map(p=><option key={p} value={p}>{p} PPI</option>)}</select></label>
        <button disabled={busy} onClick={()=>void save('print')}>PNG transparente · escala real</button>
        <small>Sem camiseta, sem outras artes e sem interferência do zoom.</small>
      </aside>
    </div>
    <footer><span role="status">{error||'A câmera é independente do mockup. As alterações só são aplicadas ao salvar.'}</span><Button variant="outline" disabled={busy} onClick={onClose}>Cancelar</Button><Button disabled={!changed||busy} onClick={()=>onApply({artwork:art,shapeColor,text:current.text,originalArtwork:undefined,originalPixels:undefined,trimAlpha:undefined})}>Aplicar na arte</Button></footer>
  </dialog>
}
