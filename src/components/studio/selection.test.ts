import { describe, expect, it } from 'vitest'
import { fit, select, cut } from './selection'
describe('recorte em pixels do arquivo', () => {
  it('aceita os quatro sentidos sem alterar a escala', () => {
    for (const dx of [-200, 200]) for (const dy of [-150, 150]) {
      const box = select({x:500,y:400}, {x:500+dx,y:400+dy}, false)
      expect(box).toEqual({ x:Math.min(500,500+dx), y:Math.min(400,400+dy), w:200, h:150, round:false })
    }
  })
  it('mantém o círculo dentro da imagem, mesmo ao digitar um diâmetro excessivo', () => {
    const a = select({x:700,y:400},{x:300,y:500},true)
    expect(a).toMatchObject({x:600,y:400,w:100,h:100})
    expect(fit({...a,w:3000},1200,800)).toEqual({x:400,y:0,w:800,h:800,round:true})
  })
  it('limita o arraste nas bordas sem distorção', () => {
    expect(fit({x:-5,y:910,w:200,h:80,round:false},1000,950)).toMatchObject({x:0,y:870,w:200,h:80})
  })
  it('aplica máscara antes de desenhar o recorte 1:1', () => {
    const calls: unknown[] = []
    const ctx = { beginPath() {}, arc(...args: number[]) { calls.push(args) }, clip() { calls.push('clip') },
      drawImage(...args: unknown[]) { calls.push(args.slice(1)) } }
    const old = Object.getOwnPropertyDescriptor(globalThis, 'document')
    Object.defineProperty(globalThis, 'document', {configurable:true,value:{createElement:()=>({getContext:()=>ctx})}})
    try {
      const out = cut({} as HTMLCanvasElement,{x:400,y:225,w:701,h:701,round:true})
      expect(out.width).toEqual(701)
      expect(calls).toEqual([[350.5,350.5,350.5,0,2*Math.PI],'clip',[400,225,701,701,0,0,701,701]])
    } finally {
      if (old) Object.defineProperty(globalThis,'document',old)
      else Reflect.deleteProperty(globalThis,'document')
    }
  })
})
