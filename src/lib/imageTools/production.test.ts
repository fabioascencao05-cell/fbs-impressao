import { describe, expect, it } from 'vitest'
import { exactTrace } from './exactTrace'
import { cutout } from './cutout'
import { DEFAULT_SHIRT_SCREEN, screenGeometry, screenStrip } from './shirtScreen'
import { frameSize } from '../../components/studio/frameSize'
import { printSize } from './printPng'

describe('Tratamento e impressão',()=>{
  it('ajusta a área visível sem impor a proporção da folha',()=>{
    const box={naturalWidthPx:1000,naturalHeightPx:1800,xPx:80,yPx:15,widthPx:400,heightPx:1000}
    expect(frameSize('A4',box).fit).toBeCloseTo(11.88,3)
    expect(frameSize('A3',box).fit).toBe(16.8)
    expect(printSize(box,600,16.8)).toEqual({width:3969,height:9923})
    expect(frameSize('A4',{...box,widthPx:2000})).toEqual({w:29.7,h:21,fit:29.7})
  })
  it('seleciona uma região mesmo com bordas transparentes sem apagar outra ilha',()=>{
    const data=new Uint8ClampedArray(5*5*4)
    for(const i of [6,7,8,16]) data.set([15,23,200,255],4*i)
    const result=cutout({data,width:5,height:5} as ImageData,{sample:{x:.3,y:.3},shadows:false,holes:false,tolerance:0})
    expect(result.data[8*4+3]).toBe(0)
    expect(result.data[16*4+3]).toBe(255)
  })
  it('mantém o vão e o detalhe de um pixel no vetor',()=>{
    const data=new Uint8ClampedArray(5*5*4)
    for(const i of [0,1,2,5,7,10,11,12,24]) data.set([4,20,200,255],i*4)
    const svg=exactTrace({width:5,height:5,data} as ImageData)!
    expect(svg).toContain('#0414c8')
    expect(svg.match(/M/g)).toHaveLength(3)
    expect(svg).toContain('evenodd')
    data[3]=90
    expect(exactTrace({width:5,height:5,data} as ImageData)).toBeUndefined()
  })
  it.each(['#000000','#ffffff','#123456'])('abre a cor %s e preserva a cor oposta',color=>{
    const rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16))
    const inverse=rgb.map(c=>255-c)
    const rgba=new Uint8ClampedArray([...rgb,255,...inverse,255,...inverse,0])
    screenStrip(rgba,3,0,300,{color,tolerance:12,lpi:35,angle:45})
    expect(rgba[3]).toBe(0)
    expect(rgba[11]).toBe(0)
    expect([...rgba.slice(4,7)]).toEqual(inverse)
    if(color!=='#123456') expect(rgba[7]).toBe(255)
  })
  it('usa a grade de 35 LPI e 22,5 graus a 300 PPI',()=>{
    const geometry=screenGeometry(DEFAULT_SHIRT_SCREEN,300)
    expect(geometry.lpi).toBeCloseTo(35.11,2)
    expect(geometry.angle).toBeCloseTo(20.56,2)
  })
  it('recupera a cor da tinta em tons médios sem deixar pixels semitransparentes',()=>{
    const w=128
    const data=new Uint8ClampedArray(w*w*4)
    for(let i=0;i<data.length;i+=4) data.set([130,40,10,255],i)
    screenStrip(data,w,0,300,DEFAULT_SHIRT_SCREEN)
    const visible=data.filter((_,i)=>i%4===3).filter(Boolean)
    expect(visible.length).toBeGreaterThan(w*w*.35)
    expect(visible.length).toBeLessThan(w*w*.65)
    const i=data.findIndex((v,i)=>i%4===3&&v===255)-3
    expect(data[i]).toBeGreaterThan(130)
    expect(data[i+1]).toBeGreaterThan(40)
    expect(new Set(data.filter((_,i)=>i%4===3))).toEqual(new Set([0,255]))
  })
  it('reticula o meio-tom sem emendas entre blocos nem opacidades intermediárias',()=>{
    const width=64, height=80
    const data=new Uint8ClampedArray(width*height*4).fill(128)
    for(let i=3;i<data.length;i+=4) data[i]=255
    const whole=data.slice()
    const settings={color:'#000000',tolerance:0,angle:45,lpi:35}
    screenStrip(whole,width,0,600,settings)
    screenStrip(data.subarray(0,13*width*4),width,0,600,settings)
    screenStrip(data.subarray(13*width*4),width,13,600,settings)
    expect(data).toEqual(whole)
    const alpha=data.filter((_,i)=>i%4===3)
    expect(new Set(alpha)).toEqual(new Set([0,255]))
    expect(alpha.filter(Boolean).length/alpha.length).toBeCloseTo(.5,1)
  })
})
