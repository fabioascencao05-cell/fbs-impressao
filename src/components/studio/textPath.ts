export type Point = { x: number; y: number }
export const shapes = {
  line: 'Reta', up: 'Arco superior', down: 'Arco inferior',
  ring: 'Círculo', outline: 'Contorno da arte', free: 'Desenhar caminho',
}
export type Phrase = {
  text: string; font: string; color: string; size: number; tracking: number
  shape: keyof typeof shapes; bend: number; span: number; offset: number
  reverse: boolean; x: number; y: number; path: Point[]
  custom?: File
}
export type TextLayer = { base?: Blob; phrase: Phrase }

export const initial: Phrase = {
  text: '', font: 'Archivo Black', color: '#161a29', size: 9, tracking: 2,
  shape: 'line', bend: 20, span: 75, offset: 50, reverse: false,
  x: 0, y: 0, path: [],
}

export function typeface(p: Phrase, size: number) {
  const weight = ['Inter', 'Playfair Display'].includes(p.font) ? 700 : 400
  return weight + ' ' + size + 'px "' + p.font + '"'
}

// Build an upper silhouette from the alpha channel. Smooth the samples only,
// never the underlying drawing. A transparent margin gives the letters space.
export function outline(image: HTMLImageElement, w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = 140
  c.height = Math.min(500, Math.max(1, Math.round(140*h/w)))
  const ctx = c.getContext('2d')!
  ctx.drawImage(image, 0, 0, c.width, c.height)
  const { data } = ctx.getImageData(0, 0, c.width, c.height)
  const points: Point[] = []
  for (let x=0; x<c.width; x++) {
    for (let y=0; y<c.height; y++) {
      if (data[(y*c.width+x)*4+3] < 128) continue
      points.push({x:(x+.5)*w/c.width-w/2, y:y*h/c.height-h/2})
      break
    }
  }
  return points.map(({x},i) => {
    const local = points.slice(Math.max(0,i-6), i+7)
    return { x, y: local.reduce((sum,p)=>sum+p.y,0)/local.length }
  })
}

function smooth(points: Point[]) {
  if (points.length < 2) return ''
  let d = 'M'+points[0].x+' '+points[0].y
  for (let i=1; i<points.length-1; i++) {
    const a=points[i], b=points[i+1]
    d+=' Q'+a.x+' '+a.y+' '+(a.x+b.x)/2+' '+(a.y+b.y)/2
  }
  const end=points[points.length-1]
  return d+' L'+end.x+' '+end.y
}

export function baseline(p: Phrase, w: number, h: number, edge: Point[]) {
  const half = w*p.span/200
  if (p.shape==='free') return smooth(p.path)
  if (p.shape==='outline') return smooth(edge.map(v=>({x:v.x, y:v.y-w*p.size/160})))
  if (p.shape==='ring') {
    const r=Math.min(w,h)*p.span/200
    return 'M0 '+r+' A'+r+' '+r+' 0 1 1 0 '+(-r)+' A'+r+' '+r+' 0 1 1 0 '+r
  }
  const bend = p.shape==='line' ? 0 : w*p.bend/100*(p.shape==='up' ? 1 : -1)
  return 'M'+(-half)+' '+bend/2+' Q0 '+(-1.5*bend)+' '+half+' '+bend/2
}

// Measure complete graphemes. Move and rotate glyphs along the tangent with
// a uniform font size, including when a long phrase needs to fit a short path.
export function drawText(ctx: CanvasRenderingContext2D, p: Phrase, d: string, width: number, guide: boolean) {
  if (!d) return false
  const path = document.createElementNS('http://www.w3.org/2000/svg','path')
  path.setAttribute('d', d)
  const length = path.getTotalLength()
  if (length < 1) return false
  if (guide) {
    ctx.strokeStyle='#06b8ac'
    ctx.lineWidth=width/450
    ctx.setLineDash([width/120,width/180])
    ctx.stroke(new Path2D(d))
  }
  if (!p.text.trim()) return false
  const chars = Array.from(new Intl.Segmenter('pt-BR').segment(p.text.trim()), v=>v.segment)
  ctx.font=typeface(p,100)
  const advances=chars.map(c=>ctx.measureText(c).width)
  const total=advances.reduce((a,b)=>a+b,0)+(chars.length-1)*p.tracking
  const scale=Math.min(width*p.size/10000, length*.98/Math.max(1,total))
  ctx.font=typeface(p,100*scale)
  ctx.textBaseline='middle'
  ctx.textAlign='center'
  ctx.fillStyle=p.color
  const ring=p.shape==='ring'
  let cursor=ring ? length*p.offset/100-total*scale/2 : (length-total*scale)*p.offset/100
  function point(at:number) {
    const t=p.reverse ? length-at : at
    return path.getPointAtLength(ring ? (t%length+length)%length : Math.max(0,Math.min(length,t)))
  }
  const canvas=ctx.canvas
  let fits=true
  chars.forEach((char,i)=>{
    const step=advances[i]*scale
    const at=cursor+step/2
    const pos=point(at), before=point(at-step/3-.01), after=point(at+step/3+.01)
    ctx.save()
    ctx.translate(pos.x,pos.y)
    ctx.rotate(Math.atan2(after.y-before.y,after.x-before.x))
    const m=ctx.measureText(char)
    const matrix=ctx.getTransform()
    for(const x of [-m.actualBoundingBoxLeft,m.actualBoundingBoxRight]) {
      for(const y of [-m.actualBoundingBoxAscent,m.actualBoundingBoxDescent]) {
        const v=matrix.transformPoint({x,y})
        if(v.x<0||v.x>canvas.width||v.y<0||v.y>canvas.height) fits=false
      }
    }
    ctx.fillText(char,0,0)
    ctx.restore()
    cursor+=step+p.tracking*scale
  })
  return fits
}
export const newLayer=(base?:Blob):TextLayer=>({base,phrase:initial})
