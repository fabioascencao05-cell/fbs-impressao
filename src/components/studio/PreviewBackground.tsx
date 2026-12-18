import { previewFill } from './previewFill'

const presets = [
  ['shirt','Camiseta'], ['checker','Transparente'], ['#ffffff','Branco'], ['#000000','Preto'],
  ['#888888','Cinza'], ['#633e2d','Marrom'], ['#eee4ce','Off-white'], ['#11223c','Marinho'],
]

export function PreviewBackground({value,shirt,onChange}:{
  value:string; shirt:string; onChange:(value:string)=>void
}) {
  const custom=!presets.some(([key])=>key===value)
  return <div className="flex items-center gap-1.5 text-xs">
    <label className="flex items-center gap-1.5">
      Fundo da prévia
      <select title="Troca apenas o fundo da visualização para conferir a arte. Não muda a cor da camiseta nem o PNG." aria-label="Fundo da prévia" className="h-8 rounded-md border bg-card px-1" value={value} onChange={e=>onChange(e.target.value)}>
        {presets.map(([key,name])=><option key={key} value={key}>{name}</option>)}
        {custom && <option value={value}>Outra cor</option>}
      </select>
    </label>
    <label title="Escolha qualquer cor para visualizar o fundo. Essa cor não será impressa." className="relative h-7 w-7 overflow-hidden rounded-full border border-slate-400"
      style={{background:previewFill(value,shirt),backgroundSize:'12px 12px'}}>
      <input type="color" className="absolute inset-0 h-full w-full cursor-pointer opacity-0" title="Escolha qualquer cor para visualizar o fundo. Essa cor não será impressa." aria-label="Outra cor de fundo da prévia"
        value={value.startsWith('#')?value:shirt} onChange={e=>onChange(e.target.value)}/>
    </label>
  </div>
}
