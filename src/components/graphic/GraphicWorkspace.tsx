import { useEditorKeys } from '@/hooks/useEditorKeys'
import {memo,useMemo,useEffect,useRef,useState,type PointerEvent} from 'react'
import {useNavigate} from 'react-router-dom'
import {MousePointer2,Hand,ImagePlus,Type,Circle,Square,RectangleHorizontal,Crop,PenTool,Eraser,Paintbrush,Download,Lock,Unlock,Undo2,Redo2,Layers,Copy,Trash2,Group,Ungroup,Eye,EyeOff} from 'lucide-react'
import {artUrl,importArtwork,shapeArtwork,vectorText,rasterForRetouch,downloadSelectedArtwork,composeTransfer,layerBounds,vectorColors,recolorVector} from '../mockup/artwork'
import {FONT_LABELS,readLocalProject,saveLocalProject,readDraft,saveDraft,takeGraphicInput,passGraphicLayers,type Layer,type Font,type GraphicOrigin} from '../mockup/draft'
import {listCustomFonts,importCustomFonts,type LocalFont} from '../mockup/localFonts'
import {VIEWS,VIEW_KEYS,type View} from '../mockup/garments'
import {downloadBlob} from '@/lib/imageTools/imageUtils'
import {importToSheet} from '@/store/sheetDraft'
import StudioRetouch,{type Tool} from '../studio/StudioRetouch'
import './graphic.css'

type Obj=Layer&{group?:string;locked?:boolean;hidden?:boolean;origin?:GraphicOrigin}
const KEY='graphic-desk-v1'
const palette=['#000000','#ffffff','#808080','#ff0000','#ff8000','#ffff00','#00aa44','#00ccdd','#1845db','#9037c9','#ec3ca0','#754123','#153d35']
const clean=(o:Obj):Layer=>{const {group,locked,hidden,origin,...layer}=o;void group;void locked;void hidden;void origin;return layer}
const num=(v:number)=>Number(v.toFixed(2))
const clamp=(n:number,a:number,b:number)=>Math.max(a,Math.min(b,n))
const newObj=(art:Partial<Layer>&Pick<Layer,'artwork'|'name'|'ratio'>,x=0,y=0,width=12):Obj=>({...art,id:crypto.randomUUID(),view:'front',x,y,width,angle:0})
function NumberEdit({label,value,onCommit,min=-10000,max=10000}:{label:string;value:number;onCommit:(n:number)=>void;min?:number;max?:number}){
 const [entry,setEntry]=useState<string|null>(null)
 return <label>{label}<input aria-label={label} inputMode="decimal" value={entry??String(num(value))} onChange={e=>setEntry(e.target.value)} onBlur={()=>{if(entry!==null&&entry.trim()&&Number.isFinite(Number(entry.replace(',','.'))))onCommit(clamp(Number(entry.replace(',','.')),min,max));setEntry(null)}} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();if(e.key==='Escape'){setEntry(null);e.currentTarget.blur()}}}/></label>
}
// Moving an object should only change its transform, not encode its artwork again.
const DeskImage = memo(function DeskImage({ artwork, width, height }: { artwork: string; width: number; height: number }) {
  const href = useMemo(() => artUrl(artwork), [artwork])
  return <image href={href} x={-width/2} y={-height/2} width={width} height={height} pointerEvents="none" preserveAspectRatio="none" />
})
const Thumbnail = memo(function Thumbnail({ artwork }: { artwork: string }) {
  return <img src={artUrl(artwork)} alt="" loading="lazy" />
})

export default function GraphicWorkspace(){
 const navigate=useNavigate()
 const [objects,setObjects]=useState<Obj[]>([]),[ids,setIds]=useState<string[]>([]),[loaded,setLoaded]=useState(false),[busy,setBusy]=useState(false),[status,setStatus]=useState('Carregando mesa…')
 const [zoom,setZoom]=useState(100),[zoomLock,setZoomLock]=useState(false),[hand,setHand]=useState(false),[center,setCenter]=useState({x:0,y:0}),[viewport,setViewport]=useState({w:800,h:600})
 const [color,setColor]=useState('#202025'),[from,setFrom]=useState(''),[text,setText]=useState(''),[font,setFont]=useState<Font>('archivo'),[fonts,setFonts]=useState<LocalFont[]>([]),[filter,setFilter]=useState('')
 const [ppi,setPpi]=useState(600),[view,setView]=useState<View>('front'),[format,setFormat]=useState<'png'|'svg'|'pdf'|'original'|'native'>('png')
 const [retouch,setRetouch]=useState<{obj:Obj;blob:Blob;width:number;tool:Tool}>()
 const svg=useRef<SVGSVGElement>(null),file=useRef<HTMLInputElement>(null),fontFile=useRef<HTMLInputElement>(null)
 const past=useRef<Obj[][]>([]),future=useRef<Obj[][]>([]),pending=useRef<Promise<unknown>>(Promise.resolve()),latest=useRef<Obj[]>([])
 const gesture=useRef<{id:number;mode:'pan'|'move'|'scale';x:number;y:number;center:{x:number;y:number};initial:Obj[];selected:string[];pivot?:Obj;moved:boolean}>()
 const selected=objects.filter(o=>ids.includes(o.id)&&!o.hidden&&!o.locked), single=selected.length===1?selected[0]:undefined
 const vector = single && single.pixels === undefined && !single.rasterInSvg ? single.artwork : undefined
 const activeColors = useMemo(() => vector ? vectorColors(vector) : [], [vector])
 const replaceColor=activeColors.includes(from)?from:activeColors[0]??''
 const scale=10*zoom/100
 const vw=viewport.w/scale,vh=viewport.h/scale
 const bounds=selected.length?selected.map(layerBounds):[]
 const selectionW=bounds.length?Math.max(...bounds.map(b=>b.x+b.w))-Math.min(...bounds.map(b=>b.x)):0
 const selectionH=bounds.length?Math.max(...bounds.map(b=>b.y+b.h))-Math.min(...bounds.map(b=>b.y)):0
 useEffect(()=>{let live=true;void (async()=>{try{const old=await readLocalProject<Obj[]>(KEY)??[];if(!live)return;const incoming=takeGraphicInput();if(incoming){const obj={...incoming.layer,id:crypto.randomUUID(),view:'front' as const,x:0,y:0,origin:incoming.origin};setObjects([...old,obj]);setIds([obj.id])}else setObjects(old);setLoaded(true);setStatus('Mesa local carregada')}catch{if(live)setStatus('Não foi possível carregar a mesa. Nenhum projeto foi alterado.')}try{const all=await listCustomFonts();if(live)setFonts(all)}catch{/* Existing vector text stays usable. */}})();return()=>{live=false}},[])
 useEffect(()=>{if(!loaded)return;latest.current=objects;if(gesture.current)return;setStatus('Salvando mesa…');pending.current=pending.current.catch(()=>undefined).then(()=>saveLocalProject(KEY,objects)).then(()=>{if(latest.current===objects)setStatus('Mesa salva neste navegador')},()=>setStatus('Falha ao salvar a mesa. Exporte antes de fechar.'))},[objects,loaded])
 useEffect(()=>()=>{if(latest.current.length||loaded)void pending.current.catch(()=>undefined).then(()=>saveLocalProject(KEY,latest.current)).catch(()=>undefined)},[loaded])
 useEffect(()=>{const el=svg.current;if(!el)return;const resize=()=>{const b=el.getBoundingClientRect();if(b.width&&b.height)setViewport({w:b.width,h:b.height})};resize();const ro=new ResizeObserver(resize);ro.observe(el);return()=>ro.disconnect()},[])
 useEffect(()=>{const el=svg.current;if(!el)return;const wheel=(e:WheelEvent)=>{if(zoomLock){if(e.ctrlKey||e.metaKey)e.preventDefault();return}e.preventDefault();setZoom(z=>clamp(Math.round(z*(e.deltaY<0?1.2:1/1.2)),15,1600))};el.addEventListener('wheel',wheel,{passive:false});return()=>el.removeEventListener('wheel',wheel)},[zoomLock])
 function commit(next:Obj[]){past.current=[...past.current.slice(-24),objects];future.current=[];setObjects(next)}
 function undo(redo=false){const list=redo?future.current:past.current;const prev=list.pop();if(!prev)return;(redo?past.current:future.current).push(objects);setObjects(prev);setIds([])}
 function patch(p:Partial<Obj>){const set=new Set(selected.map(o=>o.id));commit(objects.map(o=>set.has(o.id)?{...o,...p}:o))}
 function select(o:Obj,multi=false){if(o.hidden||o.locked)return;const group=o.group?objects.filter(x=>x.group===o.group&&!x.hidden&&!x.locked).map(x=>x.id):[o.id];const next=multi?(group.every(id=>ids.includes(id))?ids.filter(id=>!group.includes(id)):[...new Set([...ids,...group])]):group;setIds(next);return next}
 function add(arts:Obj[]){commit([...objects,...arts]);setIds(arts.map(a=>a.id))}
 function run(label:string,fn:()=>Promise<void>){if(busy||!loaded)return;setBusy(true);setStatus(label);void fn().catch(e=>setStatus(e instanceof Error?e.message:String(e))).finally(()=>setBusy(false))}
 function importFiles(files:File[]){run('Importando artes…',async()=>{const result:Obj[]=[];const problems:string[]=[];for(const f of files){try{const art=await importArtwork(f);result.push(newObj(art,center.x+result.length*3,center.y+result.length*3))}catch(e){problems.push(f.name+': '+String(e))}}if(result.length)add(result);if(problems.length)setStatus(problems.join(' · '))})}
 function insertShape(shape:'circle'|'square'|'rectangle'){add([newObj(shapeArtwork(shape,color),center.x,center.y,8)])}
 function insertText(){run('Criando texto vetorial…',async()=>{const art=await vectorText(text,font,color);if(single?.text){patch({...art});return}add([newObj(art,center.x,center.y,14)])})}
 function point(e:PointerEvent<SVGElement>){const matrix=svg.current?.getScreenCTM();return matrix?new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse()):new DOMPoint()}
 function start(e:PointerEvent<SVGElement>,obj?:Obj,resize=false){if(busy||gesture.current||!loaded||e.button>1)return;e.stopPropagation();e.preventDefault();svg.current?.setPointerCapture(e.pointerId);const p=point(e);if(hand||e.button===1){gesture.current={id:e.pointerId,mode:'pan',x:e.clientX,y:e.clientY,center,initial:objects,selected:[],moved:false};return}
 if(!obj){if(!e.shiftKey)setIds([]);return}
 const chosen=resize||(!e.shiftKey&&ids.includes(obj.id))?ids:select(obj,e.shiftKey);if(!chosen?.length||!chosen.includes(obj.id))return
 gesture.current={id:e.pointerId,mode:resize?'scale':'move',x:p.x,y:p.y,center,initial:objects,selected:chosen,pivot:obj,moved:false}
 }
 function move(e:PointerEvent<SVGSVGElement>){const g=gesture.current;if(!g||g.id!==e.pointerId)return;if(g.mode==='pan'){setCenter({x:g.center.x-(e.clientX-g.x)/scale,y:g.center.y-(e.clientY-g.y)/scale});return}
 const p=point(e),dx=p.x-g.x,dy=p.y-g.y;if(Math.abs(dx)+Math.abs(dy)>.03)g.moved=true
 if(!g.moved)return
 const pivot=g.pivot!,initial=Math.hypot(g.x-pivot.x,g.y-pivot.y),factor=clamp(Math.hypot(p.x-pivot.x,p.y-pivot.y)/Math.max(.1,initial),.02,100)
 setObjects(g.initial.map(o=>g.selected.includes(o.id)&&!o.locked&&!o.hidden?(g.mode==='scale'?{...o,width:clamp(pivot.width*factor,.1,300)}:{...o,x:num(o.x+dx),y:num(o.y+dy)}):o))
 }
 function end(cancel=false){const g=gesture.current;gesture.current=undefined;if(!g||g.mode==='pan')return;if(cancel){setObjects(g.initial);return}if(g.moved){past.current=[...past.current.slice(-24),g.initial];future.current=[];setObjects(o=>[...o])}}
 function duplicate(){const copies=selected.map(o=>({...o,id:crypto.randomUUID(),origin:undefined,group:undefined,x:o.x+1,y:o.y+1}));add(copies)}
 function remove(){commit(objects.filter(o=>!selected.some(s=>s.id===o.id)));setIds([])}
 function group(){if(selected.length>1)patch({group:crypto.randomUUID()})}
 function ungroup(){patch({group:undefined})}
 function reorder(up:boolean){const set=new Set(ids);const chosen=objects.filter(o=>set.has(o.id)&&!o.locked&&!o.hidden),rest=objects.filter(o=>!chosen.includes(o));commit(up?[...rest,...chosen]:[...chosen,...rest])}
 useEditorKeys(e=>{if(retouch||busy||e.target instanceof HTMLElement&&e.target.closest('input,textarea,select,button'))return;const mod=e.ctrlKey||e.metaKey;if(e.key==='Escape'){setIds([]);setHand(false)}else if(mod&&e.key.toLowerCase()==='z'){e.preventDefault();undo(e.shiftKey)}else if(mod&&e.key.toLowerCase()==='y'){e.preventDefault();undo(true)}else if(mod&&e.key.toLowerCase()==='d'&&selected.length){e.preventDefault();duplicate()}else if(e.key==='Delete'&&selected.length){e.preventDefault();remove()}else if(mod&&e.key.toLowerCase()==='a'){e.preventDefault();setIds(objects.filter(o=>!o.hidden&&!o.locked).map(o=>o.id))}else if(selected.length&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();const step=e.shiftKey?1:.1;commit(objects.map(o=>selected.includes(o)?{...o,x:num(o.x+(e.key==='ArrowLeft'?-step:e.key==='ArrowRight'?step:0)),y:num(o.y+(e.key==='ArrowUp'?-step:e.key==='ArrowDown'?step:0))}:o))}})
 function applyColor(to:string){setColor(to);if(!single||!replaceColor)return;try{const artwork=recolorVector(single.artwork,replaceColor,to);patch({artwork,shapeColor:single.shape?to:single.shapeColor,text:single.text?{...single.text,color:to}:undefined,originalArtwork:undefined,originalPixels:undefined,trimAlpha:undefined});setFrom(to)}catch(e){setStatus(String(e))}}
 function openRetouch(tool:Tool){if(!single)return;if(single.pixels===undefined&&!window.confirm('Editar pixels cria uma versão raster. O original permanece disponível. Continuar?'))return;run('Abrindo retoque…',async()=>{const source=await rasterForRetouch(single);setRetouch({obj:single,...source,tool})})}
 async function saveRetouch(blob:Blob){if(!retouch)return;const art=await importArtwork(new File([blob],'editada.png',{type:'image/png'}));const original=retouch.obj;const changed={...original,...art,name:original.name,sourceFile:original.sourceFile,width:original.width*(art.pixels??retouch.width)/retouch.width,text:undefined,shape:undefined,shapeColor:undefined,originalArtwork:undefined,originalPixels:undefined,trimAlpha:undefined};commit(objects.map(o=>o.id===original.id?changed:o));setRetouch(undefined)}
 function transfer(){return composeTransfer(selected.map(clean),'front','basic',ppi)}
 function download(){run('Preparando seleção…',async()=>{
 if(!selected.length)return
 if(format==='original'||format==='native'){
  if(selected.length===1){await downloadSelectedArtwork(clean(selected[0]),format,'basic',ppi);return}
  const {default:Zip}=await import('jszip');const zip=new Zip()
  for(const [i,o] of selected.entries()){const blob=format==='original'?o.sourceFile:(await rasterForRetouch(o)).blob;if(!blob)throw new Error('Uma das artes antigas não possui arquivo original. Escolha PNG ou SVG.');zip.file(String(i+1)+'-'+(format==='original'?o.sourceFile!.name:o.name.replace(/\.[^.]+$/,'')+'.png'),await blob.arrayBuffer())}downloadBlob(await zip.generateAsync({type:'blob'}),'artes-selecionadas.zip');return
 }
 const t=transfer();if(format==='svg'){const s=t.svg.replace(/width="[^"]+" height="[^"]+"/,'width="'+t.w*10+'mm" height="'+t.h*10+'mm"');downloadBlob(new Blob([s],{type:'image/svg+xml'}),'selecao-'+t.w+'x'+t.h+'cm.svg')}else{const {downloadPrint}=await import('../mockup/downloads');await downloadPrint({...t,name:'Seleção '+t.w+'x'+t.h+' cm'},ppi,format==='pdf')}
 })}
 function sendMockup(){run('Enviando seleção…',async()=>{if(!selected.length)return;let layers:Layer[];if(single){layers=[clean(single)]}else{const t=transfer();layers=[newObj({artwork:t.svg,ratio:t.h/t.w,name:'Composição da mesa',pixels:t.effectivePpi===undefined?undefined:t.effectivePpi*t.w/2.54,rasterInSvg:selected.some(o=>o.pixels!==undefined||o.rasterInSvg)},0,0,t.w)]}await pending.current;passGraphicLayers(layers,view);navigate('/mockup')})}
 function applyOriginal(){if(!single?.origin)return;run('Aplicando na arte original…',async()=>{const origin=single.origin!;const draft=await readDraft(origin.orderKey);const old=draft?.layers.find(l=>l.id===origin.layerId);if(!draft||!old||old.artwork!==origin.artwork||old.width!==origin.width)throw new Error('A arte original foi alterada em outro momento. Envie como nova arte para não sobrescrever.');const next={...clean(single),id:old.id,view:old.view,x:old.x,y:old.y,angle:old.angle};await saveDraft({...draft,layers:draft.layers.map(l=>l.id===old.id?next:l),revision:(draft.revision??1)+1,updatedAt:Date.now()},origin.orderKey);await pending.current;navigate('/mockup')})}
 function sendSheet(){run('Enviando para Montar Folha…',async()=>{const t=transfer();const {added}=await importToSheet([],[{file:t.file,widthCm:t.w,quantity:1,transferKey:'graphic:'+crypto.randomUUID(),effectivePpi:t.effectivePpi}]);if(added!==1)throw new Error('A seleção não entrou na fila. Confira medidas e resolução.');await pending.current;navigate('/montar')})}
 function zoomToSelection(){if(zoomLock||!bounds.length)return;const left=Math.min(...bounds.map(b=>b.x)),top=Math.min(...bounds.map(b=>b.y));setCenter({x:left+selectionW/2,y:top+selectionH/2});setZoom(clamp(Math.round(100*.8*Math.min(viewport.w/Math.max(.1,selectionW)/10,viewport.h/Math.max(.1,selectionH)/10)),15,1600))}
 const toolButton=(label:string,Icon:typeof Circle,click:()=>void,disabled=false,pressed?:boolean)=><button type="button" title={label} aria-label={label} onClick={click} disabled={disabled||busy||!loaded} aria-pressed={pressed}><Icon size={19}/></button>
 return <main className="graphic-desk">
 <header className="graphic-title"><strong>Mesa de desenho</strong><span role="status">{status}</span><button className="graphic-primary" disabled={!loaded||busy} onClick={()=>file.current?.click()}><ImagePlus size={16}/> Importar arte</button></header>
 <div className="graphic-properties">
 <button disabled={!past.current.length||busy} onClick={()=>undo()}><Undo2 size={16}/> Desfazer</button><button disabled={!future.current.length||busy} onClick={()=>undo(true)}><Redo2 size={16}/> Refazer</button>
 {single?<><NumberEdit label="X (cm)" value={single.x} onCommit={x=>patch({x})}/><NumberEdit label="Y (cm)" value={single.y} onCommit={y=>patch({y})}/><NumberEdit label="Largura (cm)" value={single.width} min={.1} max={300} onCommit={width=>patch({width})}/><NumberEdit label="Altura (cm)" value={single.width*single.ratio} min={.1} max={300} onCommit={h=>patch({width:h/single.ratio})}/><NumberEdit label="Rotação (°)" value={single.angle} min={-360} max={360} onCommit={angle=>patch({angle})}/></>:<span>{selected.length?selected.length+' objetos · '+num(selectionW)+' × '+num(selectionH)+' cm':'Selecione uma arte'}</span>}
 <label>Zoom <input aria-label="Zoom da mesa" type="range" min={15} max={1600} step={5} value={zoom} disabled={zoomLock} onChange={e=>setZoom(+e.target.value)}/>{zoom}%</label><button aria-pressed={zoomLock} onClick={()=>setZoomLock(v=>!v)}>{zoomLock?<Lock size={15}/>:<Unlock size={15}/>} {zoomLock?'Destravar zoom':'Travar zoom'}</button><button onClick={()=>{setZoom(100);setCenter({x:0,y:0})}}>Cancelar zoom</button><button disabled={zoomLock||!selected.length} onClick={zoomToSelection}>Enquadrar seleção</button>
 </div>
 <div className="graphic-body">
 <nav className="graphic-rail" aria-label="Ferramentas gráficas">
 {toolButton('Selecionar',MousePointer2,()=>setHand(false),false,!hand)}{toolButton('Mão / mover tela',Hand,()=>setHand(v=>!v),false,hand)}
 {toolButton('Texto',Type,()=>document.getElementById('graphic-text')?.focus())}
 {toolButton('Criar círculo',Circle,()=>insertShape('circle'))}{toolButton('Criar quadrado',Square,()=>insertShape('square'))}{toolButton('Criar retângulo',RectangleHorizontal,()=>insertShape('rectangle'))}
 {single && <>{toolButton('Cortar retangular',Crop,()=>openRetouch('box'),!single)}{toolButton('Recorte circular',Circle,()=>openRetouch('circle'),!single)}{toolButton('Recorte livre',PenTool,()=>openRetouch('polygon'),!single)}{toolButton('Borracha',Eraser,()=>openRetouch('erase'),!single)}{toolButton('Pincel',Paintbrush,()=>openRetouch('paint'),!single)}</>}
 {selected.length > 0 && <>{toolButton('Duplicar seleção',Copy,duplicate,!selected.length)}{toolButton('Excluir seleção',Trash2,remove,!selected.length)}</>}
 <input ref={file} type="file" hidden multiple accept=".png,.jpg,.jpeg,.webp,.svg" aria-label="Arquivos da mesa" onChange={e=>{importFiles(Array.from(e.currentTarget.files??[]));e.currentTarget.value=''}}/>
 </nav>
 <div className="graphic-canvas" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();importFiles(Array.from(e.dataTransfer.files))}}>
 <svg ref={svg} aria-label="Mesa de desenho" className={hand?'is-hand':''} viewBox={(center.x-vw/2)+' '+(center.y-vh/2)+' '+vw+' '+vh} onPointerDown={e=>start(e)} onPointerMove={move} onPointerUp={()=>end()} onPointerCancel={()=>end(true)} onLostPointerCapture={()=>end(true)}>
 <defs><pattern id="desk-grid" width="1" height="1" patternUnits="userSpaceOnUse"><circle cx=".5" cy=".5" r=".035" fill="#8395a8"/></pattern><pattern id="desk-check" width="2" height="2" patternUnits="userSpaceOnUse"><rect width="2" height="2" fill="#fafbfc"/><path d="M0 0H1V1H0ZM1 1H2V2H1Z" fill="#e3e7ec"/></pattern></defs>
 <rect x={center.x-vw/2} y={center.y-vh/2} width={vw} height={vh} fill="url(#desk-grid)"/><rect x={-14.85} y={-21} width={29.7} height={42} fill="url(#desk-check)" stroke="#8898a9" vectorEffect="non-scaling-stroke"/><text x={-14.85} y={-21.5} fontSize={.85} fill="#334155">A3 · guia visual, sem limite de edição</text>
 {objects.filter(o=>!o.hidden).map(o=><g key={o.id} transform={'translate('+o.x+' '+o.y+') rotate('+o.angle+')'} data-object={o.id} onPointerDown={e=>start(e,o)}>
 <DeskImage artwork={o.artwork} width={o.width} height={o.width*o.ratio} />
 <rect x={-o.width/2} y={-o.width*o.ratio/2} width={o.width} height={o.width*o.ratio} fill="transparent" stroke={ids.includes(o.id)?'#00877c':'none'} strokeWidth={1.5} vectorEffect="non-scaling-stroke"/>
 {single?.id===o.id&&<rect x={o.width/2-3/scale} y={o.width*o.ratio/2-3/scale} width={6/scale} height={6/scale} fill="#fff" stroke="#00877c" vectorEffect="non-scaling-stroke" className="graphic-resize" onPointerDown={e=>start(e,o,true)}/>}
 </g>)}
 </svg></div>
 <aside className="graphic-inspector">
 {objects.length > 0 && <section><h2><Layers size={17}/> Objetos ({objects.length})</h2><small>Shift + clique para selecionar vários.</small>
 <div className="graphic-object-list">{[...objects].reverse().map(o=><div key={o.id} className="graphic-object" data-selected={ids.includes(o.id)}><button aria-label={'Selecionar '+o.name} disabled={o.hidden||o.locked} onClick={e=>select(o,e.shiftKey)}><Thumbnail artwork={o.artwork} /><span>{o.name}{o.group?' · grupo':''}</span></button><button title={o.hidden?'Mostrar':'Ocultar'} aria-label={(o.hidden?'Mostrar ':'Ocultar ')+o.name} onClick={()=>{commit(objects.map(a=>a.id===o.id?{...a,hidden:!a.hidden}:a));setIds(ids.filter(id=>id!==o.id))}}>{o.hidden?<EyeOff size={14}/>:<Eye size={14}/>}</button><button title={o.locked?'Desbloquear':'Bloquear'} aria-label={(o.locked?'Desbloquear ':'Bloquear ')+o.name} onClick={()=>{commit(objects.map(a=>a.id===o.id?{...a,locked:!a.locked}:a));setIds(ids.filter(id=>id!==o.id))}}>{o.locked?<Lock size={14}/>:<Unlock size={14}/>}</button></div>)}</div>
 {objects.length > 1 && <><div className="graphic-row"><button disabled={selected.length<2} onClick={group}><Group size={14}/> Agrupar</button><button disabled={!selected.some(o=>o.group)} onClick={ungroup}><Ungroup size={14}/> Desagrupar</button></div><div className="graphic-row"><button disabled={!selected.length} onClick={()=>reorder(true)}>À frente</button><button disabled={!selected.length} onClick={()=>reorder(false)}>Para trás</button></div></>}</section>}
 <section className="graphic-text-panel"><h2>Texto e fontes</h2><input id="graphic-text" placeholder="Digite o texto" value={text} onChange={e=>setText(e.target.value)}/><input placeholder="Buscar fonte" value={filter} onChange={e=>setFilter(e.target.value)}/><select aria-label="Fonte da mesa" value={font} onChange={e=>setFont(e.target.value as Font)}>{[...Object.entries(FONT_LABELS).map(([id,name])=>({id,name})),...fonts].filter(f=>f.id===font||f.name.toLowerCase().includes(filter.toLowerCase())).map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select><button disabled={!text.trim()||busy} onClick={insertText}>{single?.text?'Atualizar texto selecionado':'Criar texto vetorial'}</button><button disabled={busy} onClick={()=>fontFile.current?.click()}>Importar fontes TTF / OTF / WOFF</button><input ref={fontFile} type="file" multiple hidden accept=".ttf,.otf,.woff" aria-label="Fontes da mesa" onChange={e=>{const files=Array.from(e.currentTarget.files??[]);e.currentTarget.value='';run('Importando fontes…',async()=>{const r=await importCustomFonts(files);setFonts(r.fonts);if(r.fonts.length)setFont(r.fonts[r.fonts.length-1].id);setStatus(r.errors.join(' · ')||'Fontes importadas')})}}/></section>
 <section><h2>Cores vetoriais</h2>{activeColors.length?<><select aria-label="Cor a substituir" value={replaceColor} onChange={e=>setFrom(e.target.value)}>{activeColors.map(c=><option key={c} value={c}>{c}</option>)}</select><small>Escolha a cor a substituir e clique na paleta.</small></>:<small>Selecione um vetor para alterar suas cores.</small>}<label>Cor atual <input aria-label="Cor de desenho" type="color" value={color} onChange={e=>applyColor(e.target.value)}/></label></section>
 {selected.length > 0 && <section><h2><Download size={17}/> Exportar seleção</h2><small>{selected.length?num(selectionW)+' × '+num(selectionH)+' cm':'Selecione os objetos desejados'}</small><select aria-label="Formato da seleção" value={format} onChange={e=>setFormat(e.target.value as typeof format)}><option value="png">PNG transparente · escala real</option><option value="svg">SVG · escala real</option><option value="pdf">PDF · escala real</option><option value="original">Original importado (sem alterações)</option><option value="native">PNG · pixels atuais</option></select>{(format==='png'||format==='pdf') && <select aria-label="PPI da seleção" value={ppi} onChange={e=>setPpi(+e.target.value)}>{[300,600,1000].map(p=><option key={p} value={p}>{p} PPI</option>)}</select>}<button className="graphic-primary" disabled={!selected.length||busy} onClick={download}>Baixar somente seleção</button><select aria-label="Destino no mockup" value={view} onChange={e=>setView(e.target.value as View)}>{VIEW_KEYS.map(v=><option key={v} value={v}>{VIEWS[v]}</option>)}</select><button disabled={!selected.length||busy} onClick={sendMockup}>Enviar para mockup</button>{single?.origin&&<button disabled={busy} onClick={applyOriginal}>Atualizar arte original no mockup</button>}<button disabled={!selected.length||busy} onClick={sendSheet}>Enviar para Montar Folha</button></section>}
 </aside></div>
 <footer className="graphic-palette"><span>Paleta</span>{palette.map(c=><button key={c} title={c} aria-label={'Cor '+c} style={{background:c}} onClick={()=>applyColor(c)}/>)}<span>{objects.length} objetos · {selected.length} selecionados · Shift + clique · Ctrl+D duplicar</span></footer>
 {retouch&&<StudioRetouch original={retouch.blob} current={retouch.blob} recoverable initial={retouch.tool} printWidth={retouch.obj.width} onCancel={()=>setRetouch(undefined)} onSave={saveRetouch}/>}
 </main>
}
